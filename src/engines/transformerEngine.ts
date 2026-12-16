import { ModelPreset } from '../data/stackData';

export interface CustomTransformerSpec {
  name: string;
  vocabSize: number;
  layers: number;
  hiddenSize: number;
  qHeads: number;
  kvHeads: number;
  ffnMultiplier: number; // e.g., 2.67 for SwiGLU (3 matrices), 4.0 for Standard GELU (2 matrices)
  useSwiGlu: boolean;
  tieEmbeddings: boolean;
  ropeTheta: number;
  nativeContext: number;
  trainingTokensB: number; // Billions of tokens
  gpuCluster: '1x-4090' | '4x-h100' | '8x-h100' | '64x-h100';
}

export interface TransformerMetrics {
  headDim: number;
  intermediateSize: number;
  embedParamsM: number;
  attnParamsM: number;
  ffnParamsM: number;
  normParamsM: number;
  lmHeadParamsM: number;
  totalParamsM: number;
  totalParamsB: number;
  gqaRatio: number;
  kvReductionVsMha: number;
  kvBytesPerTokenFp16: number;
  chinchillaTokensPerParam: number;
  chinchillaStatus: 'Undertrained' | 'Chinchilla Optimal' | 'Inference-Optimal (Overtrained)';
  totalTrainingFlops: number; // raw FLOPs (6 * N * D)
  estTrainingHours: number;
  estTrainingDays: number;
  trainingStaticMemGb: number; // BF16 weights + FP32 master + AdamW m/v + grads (~18 bytes/param)
  ropeSafeContextEst: number;
  toModelPreset: ModelPreset;
}

export const CLUSTER_SPECS: Record<
  CustomTransformerSpec['gpuCluster'],
  { label: string; bf16TflopsTotal: number; mfu: number; totalVramGb: number }
> = {
  '1x-4090': { label: '1× RTX 4090 (24 GB)', bf16TflopsTotal: 165, mfu: 0.42, totalVramGb: 24 },
  '4x-h100': { label: '4× H100 SXM (320 GB)', bf16TflopsTotal: 3956, mfu: 0.48, totalVramGb: 320 },
  '8x-h100': { label: '8× H100 SXM (640 GB)', bf16TflopsTotal: 7912, mfu: 0.48, totalVramGb: 640 },
  '64x-h100': { label: '64× H100 Cluster (5.1 TB)', bf16TflopsTotal: 63296, mfu: 0.44, totalVramGb: 5120 },
};

export const DEFAULT_CUSTOM_TRANSFORMER: CustomTransformerSpec = {
  name: 'Custom-1.8B-GQA',
  vocabSize: 65536,
  layers: 24,
  hiddenSize: 2048,
  qHeads: 16,
  kvHeads: 4,
  ffnMultiplier: 2.75,
  useSwiGlu: true,
  tieEmbeddings: false,
  ropeTheta: 500000,
  nativeContext: 16384,
  trainingTokensB: 80,
  gpuCluster: '4x-h100',
};

function roundToMultiple(val: number, mult: number): number {
  return Math.max(mult, Math.round(val / mult) * mult);
}

