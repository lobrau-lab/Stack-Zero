import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
} from 'lucide-react';
import { ENGINE_COMPARISON, GPU_PRESETS, MODEL_PRESETS, ModelPreset } from '../data/stackData';
import {
  KvPrecision,
  WeightPrecision,
  calculateKvBudget,
} from '../engines/kvCacheEngine';

export interface ServerConfigSnapshot {
  modelName: string;
  gpuName: string;
  weightPrecision: WeightPrecision;
  kvPrecision: KvPrecision;
  contextTokens: number;
  concurrentSeqs: number;
  prefixCachingEnabled: boolean;
  offloadToHostRam: boolean;
  safetyHeadroomPct: number;
  riskState: string;
  maxSafeConcurrency: number;
}

interface ModelServerLabProps {
  customModelPreset: ModelPreset;
  preferCustomModel?: boolean;
  onConfigChange?: (snapshot: ServerConfigSnapshot) => void;
}

interface SimRequest {
  id: string;
  label: string;
  totalSteps: number;
  doneSteps: number;
  waitSteps: number;
  state: 'queued' | 'running' | 'completed';
  slot: number | null;
  colorClass: string;
}

const INITIAL_SIM_REQUESTS: SimRequest[] = [
  { id: 'R1', label: 'Tool call (short)', totalSteps: 4, doneSteps: 0, waitSteps: 0, state: 'running', slot: 0, colorClass: 'bg-blue-600' },
  { id: 'R2', label: 'Code refactor (long)', totalSteps: 13, doneSteps: 0, waitSteps: 0, state: 'running', slot: 1, colorClass: 'bg-slate-800 dark:bg-slate-400' },
  { id: 'R3', label: 'CLI lookup (short)', totalSteps: 5, doneSteps: 0, waitSteps: 0, state: 'running', slot: 2, colorClass: 'bg-emerald-600' },
  { id: 'R4', label: 'JSON parse (med)', totalSteps: 6, doneSteps: 0, waitSteps: 0, state: 'queued', slot: null, colorClass: 'bg-amber-600' },
  { id: 'R5', label: 'Diff summary (short)', totalSteps: 4, doneSteps: 0, waitSteps: 0, state: 'queued', slot: null, colorClass: 'bg-indigo-600' },
  { id: 'R6', label: 'Agent verify (med)', totalSteps: 6, doneSteps: 0, waitSteps: 0, state: 'queued', slot: null, colorClass: 'bg-teal-600' },
];

