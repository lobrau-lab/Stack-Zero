import { GpuPreset, ModelPreset } from '../data/stackData';

export type WeightPrecision = 'fp16' | 'fp8' | 'q6_k' | 'q4_k_m';
export type KvPrecision = 'fp16' | 'fp8' | 'int8' | 'q4_0';

export interface KvBudgetInput {
  model: ModelPreset;
  gpu: GpuPreset;
  weightPrecision: WeightPrecision;
  kvPrecision: KvPrecision;
  contextTokens: number;
  concurrentSeqs: number;
  sharedPrefixTokens: number;
  prefixCachingEnabled: boolean;
  offloadToHostRam: boolean;
  safetyHeadroomPct: number; // e.g., 15%
}

export interface KvBudgetResult {
  weightsGb: number;
  kvBytesPerToken: number;
  kvPerSeqMb: number;
  rawKvTotalGb: number;
  prefixSavingsGb: number;
  effectiveKvGpuGb: number;
  offloadedKvGb: number;
  runtimeOverheadGb: number;
  safetyMarginGb: number;
  totalAllocatedGb: number;
  freeAfterAllocGb: number;
  utilizationPct: number;
  maxSafeConcurrency: number;
  estDecodeTokPerSecSingle: number;
  riskState: 'Safe' | 'Low Headroom (Silent OOM Risk)' | 'VRAM Exceeded (OOM)';
  riskExplanation: string;
}

const WEIGHT_BYTES_PER_PARAM: Record<WeightPrecision, number> = {
  fp16: 2.0,
  fp8: 1.05,
  q6_k: 0.82,
  q4_k_m: 0.59, // Includes block scale metadata overhead
};

const KV_BYTES_PER_ELEM: Record<KvPrecision, number> = {
  fp16: 2.0,
  fp8: 1.0,
  int8: 1.05,
  q4_0: 0.56,
};

export function calculateKvBudget(input: KvBudgetInput): KvBudgetResult {
  const {
    model,
    gpu,
    weightPrecision,
    kvPrecision,
    contextTokens,
    concurrentSeqs,
    sharedPrefixTokens,
    prefixCachingEnabled,
    offloadToHostRam,
    safetyHeadroomPct,
  } = input;

  // 1. Model weight memory (GB, binary GiB convention: 1024^3)
  const weightsGb = (model.paramsB * 1e9 * WEIGHT_BYTES_PER_PARAM[weightPrecision]) / 1024 ** 3;

  // 2. Exact KV Cache bytes per token per sequence:
  // 2 (Key + Value) * num_layers * num_kv_heads * head_dim * kv_dtype_bytes
  const kvBytesPerToken =
    2 * model.layers * model.kvHeads * model.headDim * KV_BYTES_PER_ELEM[kvPrecision];

  const kvPerSeqBytes = kvBytesPerToken * contextTokens;
  const kvPerSeqMb = kvPerSeqBytes / 1024 ** 2;

  const rawKvTotalGb = (kvPerSeqBytes * concurrentSeqs) / 1024 ** 3;

  // 3. Prefix Caching savings: shared system prompt + MCP tool definitions stored once instead of N times
  const clampedPrefix = Math.min(sharedPrefixTokens, Math.max(0, contextTokens - 64));
  const prefixSavingsGb =
    prefixCachingEnabled && concurrentSeqs > 1
      ? (kvBytesPerToken * clampedPrefix * (concurrentSeqs - 1)) / 1024 ** 3
      : 0;

  const netKvTotalGb = Math.max(0, rawKvTotalGb - prefixSavingsGb);

  // 4. Runtime overhead (CUDA context, activation scratchpad, FlashAttention workspace)
  const runtimeOverheadGb = 0.65 + model.paramsB * 0.025 + Math.min(2.2, (contextTokens / 8192) * 0.35);

  // 5. Required safety headroom to avoid Silent GPU OOMs
  const safetyMarginGb = gpu.vramGb * (safetyHeadroomPct / 100);

  // 6. Optional KV Offloading to Host RAM / NVMe for inactive/long-context blocks
  const maxGpuBudgetForKv = Math.max(0, gpu.vramGb - weightsGb - runtimeOverheadGb - safetyMarginGb);
  let effectiveKvGpuGb = netKvTotalGb;
  let offloadedKvGb = 0;

  if (offloadToHostRam && netKvTotalGb > maxGpuBudgetForKv) {
    // Keep at least active decode working set (25% of KV or maxGpuBudgetForKv) on GPU
    const gpuKept = Math.max(0, maxGpuBudgetForKv);
    effectiveKvGpuGb = gpuKept;
    offloadedKvGb = Math.max(0, netKvTotalGb - gpuKept);
  }

  const totalAllocatedGb = weightsGb + effectiveKvGpuGb + runtimeOverheadGb;
  const freeAfterAllocGb = gpu.vramGb - totalAllocatedGb;
  const utilizationPct = (totalAllocatedGb / gpu.vramGb) * 100;

  // Max safe concurrency without breaching headroom
  const incrementalTokensPerSeq = prefixCachingEnabled
    ? Math.max(64, contextTokens - clampedPrefix)
    : contextTokens;
  const incrementalKvGbPerSeq = (kvBytesPerToken * incrementalTokensPerSeq) / 1024 ** 3;
  const prefixBaseGb = prefixCachingEnabled ? (kvBytesPerToken * clampedPrefix) / 1024 ** 3 : 0;
  const maxSafeConcurrency =
    maxGpuBudgetForKv <= prefixBaseGb
      ? 0
      : Math.max(
          0,
          Math.floor((maxGpuBudgetForKv - prefixBaseGb) / Math.max(incrementalKvGbPerSeq, 1e-6))
        );

  // Memory-bandwidth-bound single-stream decode speed estimate (assuming ~72% effective HBM utilization)
  const bytesReadPerTokenGb = weightsGb + kvPerSeqMb / 1024;
  const estDecodeTokPerSecSingle = Math.min(
    240,
    Math.max(2, (gpu.bandwidthGbS * 0.72) / Math.max(bytesReadPerTokenGb, 0.1))
  );

  let riskState: KvBudgetResult['riskState'] = 'Safe';
  let riskExplanation = `Leaves ${freeAfterAllocGb.toFixed(2)} GB unallocated (>= ${safetyMarginGb.toFixed(1)} GB target headroom) for prefill activations and CUDA workspaces.`;

  if (totalAllocatedGb > gpu.vramGb) {
    riskState = 'VRAM Exceeded (OOM)';
    riskExplanation = `Exceeds physical ${gpu.vramGb} GB VRAM by ${(totalAllocatedGb - gpu.vramGb).toFixed(2)} GB. Reduce concurrency, quantize KV cache to FP8/INT8, enable prefix caching, or offload KV blocks.`;
  } else if (freeAfterAllocGb < safetyMarginGb) {
    riskState = 'Low Headroom (Silent OOM Risk)';
    riskExplanation = `Only ${freeAfterAllocGb.toFixed(2)} GB free (< ${safetyMarginGb.toFixed(1)} GB safety margin). Load spikes, NCCL buffers, or long prefill chunks can trigger unpredictable Silent GPU OOMs.`;
  }

  return {
    weightsGb,
    kvBytesPerToken,
    kvPerSeqMb,
    rawKvTotalGb,
    prefixSavingsGb,
    effectiveKvGpuGb,
    offloadedKvGb,
    runtimeOverheadGb,
    safetyMarginGb,
    totalAllocatedGb,
    freeAfterAllocGb,
    utilizationPct,
    maxSafeConcurrency,
    estDecodeTokPerSecSingle,
    riskState,
    riskExplanation,
  };
}