export function analyzeTransformer(spec: CustomTransformerSpec): TransformerMetrics {
  const safeQHeads = Math.max(1, spec.qHeads);
  const safeKvHeads = Math.max(1, Math.min(spec.kvHeads, safeQHeads));
  const headDim = Math.max(32, Math.floor(spec.hiddenSize / safeQHeads));
  const intermediateSize = roundToMultiple(spec.hiddenSize * spec.ffnMultiplier, 128);

  // Exact parameter counts
  const embedParams = spec.vocabSize * spec.hiddenSize;

  // Per-layer attention: W_q (d * qH * d_h) + W_k (d * kvH * d_h) + W_v (d * kvH * d_h) + W_o (qH * d_h * d)
  const attnPerLayer =
    spec.hiddenSize * (safeQHeads * headDim) +
    2 * spec.hiddenSize * (safeKvHeads * headDim) +
    safeQHeads * headDim * spec.hiddenSize;
  const attnParams = attnPerLayer * spec.layers;

  // Per-layer FFN: SwiGLU has 3 projections (gate, up, down); Standard GELU has 2 (up, down)
  const ffnMatrices = spec.useSwiGlu ? 3 : 2;
  const ffnParams = ffnMatrices * spec.hiddenSize * intermediateSize * spec.layers;

  // RMSNorm parameters: 2 per layer + 1 final norm
  const normParams = (2 * spec.layers + 1) * spec.hiddenSize;

  // LM head (0 extra params if weight-tied to token embeddings)
  const lmHeadParams = spec.tieEmbeddings ? 0 : spec.vocabSize * spec.hiddenSize;

  const totalParams = embedParams + attnParams + ffnParams + normParams + lmHeadParams;
  const totalParamsM = totalParams / 1e6;
  const totalParamsB = totalParams / 1e9;

  const gqaRatio = safeQHeads / safeKvHeads;
  const kvReductionVsMha = gqaRatio;
  const kvBytesPerTokenFp16 = 2 * spec.layers * safeKvHeads * headDim * 2;

  // Chinchilla scaling ratio: D / N
  const chinchillaTokensPerParam = (spec.trainingTokensB * 1e9) / Math.max(totalParams, 1);
  let chinchillaStatus: TransformerMetrics['chinchillaStatus'] = 'Chinchilla Optimal';
  if (chinchillaTokensPerParam < 15) {
    chinchillaStatus = 'Undertrained';
  } else if (chinchillaTokensPerParam > 40) {
    chinchillaStatus = 'Inference-Optimal (Overtrained)';
  }

  // Training compute FLOPs: ~6 * N * D
  const totalTrainingFlops = 6 * totalParams * (spec.trainingTokensB * 1e9);
  const cluster = CLUSTER_SPECS[spec.gpuCluster];
  const effectiveFlopsPerSec = cluster.bf16TflopsTotal * 1e12 * cluster.mfu;
  const estTrainingSeconds = totalTrainingFlops / effectiveFlopsPerSec;
  const estTrainingHours = estTrainingSeconds / 3600;
  const estTrainingDays = estTrainingHours / 24;

  // Static mixed-precision AdamW memory: 2B (bf16 weights) + 2B (bf16 grads) + 4B (fp32 master) + 8B (Adam m,v) = 16 bytes/param
  const trainingStaticMemGb = (totalParams * 16) / 1024 ** 3;

  // RoPE base heuristic: theta=10k comfortably supports ~4k-8k; theta=500k supports ~64k-128k; theta=1M supports ~256k
  const ropeSafeContextEst =
    spec.ropeTheta >= 1000000 ? 131072 : spec.ropeTheta >= 500000 ? 65536 : spec.ropeTheta >= 100000 ? 32768 : 8192;

  const toModelPreset: ModelPreset = {
    id: 'custom-designed',
    name: `${spec.name} (${totalParamsB.toFixed(2)}B · Custom)`,
    paramsB: Number(totalParamsB.toFixed(2)),
    layers: spec.layers,
    hiddenSize: spec.hiddenSize,
    qHeads: safeQHeads,
    kvHeads: safeKvHeads,
    headDim,
    architecture: `Custom · RoPE θ=${spec.ropeTheta.toLocaleString()} · ${spec.useSwiGlu ? 'SwiGLU' : 'GELU'}`,
    notes: `Designed in Transformer Lab (${spec.layers}L, d=${spec.hiddenSize}, GQA ${gqaRatio.toFixed(0)}:1).`,
  };

  return {
    headDim,
    intermediateSize,
    embedParamsM: embedParams / 1e6,
    attnParamsM: attnParams / 1e6,
    ffnParamsM: ffnParams / 1e6,
    normParamsM: normParams / 1e6,
    lmHeadParamsM: lmHeadParams / 1e6,
    totalParamsM,
    totalParamsB,
    gqaRatio,
    kvReductionVsMha,
    kvBytesPerTokenFp16,
    chinchillaTokensPerParam,
    chinchillaStatus,
    totalTrainingFlops,
    estTrainingHours,
    estTrainingDays,
    trainingStaticMemGb,
    ropeSafeContextEst,
    toModelPreset,
  };
}