export const ModelServerLab: React.FC<ModelServerLabProps> = ({
  customModelPreset,
  preferCustomModel = false,
  onConfigChange,
}) => {
  const allModels = useMemo(
    () => [customModelPreset, ...MODEL_PRESETS],
    [customModelPreset]
  );

  // KV Calculator State
  const [modelId, setModelId] = useState<string>(
    preferCustomModel ? customModelPreset.id : 'llama-8b'
  );
  const [gpuId, setGpuId] = useState<string>('rtx-4090-24');
  const [weightPrecision, setWeightPrecision] = useState<WeightPrecision>('q4_k_m');
  const [kvPrecision, setKvPrecision] = useState<KvPrecision>('fp16');
  const [contextTokens, setContextTokens] = useState<number>(8192);
  const [concurrentSeqs, setConcurrentSeqs] = useState<number>(24);
  const [sharedPrefixTokens, setSharedPrefixTokens] = useState<number>(2048);
  const [prefixCachingEnabled, setPrefixCachingEnabled] = useState<boolean>(true);
  const [offloadToHostRam, setOffloadToHostRam] = useState<boolean>(false);
  const [safetyHeadroomPct, setSafetyHeadroomPct] = useState<number>(15);

  useEffect(() => {
    if (preferCustomModel) {
      setModelId(customModelPreset.id);
    }
  }, [preferCustomModel, customModelPreset.id]);

  // Batching & Paged KV Simulator State
  const [batchMode, setBatchMode] = useState<'continuous' | 'static'>('continuous');
  const [kvAllocMode, setKvAllocMode] = useState<'paged' | 'contiguous'>('paged');
  const [simStep, setSimStep] = useState<number>(0);
  const [simPlaying, setSimPlaying] = useState<boolean>(false);
  const [simRequests, setSimRequests] = useState<SimRequest[]>(INITIAL_SIM_REQUESTS);
  const [slotBubbles, setSlotBubbles] = useState<number>(0);
  const [tokensGenerated, setTokensGenerated] = useState<number>(0);
  const [nextReqNum, setNextReqNum] = useState<number>(7);

  const selectedModel = allModels.find((m) => m.id === modelId) ?? allModels[0];
  const selectedGpu = GPU_PRESETS.find((g) => g.id === gpuId) ?? GPU_PRESETS[1];

  const budget = useMemo(
    () =>
      calculateKvBudget({
        model: selectedModel,
        gpu: selectedGpu,
        weightPrecision,
        kvPrecision,
        contextTokens,
        concurrentSeqs,
        sharedPrefixTokens,
        prefixCachingEnabled,
        offloadToHostRam,
        safetyHeadroomPct,
      }),
    [
      selectedModel,
      selectedGpu,
      weightPrecision,
      kvPrecision,
      contextTokens,
      concurrentSeqs,
      sharedPrefixTokens,
      prefixCachingEnabled,
      offloadToHostRam,
      safetyHeadroomPct,
    ]
  );

  useEffect(() => {
    onConfigChange?.({
      modelName: selectedModel.name,
      gpuName: selectedGpu.name,
      weightPrecision,
      kvPrecision,
      contextTokens,
      concurrentSeqs,
      prefixCachingEnabled,
      offloadToHostRam,
      safetyHeadroomPct,
      riskState: budget.riskState,
      maxSafeConcurrency: budget.maxSafeConcurrency,
    });
  }, [
    onConfigChange,
    selectedModel.name,
    selectedGpu.name,
    weightPrecision,
    kvPrecision,
    contextTokens,
    concurrentSeqs,
    prefixCachingEnabled,
    offloadToHostRam,
    safetyHeadroomPct,
    budget.riskState,
    budget.maxSafeConcurrency,
  ]);

  const resetSimulation = (nextMode = batchMode) => {
    setSimPlaying(false);
    setSimStep(0);
    setSlotBubbles(0);
    setTokensGenerated(0);
    setNextReqNum(7);
    setSimRequests(INITIAL_SIM_REQUESTS.map((r) => ({ ...r })));
    setBatchMode(nextMode);
  };

  const injectLiveRequest = (kind: 'short' | 'long') => {
    const id = `R${nextReqNum}`;
    setNextReqNum((n) => n + 1);
    const colors = ['bg-blue-600', 'bg-emerald-600', 'bg-indigo-600', 'bg-teal-600', 'bg-amber-600'];
    const colorClass = colors[nextReqNum % colors.length];
    setSimRequests((prev) => [
      ...prev,
      {
        id,
        label: kind === 'short' ? 'Burst tool call (short)' : 'Burst synthesis (long)',
        totalSteps: kind === 'short' ? 4 : 11,
        doneSteps: 0,
        waitSteps: 0,
        state: 'queued',
        slot: null,
        colorClass,
      },
    ]);
  };

  const allCompleted = simRequests.every((r) => r.state === 'completed');

  const advanceSimStep = () => {
    setSimRequests((prev) => {
      if (prev.every((r) => r.state === 'completed')) {
        setSimPlaying(false);
        return prev;
      }

      const next = prev.map((r) => ({ ...r }));
      let stepTokens = 0;
      let stepBubbles = 0;

      for (const req of next) {
        if (req.state === 'queued') {
          req.waitSteps += 1;
        } else if (req.state === 'running') {
          if (req.doneSteps < req.totalSteps) {
            req.doneSteps += 1;
            stepTokens += 1;
            if (req.doneSteps >= req.totalSteps && batchMode === 'continuous') {
              req.state = 'completed';
              req.slot = null;
            }
          } else {
            stepBubbles += 1;
          }
        }
      }

      if (batchMode === 'continuous') {
        const usedSlots = new Set(next.filter((r) => r.slot !== null).map((r) => r.slot));
        for (let slotIdx = 0; slotIdx < 3; slotIdx++) {
          if (!usedSlots.has(slotIdx)) {
            const nextQueued = next.find((r) => r.state === 'queued');
            if (nextQueued) {
              nextQueued.state = 'running';
              nextQueued.slot = slotIdx;
              usedSlots.add(slotIdx);
            }
          }
        }
      } else {
        const activeBatch = next.filter((r) => r.state === 'running');
        const batchFinished =
          activeBatch.length === 0 || activeBatch.every((r) => r.doneSteps >= r.totalSteps);
        if (batchFinished) {
          for (const r of activeBatch) {
            r.state = 'completed';
            r.slot = null;
          }
          let slotIdx = 0;
          for (const r of next) {
            if (r.state === 'queued' && slotIdx < 3) {
              r.state = 'running';
              r.slot = slotIdx;
              slotIdx += 1;
            }
          }
        }
      }

      setSimStep((s) => s + 1);
      setTokensGenerated((t) => t + stepTokens);
      setSlotBubbles((b) => b + stepBubbles);
      if (next.every((r) => r.state === 'completed')) {
        setSimPlaying(false);
      }
      return next;
    });
  };

  useEffect(() => {
    if (!simPlaying) return;
    const timer = window.setInterval(() => {
      advanceSimStep();
    }, 620);
    return () => window.clearInterval(timer);
  });

  const avgQueueWait = useMemo(() => {
    const queuedOrStarted = simRequests.slice(3);
    if (queuedOrStarted.length === 0) return 0;
    const sum = queuedOrStarted.reduce((acc, r) => acc + r.waitSteps, 0);
    return sum / queuedOrStarted.length;
  }, [simRequests]);

  const kvBlocks = useMemo(() => {
    const totalBlocks = 48;
    const blocks: {
      id: number;
      owner: string;
      color: string;
      type: 'prefix' | 'active' | 'fragment' | 'free';
    }[] = [];
    const activeReqs = simRequests.filter((r) => r.state === 'running');

    if (kvAllocMode === 'paged') {
      for (let i = 0; i < 4; i++) {
        blocks.push({
          id: i,
          owner: 'Shared Prefix',
          color: 'bg-blue-200 dark:bg-blue-900/60 border-blue-400 dark:border-blue-600',
          type: 'prefix',
        });
      }
      for (const req of activeReqs) {
        const needed = Math.max(1, Math.ceil((req.doneSteps + 1) / 2));
        for (let j = 0; j < needed && blocks.length < totalBlocks; j++) {
          blocks.push({
            id: blocks.length,
            owner: req.id,
            color: `${req.colorClass} border-transparent`,
            type: 'active',
          });
        }
      }
      while (blocks.length < totalBlocks) {
        blocks.push({
          id: blocks.length,
          owner: 'Free',
          color: 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700',
          type: 'free',
        });
      }
    } else {
      for (const req of activeReqs) {
        const used = Math.max(2, Math.ceil((req.doneSteps + 2) / 2) + 2);
        const reserved = 14;
        for (let j = 0; j < reserved && blocks.length < totalBlocks; j++) {
          if (j < used) {
            blocks.push({
              id: blocks.length,
              owner: req.id,
              color: `${req.colorClass} border-transparent`,
              type: 'active',
            });
          } else {
            blocks.push({
              id: blocks.length,
              owner: `${req.id} wasted`,
              color: 'bg-amber-100 dark:bg-amber-950/60 border-amber-300 dark:border-amber-700',
              type: 'fragment',
            });
          }
        }
      }
      while (blocks.length < totalBlocks) {
        blocks.push({
          id: blocks.length,
          owner: 'Free',
          color: 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700',
          type: 'free',
        });
      }
    }
    return blocks;
  }, [simRequests, kvAllocMode]);

  const wastedBlocks = kvBlocks.filter((b) => b.type === 'fragment').length;
  const usedBlocks = kvBlocks.filter((b) => b.type === 'active' || b.type === 'prefix').length;
  const totalSlotSteps = Math.max(1, tokensGenerated + slotBubbles);
  const slotUtilizationPct = Math.round((tokensGenerated / totalSlotSteps) * 100);

  // Quantization Quality vs Throughput Table for active model & GPU
  const quantMatrix = useMemo(() => {
    const rows = [
      {
        label: 'BF16 / FP16 (Reference)',
        format: 'Safetensors · vLLM',
        bpp: 2.0,
        klDiv: '0.000',
        outlierRisk: 'None',
        verdict: 'Baseline quality; highest VRAM cost',
      },
      {
        label: 'FP8 E4M3 (Per-Channel)',
        format: 'Safetensors · vLLM',
        bpp: 1.05,
        klDiv: '0.004',
        outlierRisk: 'Very Low',
        verdict: 'Best datacenter H100/L40S production default',
      },
      {
        label: 'Q6_K (Mixed K-Quant)',
        format: 'GGUF · llama.cpp',
        bpp: 0.82,
        klDiv: '0.008',
        outlierRisk: 'Low',
        verdict: 'Near-lossless coding & JSON tool calling',
      },
      {
        label: 'Q4_K_M + imatrix',
        format: 'GGUF · llama.cpp',
        bpp: 0.59,
        klDiv: '0.031',
        outlierRisk: 'Mitigated',
        verdict: 'Sweet spot for local 16–24 GB GPUs',
      },
      {
        label: 'Naive RTN INT4 (No imatrix)',
        format: 'Unaligned INT4',
        bpp: 0.52,
        klDiv: selectedModel.paramsB <= 8 ? '0.185' : '0.095',
        outlierRisk: 'Severe',
        verdict: 'Avoid on compact models — outlier channels collapse accuracy',
      },
    ];

    return rows.map((r) => {
      const weightsGb = (selectedModel.paramsB * 1e9 * r.bpp) / 1024 ** 3;
      const estTokSec = Math.min(260, (selectedGpu.bandwidthGbS * 0.72) / Math.max(weightsGb, 0.2));
      const fits = weightsGb + 1.5 < selectedGpu.vramGb;
      return { ...r, weightsGb, estTokSec, fits };
    });
  }, [selectedModel.paramsB, selectedGpu.bandwidthGbS, selectedGpu.vramGb]);

  const isGgufFormat = weightPrecision === 'q4_k_m' || weightPrecision === 'q6_k';
  const recommendedEngine = isGgufFormat ? 'llama.cpp (GGUF)' : 'vLLM (Safetensors)';
  const ociManifestPreview = useMemo(() => {
    const slug = selectedModel.id.replace(/[^a-z0-9-]/g, '');
    const ext = isGgufFormat ? 'gguf' : 'safetensors';
    return `{
  "schemaVersion": 2,
  "artifactType": "application/vnd.stackzero.model.v1+json",
  "config": {
    "engine_route": "${isGgufFormat ? 'llama.cpp' : 'vllm'}",
    "format": "${ext}",
    "quantization": "${weightPrecision.toUpperCase()}",
    "kv_dtype": "${kvPrecision.toUpperCase()}",
    "kv_headroom_ratio": ${(safetyHeadroomPct / 100).toFixed(2)}
  },
  "layers": [
    { "mediaType": "application/vnd.model.weights.${ext}", "name": "${slug}-${weightPrecision}.${ext}", "sizeGB": ${budget.weightsGb.toFixed(2)} },
    { "mediaType": "application/vnd.model.tokenizer.json", "digest": "sha256:4f89...c31a" },
    { "mediaType": "application/vnd.model.chat_template.jinja", "stop_token_ids": [128001, 128009] }
  ]
}`;
  }, [selectedModel.id, isGgufFormat, weightPrecision, kvPrecision, safetyHeadroomPct, budget.weightsGb]);

  const scaleDenom = Math.max(selectedGpu.vramGb, budget.totalAllocatedGb);
  const weightsBarPct = (budget.weightsGb / scaleDenom) * 100;
  const kvBarPct = (budget.effectiveKvGpuGb / scaleDenom) * 100;
  const overheadBarPct = (budget.runtimeOverheadGb / scaleDenom) * 100;
  const safetyLinePct = ((selectedGpu.vramGb - budget.safetyMarginGb) / scaleDenom) * 100;
  const physicalLimitPct = (selectedGpu.vramGb / scaleDenom) * 100;

  return (
    <div className="space-y-10">
      {/* Header */}
      <section className="pb-6 border-b border-slate-200 dark:border-slate-800 space-y-2">
        <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
          Universal Model Loader · Paged KV Cache · Continuous Batching · Quantization Matrix
        </p>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Inference Server & KV-Cache Capacity Workbench
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
          Model exact GPU VRAM budgets—including your custom Transformer from the LLM Core Lab—detect
          Silent GPU OOM boundaries, inject live traffic bursts into Continuous Batching, and audit quantization tradeoffs.
        </p>
      </section>

      {/* SECTION 1: Live KV-Cache & Silent GPU OOM Headroom Calculator */}
      <section aria-labelledby="kv-calc-heading" className="space-y-5">
        <div>
          <h2 id="kv-calc-heading" className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            01. Live KV-Cache & Silent GPU OOM Headroom Simulator
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Formula:{' '}
            <span className="font-mono text-xs text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
              KV = 2 × L × H_kv × D_head × dtype × context × concurrent_seqs
            </span>
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 7 cols */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="space-y-1">
                <div className="text-xs text-slate-500 dark:text-slate-400">Memory Governor Status</div>
                <div
                  className={`inline-flex items-center gap-2 text-base font-semibold ${
                    budget.riskState === 'Safe'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : budget.riskState === 'Low Headroom (Silent OOM Risk)'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-red-700 dark:text-red-400'
                  }`}
                >
                  {budget.riskState === 'Safe' && <CheckCircle2 className="w-5 h-5 shrink-0" />}
                  {budget.riskState === 'Low Headroom (Silent OOM Risk)' && (
                    <AlertTriangle className="w-5 h-5 shrink-0" />
                  )}
                  {budget.riskState === 'VRAM Exceeded (OOM)' && (
                    <AlertOctagon className="w-5 h-5 shrink-0" />
                  )}
                  <span>{budget.riskState}</span>
                </div>
              </div>

              <div className="sm:text-right">
                <div className="text-xs text-slate-500 dark:text-slate-400">Allocated / Physical VRAM</div>
                <div className="text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {budget.totalAllocatedGb.toFixed(2)}{' '}
                  <span className="text-sm font-normal text-slate-500 dark:text-slate-400">
                    / {selectedGpu.vramGb} GB
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="relative h-9 w-full bg-slate-100 dark:bg-slate-800 rounded-lg overflow-hidden flex border border-slate-200 dark:border-slate-700">
                <div
                  style={{ width: `${weightsBarPct}%` }}
                  className="bg-slate-800 dark:bg-slate-300 h-full transition-all duration-150"
                  title={`Weights: ${budget.weightsGb.toFixed(2)} GB`}
                />
                <div
                  style={{ width: `${kvBarPct}%` }}
                  className="bg-blue-600 h-full transition-all duration-150"
                  title={`Active GPU KV Cache: ${budget.effectiveKvGpuGb.toFixed(2)} GB`}
                />
                <div
                  style={{ width: `${overheadBarPct}%` }}
                  className="bg-amber-500 h-full transition-all duration-150"
                  title={`CUDA & Activations: ${budget.runtimeOverheadGb.toFixed(2)} GB`}
                />
                <div
                  style={{ left: `${Math.min(99, safetyLinePct)}%` }}
                  className="absolute top-0 bottom-0 w-0.5 bg-red-600 z-10"
                  title={`Safety headroom threshold (${100 - safetyHeadroomPct}% of VRAM)`}
                />
                {budget.totalAllocatedGb > selectedGpu.vramGb && (
                  <div
                    style={{ left: `${physicalLimitPct}%` }}
                    className="absolute top-0 bottom-0 w-0.5 bg-slate-950 dark:bg-white z-20"
                    title={`Physical GPU Limit (${selectedGpu.vramGb} GB)`}
                  />
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-slate-800 dark:bg-slate-300 inline-block" />
                  Weights {budget.weightsGb.toFixed(2)} GB
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
                  GPU KV {budget.effectiveKvGpuGb.toFixed(2)} GB
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
                  CUDA/Act {budget.runtimeOverheadGb.toFixed(2)} GB
                </span>
                <span className="inline-flex items-center gap-1.5 text-red-700 dark:text-red-400">
                  <span className="w-0.5 h-3 bg-red-600 inline-block" />
                  OOM Guard ({safetyHeadroomPct}% reserve)
                </span>
              </div>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 rounded-lg px-4 py-3">
              {budget.riskExplanation}
            </p>

            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">KV / Token</dt>
                <dd className="text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {(budget.kvBytesPerToken / 1024).toFixed(1)} KB
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">KV / Sequence</dt>
                <dd className="text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {budget.kvPerSeqMb.toFixed(0)} MB
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Max Safe Concurrency</dt>
                <dd className="text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {budget.maxSafeConcurrency} seqs
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">Single-Stream Decode</dt>
                <dd className="text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  ~{budget.estDecodeTokPerSecSingle.toFixed(0)} tok/s
                </dd>
              </div>
            </dl>

            {(budget.prefixSavingsGb > 0 || budget.offloadedKvGb > 0) && (
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs font-mono tabular-nums">
                {budget.prefixSavingsGb > 0 && (
                  <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                    Prefix Cache Saved: {budget.prefixSavingsGb.toFixed(2)} GB VRAM
                  </span>
                )}
                {budget.offloadedKvGb > 0 && (
                  <span className="text-blue-700 dark:text-blue-400 font-medium">
                    Offloaded to Host RAM / NVMe: {budget.offloadedKvGb.toFixed(2)} GB
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Right 5 cols: Parameter Control Deck */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="grid grid-cols-1 gap-3.5">
              <div>
                <label htmlFor="model-preset" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Model Architecture ({selectedModel.layers}L · {selectedModel.kvHeads} KV heads)
                </label>
                <select
                  id="model-preset"
                  value={modelId}
                  onChange={(e) => setModelId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  {allModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{selectedModel.notes}</p>
              </div>

              <div>
                <label htmlFor="gpu-preset" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Target Accelerator
                </label>
                <select
                  id="gpu-preset"
                  value={gpuId}
                  onChange={(e) => setGpuId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  {GPU_PRESETS.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} · {g.bandwidthGbS} GB/s
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Weights
                  </span>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                    {(['fp16', 'fp8', 'q6_k', 'q4_k_m'] as WeightPrecision[]).map((wp) => (
                      <button
                        key={wp}
                        type="button"
                        onClick={() => setWeightPrecision(wp)}
                        className={`py-1 text-xs font-mono rounded transition-colors cursor-pointer ${
                          weightPrecision === wp
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-medium shadow-sm'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        {wp.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    KV Cache Dtype
                  </span>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                    {(['fp16', 'fp8', 'int8', 'q4_0'] as KvPrecision[]).map((kp) => (
                      <button
                        key={kp}
                        type="button"
                        onClick={() => setKvPrecision(kp)}
                        className={`py-1 text-xs font-mono rounded transition-colors cursor-pointer ${
                          kvPrecision === kp
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-medium shadow-sm'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        {kp.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-3 pt-1">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <label htmlFor="ctx-slider" className="font-medium text-slate-700 dark:text-slate-300">
                      Context Length
                    </label>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {contextTokens.toLocaleString()} tokens
                    </span>
                  </div>
                  <input
                    id="ctx-slider"
                    type="range"
                    min={2048}
                    max={65536}
                    step={2048}
                    value={contextTokens}
                    onChange={(e) => setContextTokens(Number(e.target.value))}
                    className="w-full precision-slider"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <label htmlFor="conc-slider" className="font-medium text-slate-700 dark:text-slate-300">
                      Concurrent Sequences
                    </label>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {concurrentSeqs} reqs
                    </span>
                  </div>
                  <input
                    id="conc-slider"
                    type="range"
                    min={1}
                    max={128}
                    step={1}
                    value={concurrentSeqs}
                    onChange={(e) => setConcurrentSeqs(Number(e.target.value))}
                    className="w-full precision-slider"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <label htmlFor="headroom-slider" className="font-medium text-slate-700 dark:text-slate-300">
                      Silent OOM Safety Headroom
                    </label>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {safetyHeadroomPct}% VRAM
                    </span>
                  </div>
                  <input
                    id="headroom-slider"
                    type="range"
                    min={5}
                    max={25}
                    step={1}
                    value={safetyHeadroomPct}
                    onChange={(e) => setSafetyHeadroomPct(Number(e.target.value))}
                    className="w-full precision-slider"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                  <span className="text-slate-700 dark:text-slate-300 font-medium">
                    Prefix Caching (shared {sharedPrefixTokens.toLocaleString()} tok system/MCP prompt)
                  </span>
                  <input
                    type="checkbox"
                    checked={prefixCachingEnabled}
                    onChange={(e) => setPrefixCachingEnabled(e.target.checked)}
                    className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
                  />
                </label>

                {prefixCachingEnabled && (
                  <div className="space-y-1 pl-0.5">
                    <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>Shared Prefix Length</span>
                      <span className="font-mono tabular-nums">{sharedPrefixTokens.toLocaleString()} tok</span>
                    </div>
                    <input
                      type="range"
                      min={512}
                      max={8192}
                      step={512}
                      value={sharedPrefixTokens}
                      onChange={(e) => setSharedPrefixTokens(Number(e.target.value))}
                      className="w-full precision-slider"
                    />
                  </div>
                )}

                <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                  <span className="text-slate-700 dark:text-slate-300 font-medium">
                    KV Cache Offloading to Host RAM / NVMe
                  </span>
                  <input
                    type="checkbox"
                    checked={offloadToHostRam}
                    onChange={(e) => setOffloadToHostRam(e.target.checked)}
                    className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: Continuous Batching & Paged KV Block Allocator Simulation */}
      <section
        aria-labelledby="batching-sim-heading"
        className="space-y-5 pt-4 border-t border-slate-200 dark:border-slate-800"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 id="batching-sim-heading" className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              02. Continuous Batching & Paged KV Block Simulator
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Inject live burst requests while stepping through a 3-slot scheduler to compare queue wait latency, slot bubbles, and PagedAttention block density.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (allCompleted) resetSimulation(batchMode);
                setSimPlaying((p) => !p);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {simPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{simPlaying ? 'Pause' : allCompleted ? 'Replay' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={advanceSimStep}
              disabled={allCompleted}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5" />
              <span>Step +1</span>
            </button>
            <button
              type="button"
              onClick={() => injectLiveRequest('short')}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Short Req</span>
            </button>
            <button
              type="button"
              onClick={() => injectLiveRequest('long')}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Long Req</span>
            </button>
            <button
              type="button"
              onClick={() => resetSimulation(batchMode)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => resetSimulation('continuous')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                batchMode === 'continuous'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Continuous Batching
            </button>
            <button
              type="button"
              onClick={() => resetSimulation('static')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                batchMode === 'static'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Static Batching
            </button>
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setKvAllocMode('paged')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                kvAllocMode === 'paged'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Paged KV + Prefix Sharing
            </button>
            <button
              type="button"
              onClick={() => setKvAllocMode('contiguous')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                kvAllocMode === 'contiguous'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Contiguous Pre-Allocation
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800 text-xs font-mono tabular-nums">
              <span className="text-slate-800 dark:text-slate-200 font-semibold">
                Decode Step: {simStep}
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                Tokens: {tokensGenerated} · Bubbles:{' '}
                <strong
                  className={
                    slotBubbles > 0
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }
                >
                  {slotBubbles}
                </strong>{' '}
                · Slot Util: {slotUtilizationPct}% · Avg Queue Wait: {avgQueueWait.toFixed(1)} steps
              </span>
            </div>

            <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
              {simRequests.map((req) => {
                const pct = Math.round((req.doneSteps / req.totalSteps) * 100);
                const isHeldHostage =
                  batchMode === 'static' && req.state === 'running' && req.doneSteps >= req.totalSteps;

                return (
                  <div key={req.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {req.id}
                        </span>
                        <span className="text-slate-600 dark:text-slate-400">{req.label}</span>
                        {req.slot !== null && (
                          <span className="font-mono text-[11px] text-blue-700 dark:text-blue-400">
                            · Slot {req.slot}
                          </span>
                        )}
                      </div>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {isHeldHostage
                          ? 'BLOCKED (waiting on longest)'
                          : req.state === 'completed'
                          ? `Completed (waited ${req.waitSteps}s)`
                          : req.state === 'queued'
                          ? `Queued (wait ${req.waitSteps}s)`
                          : `${req.doneSteps}/${req.totalSteps} tok`}
                      </span>
                    </div>
                    <div className="h-2.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        style={{ width: `${pct}%` }}
                        className={`h-full transition-all duration-150 ${
                          isHeldHostage ? 'bg-amber-400' : req.colorClass
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Physical GPU Block Pool</div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  48 KV Blocks (16 tokens / block)
                </div>
              </div>
              <div className="text-right font-mono tabular-nums text-xs">
                <div className="text-slate-900 dark:text-slate-100 font-medium">
                  {usedBlocks}/48 active
                </div>
                <div
                  className={
                    wastedBlocks > 0
                      ? 'text-amber-700 dark:text-amber-400 font-medium'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }
                >
                  {wastedBlocks} wasted ({Math.round((wastedBlocks / 48) * 100)}%)
                </div>
              </div>
            </div>

            <div className="grid grid-cols-8 gap-1.5">
              {kvBlocks.map((blk) => (
                <div
                  key={blk.id}
                  title={`Block #${blk.id}: ${blk.owner}`}
                  className={`h-7 rounded border flex items-center justify-center text-[10px] font-mono ${
                    blk.type === 'active'
                      ? `${blk.color} text-white`
                      : blk.type === 'prefix'
                      ? `${blk.color} text-blue-900 dark:text-blue-200`
                      : blk.type === 'fragment'
                      ? `${blk.color} text-amber-900 dark:text-amber-200`
                      : `${blk.color} text-slate-400`
                  }`}
                >
                  {blk.type === 'prefix'
                    ? 'PFX'
                    : blk.type === 'active'
                    ? blk.owner
                    : blk.type === 'fragment'
                    ? 'PAD'
                    : ''}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-400 pt-1">
              <span>PFX = Shared system prefix</span>
              <span>·</span>
              <span>PAD = Contiguous over-reservation waste</span>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3: Quantization Quality & Outlier Channel Matrix */}
      <section
        aria-labelledby="quant-matrix-heading"
        className="space-y-4 pt-4 border-t border-slate-200 dark:border-slate-800"
      >
        <div>
          <h2 id="quant-matrix-heading" className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            03. Quantization Quality, Outlier Channels & Throughput ({selectedModel.paramsB}B on {selectedGpu.vramGb} GB)
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Compare importance-matrix (imatrix) quantization against naive RTN INT4 to protect emergent outlier activation channels in compact models.
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px] text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 font-medium">Quantization Scheme</th>
                <th className="py-3 px-4 font-medium">Engine / Format</th>
                <th className="py-3 px-4 font-medium text-right">Weights VRAM</th>
                <th className="py-3 px-4 font-medium text-right">Est. Decode</th>
                <th className="py-3 px-4 font-medium text-right">Mean KL Div</th>
                <th className="py-3 px-4 font-medium">Outlier Risk & Guidance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {quantMatrix.map((row) => (
                <tr key={row.label} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">{row.label}</td>
                  <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-400">{row.format}</td>
                  <td
                    className={`py-3 px-4 font-mono tabular-nums text-right ${
                      row.fits
                        ? 'text-slate-900 dark:text-slate-100'
                        : 'text-red-700 dark:text-red-400 font-semibold'
                    }`}
                  >
                    {row.weightsGb.toFixed(2)} GB {!row.fits && '(OOM)'}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300">
                    ~{row.estTokSec.toFixed(0)} tok/s
                  </td>
                  <td
                    className={`py-3 px-4 font-mono tabular-nums text-right ${
                      row.outlierRisk === 'Severe'
                        ? 'text-red-700 dark:text-red-400 font-semibold'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {row.klDiv}
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                    <span
                      className={`font-medium ${
                        row.outlierRisk === 'Severe'
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {row.outlierRisk}
                    </span>{' '}
                    · {row.verdict}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* SECTION 4: Engine Matrix & OCI Model Artifact Manifest */}
      <section
        aria-labelledby="engine-matrix-heading"
        className="space-y-5 pt-4 border-t border-slate-200 dark:border-slate-800"
      >
        <div>
          <h2 id="engine-matrix-heading" className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            04. Universal Loader Engine Routing & OCI Artifact Spec
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Package weights, tokenizer, and chat templates as content-addressed OCI artifacts. Route{' '}
            <strong className="font-medium text-slate-800 dark:text-slate-200">GGUF to llama.cpp</strong> and{' '}
            <strong className="font-medium text-slate-800 dark:text-slate-200">Safetensors to vLLM</strong> automatically.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[540px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Dimension</th>
                  <th className="py-3 px-4">vLLM</th>
                  <th className="py-3 px-4">llama.cpp</th>
                  <th className="py-3 px-4">Custom Rust Engine</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {ENGINE_COMPARISON.map((row) => (
                  <tr key={row.dimension} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">{row.dimension}</td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400">{row.vllm}</td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400">{row.llamaCpp}</td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400">{row.customRust}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-900 dark:text-slate-100">Live OCI Artifact Manifest</span>
              <span className="font-mono text-blue-700 dark:text-blue-400">Auto-Route: {recommendedEngine}</span>
            </div>
            <pre className="p-3.5 rounded-lg bg-slate-900 dark:bg-slate-950 text-slate-100 text-[11px] font-mono overflow-x-auto leading-relaxed">
              {ociManifestPreview}
            </pre>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Bundling <span className="font-mono">stop_token_ids</span> and{' '}
              <span className="font-mono">chat_template.jinja</span> in the OCI manifest eliminates
              cross-engine infinite generation bugs.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
