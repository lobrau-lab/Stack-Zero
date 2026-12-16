import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Code2,
  Info,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import {
  FertilityReport,
  TOKENIZER_SAMPLES,
  simulateTokenization,
} from '../engines/tokenizerEngine';
import {
  CLUSTER_SPECS,
  CustomTransformerSpec,
  DEFAULT_CUSTOM_TRANSFORMER,
  analyzeTransformer,
} from '../engines/transformerEngine';

interface LayerGradRow {
  layer: string;
  module: string;
  paramCountM: number;
  gradNorm: number;
  status: 'Finite & Nonzero' | 'Zero Gradient (Dead Kernel)';
}

interface LlmCoreLabProps {
  transformerSpec: CustomTransformerSpec;
  onChangeTransformerSpec: (spec: CustomTransformerSpec) => void;
  onSendToKvServer: () => void;
  onOpenStarterCode: () => void;
}

type LlmSubTab = 'architecture' | 'tokenizer' | 'training';

export const LlmCoreLab: React.FC<LlmCoreLabProps> = ({
  transformerSpec,
  onChangeTransformerSpec,
  onSendToKvServer,
  onOpenStarterCode,
}) => {
  const [subTab, setSubTab] = useState<LlmSubTab>('architecture');

  // Tokenizer state
  const [selectedSampleId, setSelectedSampleId] = useState<string>('bn-news');
  const [inputText, setInputText] = useState<string>(TOKENIZER_SAMPLES[1].text);
  const [compareMode, setCompareMode] = useState<
    'english-centric-32k' | 'balanced-multilingual-128k'
  >('english-centric-32k');
  const [hoveredTokenIdx, setHoveredTokenIdx] = useState<number | null>(null);

  // Gradient-Flow Arbiter & WSD state
  const [injectDeadKernel, setInjectDeadKernel] = useState<boolean>(true);
  const [warmupPct, setWarmupPct] = useState<number>(8);
  const [decayPct, setDecayPct] = useState<number>(15);

  // Transformer architecture analysis
  const archMetrics = useMemo(() => analyzeTransformer(transformerSpec), [transformerSpec]);

  const updateSpec = <K extends keyof CustomTransformerSpec>(
    key: K,
    value: CustomTransformerSpec[K]
  ) => {
    const next = { ...transformerSpec, [key]: value };
    // Keep kvHeads <= qHeads and a clean divisor where possible
    if (key === 'qHeads' && next.kvHeads > next.qHeads) {
      next.kvHeads = next.qHeads;
    }
    onChangeTransformerSpec(next);
  };

  // Tokenizer reports
  const activeReport: FertilityReport = useMemo(
    () => simulateTokenization(inputText, compareMode),
    [inputText, compareMode]
  );

  const baselineEnglishReport: FertilityReport = useMemo(
    () => simulateTokenization(TOKENIZER_SAMPLES[0].text, 'english-centric-32k'),
    []
  );

  const oppositeReport: FertilityReport = useMemo(
    () =>
      simulateTokenization(
        inputText,
        compareMode === 'english-centric-32k'
          ? 'balanced-multilingual-128k'
          : 'english-centric-32k'
      ),
    [inputText, compareMode]
  );

  const handleSelectSample = (sampleId: string) => {
    const sample = TOKENIZER_SAMPLES.find((s) => s.id === sampleId);
    if (sample) {
      setSelectedSampleId(sampleId);
      setInputText(sample.text);
      setHoveredTokenIdx(null);
    }
  };

  // WSD LR + Deceptive Loss curves
  const chartData = useMemo(() => {
    const points: { step: number; lr: number; healthyLoss: number; brokenLoss: number }[] = [];
    const stableEnd = Math.max(warmupPct + 10, 100 - decayPct);

    for (let s = 0; s <= 100; s += 2) {
      let lr = 1.0;
      if (s < warmupPct) {
        lr = s / Math.max(warmupPct, 1);
      } else if (s >= stableEnd) {
        const prog = (s - stableEnd) / Math.max(100 - stableEnd, 1);
        lr = Math.max(0.08, 1.0 - Math.sqrt(prog) * 0.92);
      }

      const baseDrop = 3.8 * Math.exp(-s / 24) + 1.65;
      const annealBonus =
        s >= stableEnd ? -0.26 * ((s - stableEnd) / Math.max(100 - stableEnd, 1)) : 0;
      const healthyLoss = Number((baseDrop + annealBonus).toFixed(3));
      const brokenLoss = Number((baseDrop + 0.14 + annealBonus * 0.45).toFixed(3));

      points.push({ step: s, lr, healthyLoss, brokenLoss });
    }
    return { points, stableEnd };
  }, [warmupPct, decayPct]);

  const gradRows: LayerGradRow[] = useMemo(
    () => [
      {
        layer: 'tok_embeddings.weight',
        module: `Token Embeddings (${(transformerSpec.vocabSize / 1000).toFixed(0)}k × ${transformerSpec.hiddenSize})`,
        paramCountM: Number(archMetrics.embedParamsM.toFixed(1)),
        gradNorm: 0.4182,
        status: 'Finite & Nonzero',
      },
      {
        layer: 'layers.0.attn.wqkv',
        module: `GQA Attention (${transformerSpec.qHeads}Q / ${transformerSpec.kvHeads}KV)`,
        paramCountM: Number((archMetrics.attnParamsM / transformerSpec.layers).toFixed(1)),
        gradNorm: 0.1945,
        status: 'Finite & Nonzero',
      },
      {
        layer: `layers.${Math.floor(transformerSpec.layers / 2)}.ffn.swiglu_fused`,
        module: 'Custom Fused SwiGLU Kernel',
        paramCountM: Number((archMetrics.ffnParamsM / transformerSpec.layers).toFixed(1)),
        gradNorm: injectDeadKernel ? 0.0 : 0.1631,
        status: injectDeadKernel ? 'Zero Gradient (Dead Kernel)' : 'Finite & Nonzero',
      },
      {
        layer: `layers.${Math.floor(transformerSpec.layers / 2)}.norm.rmsnorm`,
        module: 'Pre-FFN RMSNorm Scale',
        paramCountM: 0.002,
        gradNorm: injectDeadKernel ? 0.0 : 0.0842,
        status: injectDeadKernel ? 'Zero Gradient (Dead Kernel)' : 'Finite & Nonzero',
      },
      {
        layer: `layers.${transformerSpec.layers - 1}.attn.wo`,
        module: 'Final Attention Output Proj',
        paramCountM: Number((archMetrics.attnParamsM / (transformerSpec.layers * 2)).toFixed(1)),
        gradNorm: 0.2214,
        status: 'Finite & Nonzero',
      },
      {
        layer: 'lm_head.weight',
        module: transformerSpec.tieEmbeddings ? 'Weight-Tied Output Proj' : 'Untied Output Projection',
        paramCountM: Number(archMetrics.lmHeadParamsM.toFixed(1)),
        gradNorm: 0.5893,
        status: 'Finite & Nonzero',
      },
    ],
    [injectDeadKernel, transformerSpec, archMetrics]
  );

  const deadLayerCount = gradRows.filter((r) => r.status !== 'Finite & Nonzero').length;

  const svgW = 580;
  const svgH = 220;
  const padL = 44;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const toX = (step: number) => padL + (step / 100) * plotW;
  const toLossY = (loss: number) => padT + ((5.8 - loss) / (5.8 - 1.2)) * plotH;
  const toLrY = (lr: number) => padT + (1 - lr) * plotH;

  const healthyPolyline = chartData.points
    .map((p) => `${toX(p.step).toFixed(1)},${toLossY(p.healthyLoss).toFixed(1)}`)
    .join(' ');
  const brokenPolyline = chartData.points
    .map((p) => `${toX(p.step).toFixed(1)},${toLossY(p.brokenLoss).toFixed(1)}`)
    .join(' ');
  const lrPolyline = chartData.points
    .map((p) => `${toX(p.step).toFixed(1)},${toLrY(p.lr).toFixed(1)}`)
    .join(' ');

  const statusColors = {
    Optimal: 'text-emerald-700 dark:text-emerald-400',
    Degraded: 'text-amber-700 dark:text-amber-400',
    'Fertility Trap': 'text-red-700 dark:text-red-400',
  };

  // Parameter share percentages for stacked bar
  const pDenom = Math.max(archMetrics.totalParamsM, 0.001);
  const embedPct = (archMetrics.embedParamsM / pDenom) * 100;
  const attnPct = (archMetrics.attnParamsM / pDenom) * 100;
  const ffnPct = (archMetrics.ffnParamsM / pDenom) * 100;
  const lmHeadPct = (archMetrics.lmHeadParamsM / pDenom) * 100;

  return (
    <div className="space-y-8">
      {/* Header + Segmented Instrument Selector */}
      <section className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-2 max-w-3xl">
          <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
            LLM Core · Architecture Sizing · Byte-Level BPE · Gradient-Flow Arbiter
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Custom LLM Architecture, Tokenizer & Training Lab
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Size your decoder-only Transformer with exact parameter and Chinchilla FLOP math, audit
            multilingual tokenizer fertility, and verify training gradients against silent kernel bugs.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="LLM Core sub-labs"
          className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start shrink-0"
        >
          {(
            [
              ['architecture', 'Architecture Designer'],
              ['tokenizer', 'BPE Fertility'],
              ['training', 'WSD & Arbiter'],
            ] as [LlmSubTab, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={subTab === key}
              onClick={() => setSubTab(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === key
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {/* SUB-LAB 1: Custom Transformer Architecture & Chinchilla Compute Designer */}
      {subTab === 'architecture' && (
        <section aria-labelledby="arch-designer-heading" className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2
                id="arch-designer-heading"
                className="text-xl font-semibold text-slate-900 dark:text-slate-100"
              >
                01. Decoder-Only Transformer & Compute-Optimal Designer
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Design your custom model hyperparameters and push the resulting architecture directly to the KV-Cache Server Simulator or PyTorch Starter Code Generator.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onChangeTransformerSpec(DEFAULT_CUSTOM_TRANSFORMER)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 self-start cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Defaults</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 7 cols: Live Telemetry, Parameter Breakdown, Chinchilla & Actions */}
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Total Trainable Parameters · Head Dim {archMetrics.headDim} · FFN Hidden{' '}
                    {archMetrics.intermediateSize}
                  </div>
                  <div className="text-3xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {archMetrics.totalParamsB >= 1
                      ? `${archMetrics.totalParamsB.toFixed(2)}B`
                      : `${archMetrics.totalParamsM.toFixed(0)}M`}
                    <span className="text-sm font-normal text-slate-500 dark:text-slate-400 ml-2">
                      ({archMetrics.totalParamsM.toFixed(1)}M exact)
                    </span>
                  </div>
                </div>

                <div className="sm:text-right">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Chinchilla Ratio (D / N)</div>
                  <div
                    className={`inline-flex items-center gap-1.5 text-sm font-semibold mt-1 ${
                      archMetrics.chinchillaStatus === 'Undertrained'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {archMetrics.chinchillaStatus === 'Undertrained' ? (
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    )}
                    <span>
                      {archMetrics.chinchillaTokensPerParam.toFixed(1)}x · {archMetrics.chinchillaStatus}
                    </span>
                  </div>
                </div>
              </div>

              {/* Parameter Distribution Stacked Bar */}
              <div className="space-y-2.5">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Parameter Footprint Breakdown
                </div>
                <div className="h-7 w-full bg-slate-100 dark:bg-slate-800 rounded-lg overflow-hidden flex border border-slate-200 dark:border-slate-700">
                  <div
                    style={{ width: `${embedPct}%` }}
                    className="bg-blue-600 h-full transition-all duration-150"
                    title={`Token Embeddings: ${archMetrics.embedParamsM.toFixed(1)}M`}
                  />
                  <div
                    style={{ width: `${attnPct}%` }}
                    className="bg-emerald-600 h-full transition-all duration-150"
                    title={`GQA Attention: ${archMetrics.attnParamsM.toFixed(1)}M`}
                  />
                  <div
                    style={{ width: `${ffnPct}%` }}
                    className="bg-slate-800 dark:bg-slate-300 h-full transition-all duration-150"
                    title={`FFN Blocks: ${archMetrics.ffnParamsM.toFixed(1)}M`}
                  />
                  {!transformerSpec.tieEmbeddings && (
                    <div
                      style={{ width: `${lmHeadPct}%` }}
                      className="bg-amber-500 h-full transition-all duration-150"
                      title={`Untied LM Head: ${archMetrics.lmHeadParamsM.toFixed(1)}M`}
                    />
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
                    Embed {archMetrics.embedParamsM.toFixed(1)}M ({embedPct.toFixed(0)}%)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
                    Attn {archMetrics.attnParamsM.toFixed(1)}M ({attnPct.toFixed(0)}%)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-slate-800 dark:bg-slate-300 inline-block" />
                    {transformerSpec.useSwiGlu ? 'SwiGLU' : 'GELU'} FFN {archMetrics.ffnParamsM.toFixed(1)}M ({ffnPct.toFixed(0)}%)
                  </span>
                  {!transformerSpec.tieEmbeddings && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
                      LM Head {archMetrics.lmHeadParamsM.toFixed(1)}M ({lmHeadPct.toFixed(0)}%)
                    </span>
                  )}
                </div>
              </div>

              {/* Core Engineering Metrics Grid */}
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">KV Compression</dt>
                  <dd className="text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {archMetrics.kvReductionVsMha.toFixed(0)}x vs MHA
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">FP16 KV / Token</dt>
                  <dd className="text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {(archMetrics.kvBytesPerTokenFp16 / 1024).toFixed(1)} KB
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Static AdamW Mem</dt>
                  <dd className="text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {archMetrics.trainingStaticMemGb.toFixed(1)} GB
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Est. Pretrain Time</dt>
                  <dd className="text-base font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {archMetrics.estTrainingDays >= 1
                      ? `${archMetrics.estTrainingDays.toFixed(1)} days`
                      : `${archMetrics.estTrainingHours.toFixed(1)} hrs`}
                  </dd>
                </div>
              </dl>

              {/* RoPE Base Advisory */}
              <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 rounded-lg p-4 text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
                <div className="flex items-center justify-between font-medium text-slate-900 dark:text-slate-100">
                  <span>RoPE Context & Compute Advisory</span>
                  <span className="font-mono tabular-nums">
                    {(archMetrics.totalTrainingFlops / 1e21).toFixed(2)} ZettaFLOPs (6ND)
                  </span>
                </div>
                <p className="leading-relaxed">
                  With RoPE base <span className="font-mono">θ = {transformerSpec.ropeTheta.toLocaleString()}</span>,
                  stable attention extrapolates reliably up to ~
                  <span className="font-mono font-medium">
                    {archMetrics.ropeSafeContextEst.toLocaleString()}
                  </span>{' '}
                  tokens.
                  {transformerSpec.nativeContext > archMetrics.ropeSafeContextEst
                    ? ' Warning: target context exceeds safe RoPE theta frequency range—increase θ to 500,000+ or apply YaRN scaling.'
                    : ' Target native context fits comfortably inside RoPE phase resolution.'}
                </p>
              </div>

              {/* Action Buttons linking directly to Server Lab & Starter Code */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onSendToKvServer}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Load Into KV Server Simulator</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onOpenStarterCode}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Generate PyTorch model.py</span>
                </button>
              </div>
            </div>

            {/* Right 5 cols: Architecture Hyperparameter Deck */}
            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="space-y-1">
                <label htmlFor="custom-model-name" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Architecture Identifier
                </label>
                <input
                  id="custom-model-name"
                  type="text"
                  value={transformerSpec.name}
                  onChange={(e) => updateSpec('name', e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="space-y-3">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <label htmlFor="layers-slider" className="font-medium text-slate-700 dark:text-slate-300">
                      Transformer Layers (L)
                    </label>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {transformerSpec.layers}
                    </span>
                  </div>
                  <input
                    id="layers-slider"
                    type="range"
                    min={6}
                    max={64}
                    step={2}
                    value={transformerSpec.layers}
                    onChange={(e) => updateSpec('layers', Number(e.target.value))}
                    className="w-full precision-slider"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <label htmlFor="dmodel-slider" className="font-medium text-slate-700 dark:text-slate-300">
                      Hidden Dimension (d_model)
                    </label>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {transformerSpec.hiddenSize}
                    </span>
                  </div>
                  <input
                    id="dmodel-slider"
                    type="range"
                    min={768}
                    max={6144}
                    step={256}
                    value={transformerSpec.hiddenSize}
                    onChange={(e) => updateSpec('hiddenSize', Number(e.target.value))}
                    className="w-full precision-slider"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="qheads-select" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Query Heads
                    </label>
                    <select
                      id="qheads-select"
                      value={transformerSpec.qHeads}
                      onChange={(e) => updateSpec('qHeads', Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                    >
                      {[8, 12, 16, 24, 32, 48].map((h) => (
                        <option key={h} value={h}>
                          {h} Q heads
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="kvheads-select" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      KV Heads (GQA)
                    </label>
                    <select
                      id="kvheads-select"
                      value={transformerSpec.kvHeads}
                      onChange={(e) => updateSpec('kvHeads', Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                    >
                      {[1, 2, 4, 8, 16, 32]
                        .filter((kv) => kv <= transformerSpec.qHeads)
                        .map((kv) => (
                          <option key={kv} value={kv}>
                            {kv} KV ({Math.round(transformerSpec.qHeads / kv)}:1)
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="vocab-select" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Vocab Size
                    </label>
                    <select
                      id="vocab-select"
                      value={transformerSpec.vocabSize}
                      onChange={(e) => updateSpec('vocabSize', Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                    >
                      <option value={32768}>32,768 (English)</option>
                      <option value={65536}>65,536 (Balanced)</option>
                      <option value={128256}>128,256 (Multilingual)</option>
                      <option value={151936}>151,936 (Qwen-style)</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="rope-select" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      RoPE Theta Base
                    </label>
                    <select
                      id="rope-select"
                      value={transformerSpec.ropeTheta}
                      onChange={(e) => updateSpec('ropeTheta', Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                    >
                      <option value={10000}>10,000 (4k–8k)</option>
                      <option value={100000}>100,000 (32k)</option>
                      <option value={500000}>500,000 (64k+)</option>
                      <option value={1000000}>1,000,000 (128k+)</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <label htmlFor="train-tokens-slider" className="font-medium text-slate-700 dark:text-slate-300">
                      Pretraining Token Budget
                    </label>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {transformerSpec.trainingTokensB}B tokens
                    </span>
                  </div>
                  <input
                    id="train-tokens-slider"
                    type="range"
                    min={5}
                    max={500}
                    step={5}
                    value={transformerSpec.trainingTokensB}
                    onChange={(e) => updateSpec('trainingTokensB', Number(e.target.value))}
                    className="w-full precision-slider"
                  />
                </div>

                <div>
                  <label htmlFor="cluster-select" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Training Hardware Cluster
                  </label>
                  <select
                    id="cluster-select"
                    value={transformerSpec.gpuCluster}
                    onChange={(e) =>
                      updateSpec('gpuCluster', e.target.value as CustomTransformerSpec['gpuCluster'])
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  >
                    {(Object.keys(CLUSTER_SPECS) as CustomTransformerSpec['gpuCluster'][]).map(
                      (cid) => (
                        <option key={cid} value={cid}>
                          {CLUSTER_SPECS[cid].label}
                        </option>
                      )
                    )}
                  </select>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <label className="flex items-center justify-between text-xs cursor-pointer">
                    <span className="text-slate-700 dark:text-slate-300 font-medium">
                      Use SwiGLU FFN (3 projections)
                    </span>
                    <input
                      type="checkbox"
                      checked={transformerSpec.useSwiGlu}
                      onChange={(e) => updateSpec('useSwiGlu', e.target.checked)}
                      className="w-4 h-4 accent-blue-600 rounded"
                    />
                  </label>
                  <label className="flex items-center justify-between text-xs cursor-pointer">
                    <span className="text-slate-700 dark:text-slate-300 font-medium">
                      Tie Embedding & LM Head Weights
                    </span>
                    <input
                      type="checkbox"
                      checked={transformerSpec.tieEmbeddings}
                      onChange={(e) => updateSpec('tieEmbeddings', e.target.checked)}
                      className="w-4 h-4 accent-blue-600 rounded"
                    />
                  </label>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* SUB-LAB 2: Byte-Level BPE & Fertility Trap Inspector */}
      {subTab === 'tokenizer' && (
        <section aria-labelledby="bpe-lab-heading" className="space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2
                id="bpe-lab-heading"
                className="text-xl font-semibold text-slate-900 dark:text-slate-100"
              >
                02. Byte-Level BPE & Multilingual Fertility Analyzer
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Compare an English-centric 32k BPE vocabulary against a balanced 128k multilingual vocabulary.
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Tokenizer vocabulary mode"
              className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start"
            >
              <button
                type="button"
                role="tab"
                aria-selected={compareMode === 'english-centric-32k'}
                onClick={() => setCompareMode('english-centric-32k')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  compareMode === 'english-centric-32k'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                English-Biased 32k BPE
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={compareMode === 'balanced-multilingual-128k'}
                onClick={() => setCompareMode('balanced-multilingual-128k')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  compareMode === 'balanced-multilingual-128k'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                Balanced 128k Multilingual
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">Test corpus:</span>
            {TOKENIZER_SAMPLES.map((sample) => (
              <button
                key={sample.id}
                type="button"
                onClick={() => handleSelectSample(sample.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedSampleId === sample.id && inputText === sample.text
                    ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                {sample.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="bpe-input" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Raw UTF-8 Input Text
                  </label>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {activeReport.charCount} chars · {activeReport.byteCount} UTF-8 bytes
                  </span>
                </div>
                <textarea
                  id="bpe-input"
                  rows={3}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder="Paste English, Bengali, Arabic, JSON, or source code to evaluate token fertility..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 font-mono focus:bg-white dark:focus:bg-slate-950 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Segmented Token Stream ({activeReport.tokenCount} tokens)
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Red highlight = UTF-8 byte fallback split
                  </span>
                </div>
                <div className="min-h-[112px] p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap gap-1.5 content-start">
                  {activeReport.tokens.length === 0 ? (
                    <span className="text-sm text-slate-400">
                      Type or select a sample above to inspect token boundaries.
                    </span>
                  ) : (
                    activeReport.tokens.map((tok, idx) => (
                      <span
                        key={`${tok.id}-${idx}`}
                        onMouseEnter={() => setHoveredTokenIdx(idx)}
                        onMouseLeave={() => setHoveredTokenIdx(null)}
                        title={`Token ID: ${tok.id} · ${tok.bytes} byte(s)`}
                        className={`inline-flex items-baseline font-mono text-xs px-1.5 py-0.5 rounded border transition-colors cursor-default ${
                          tok.isByteFallback
                            ? 'bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-800 text-red-800 dark:text-red-300'
                            : idx % 2 === 0
                            ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                            : 'bg-blue-50/60 dark:bg-blue-950/40 border-blue-200/70 dark:border-blue-800/70 text-slate-900 dark:text-blue-100'
                        }`}
                      >
                        {tok.text === ' ' ? '·' : tok.text.replace(/\n/g, '↵')}
                      </span>
                    ))
                  )}
                </div>

                <div className="h-5 flex items-center text-xs font-mono text-slate-500 dark:text-slate-400">
                  {hoveredTokenIdx !== null && activeReport.tokens[hoveredTokenIdx] ? (
                    <span>
                      Selected Token #{hoveredTokenIdx}: ID{' '}
                      <strong className="text-slate-900 dark:text-slate-100">
                        {activeReport.tokens[hoveredTokenIdx].id}
                      </strong>{' '}
                      · {activeReport.tokens[hoveredTokenIdx].bytes} UTF-8 byte(s)
                      {activeReport.tokens[hoveredTokenIdx].isByteFallback
                        ? ' · Byte-level fallback'
                        : ' · Vocabulary merge'}
                    </span>
                  ) : (
                    <span>Hover any token piece above to inspect its vocabulary ID and UTF-8 byte width.</span>
                  )}
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Fertility Diagnostic</div>
                  <div
                    className={`flex items-center gap-1.5 text-base font-semibold mt-1 ${
                      statusColors[activeReport.status]
                    }`}
                  >
                    {activeReport.status === 'Optimal' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{activeReport.status}</span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Chars / Token</div>
                  <div className="text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {activeReport.charsPerToken.toFixed(2)}
                  </div>
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Total Tokens</dt>
                  <dd className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {activeReport.tokenCount}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Tokens / Word</dt>
                  <dd className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {activeReport.tokensPerWord.toFixed(2)}x
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Byte Fallbacks</dt>
                  <dd className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {activeReport.byteFallbackCount}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">4,096-Tok Window</dt>
                  <dd className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    ~{activeReport.effective4kChars.toLocaleString()} chars
                  </dd>
                </div>
              </dl>

              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                <div className="flex items-center justify-between text-slate-700 dark:text-slate-200 font-medium">
                  <span>Comparison vs Alternate Vocab</span>
                  <span className="font-mono tabular-nums">
                    {oppositeReport.tokenCount} tok ({oppositeReport.charsPerToken.toFixed(2)} ch/tok)
                  </span>
                </div>
                <p>
                  English baseline averages{' '}
                  <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                    {baselineEnglishReport.charsPerToken.toFixed(2)} chars/tok
                  </span>
                  . When a target language drops to ~1.4 chars/tok, every request burns nearly 3x the
                  KV cache and silently skews pretraining compute away from that script.
                </p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* SUB-LAB 3: Gradient-Flow Arbiter & Warmup-Stable-Decay */}
      {subTab === 'training' && (
        <section aria-labelledby="training-arbiter-heading" className="space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2
                id="training-arbiter-heading"
                className="text-xl font-semibold text-slate-900 dark:text-slate-100"
              >
                03. Why the Loss Curve Lies & Warmup-Stable-Decay (WSD)
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Inject a silent zero-gradient custom kernel bug and watch the loss curve continue dropping smoothly while the Step-0 Gradient-Flow Arbiter catches the failure immediately.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setInjectDeadKernel((prev) => !prev)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  injectDeadKernel
                    ? 'bg-red-600 text-white border-red-600 hover:bg-red-700'
                    : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <ShieldAlert className="w-4 h-4" />
                <span>
                  {injectDeadKernel
                    ? `Dead Kernel Injected (Layer ${Math.floor(transformerSpec.layers / 2)})`
                    : 'Inject Dead Fused Kernel'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setWarmupPct(8);
                  setDecayPct(15);
                  setInjectDeadKernel(true);
                }}
                aria-label="Reset training simulation"
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-blue-600 inline-block" />
                    <span>WSD Learning Rate</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-slate-900 dark:bg-slate-100 inline-block" />
                    <span>Observed Loss ({injectDeadKernel ? 'Broken Kernel' : 'Healthy'})</span>
                  </span>
                  {injectDeadKernel && (
                    <span className="inline-flex items-center gap-1.5 text-slate-400">
                      <span className="w-3 h-0.5 border-t border-dashed border-slate-400 inline-block" />
                      <span>Healthy Baseline</span>
                    </span>
                  )}
                </div>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Stable Plateau: {warmupPct}%–{chartData.stableEnd}%
                </span>
              </div>

              <div className="w-full overflow-x-auto">
                <svg
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  className="w-full h-auto min-w-[460px]"
                  role="img"
                  aria-label="Warmup-Stable-Decay learning rate and training loss curves"
                >
                  <rect
                    x={toX(chartData.stableEnd)}
                    y={padT}
                    width={plotW - (toX(chartData.stableEnd) - padL)}
                    height={plotH}
                    className="fill-blue-50 dark:fill-blue-950/40"
                  />
                  {[2.0, 3.0, 4.0, 5.0].map((lossTick) => (
                    <g key={lossTick}>
                      <line
                        x1={padL}
                        x2={svgW - padR}
                        y1={toLossY(lossTick)}
                        y2={toLossY(lossTick)}
                        className="stroke-slate-200 dark:stroke-slate-800"
                        strokeWidth={1}
                      />
                      <text
                        x={padL - 8}
                        y={toLossY(lossTick) + 4}
                        textAnchor="end"
                        className="fill-slate-400 text-[10px] font-mono"
                      >
                        {lossTick.toFixed(1)}
                      </text>
                    </g>
                  ))}

                  <text
                    x={toX(warmupPct / 2)}
                    y={padT + 12}
                    textAnchor="middle"
                    className="fill-slate-500 dark:fill-slate-400 text-[10px] font-sans"
                  >
                    Warmup
                  </text>
                  <text
                    x={toX((warmupPct + chartData.stableEnd) / 2)}
                    y={padT + 12}
                    textAnchor="middle"
                    className="fill-slate-500 dark:fill-slate-400 text-[10px] font-sans"
                  >
                    Stable Plateau (Broad Corpus)
                  </text>
                  <text
                    x={toX((chartData.stableEnd + 100) / 2)}
                    y={padT + 12}
                    textAnchor="middle"
                    className="fill-blue-700 dark:fill-blue-400 text-[10px] font-medium font-sans"
                  >
                    Decay + Clean Code/Tools
                  </text>

                  <polyline fill="none" stroke="#2563eb" strokeWidth={2} points={lrPolyline} />

                  {injectDeadKernel && (
                    <polyline
                      fill="none"
                      stroke="#94a3b8"
                      strokeWidth={1.75}
                      strokeDasharray="4 4"
                      points={healthyPolyline}
                    />
                  )}

                  <polyline
                    fill="none"
                    className="stroke-slate-900 dark:stroke-slate-100"
                    strokeWidth={2.5}
                    points={injectDeadKernel ? brokenPolyline : healthyPolyline}
                  />

                  {[0, 25, 50, 75, 100].map((t) => (
                    <text
                      key={t}
                      x={toX(t)}
                      y={svgH - 8}
                      textAnchor="middle"
                      className="fill-slate-400 text-[10px] font-mono"
                    >
                      {t}%
                    </text>
                  ))}
                </svg>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="warmup-slider" className="font-medium text-slate-700 dark:text-slate-300">
                      Warmup Window
                    </label>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {warmupPct}% of tokens
                    </span>
                  </div>
                  <input
                    id="warmup-slider"
                    type="range"
                    min={2}
                    max={20}
                    value={warmupPct}
                    onChange={(e) => setWarmupPct(Number(e.target.value))}
                    className="w-full precision-slider"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="decay-slider" className="font-medium text-slate-700 dark:text-slate-300">
                      Annealing Decay Stage
                    </label>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {decayPct}% of tokens
                    </span>
                  </div>
                  <input
                    id="decay-slider"
                    type="range"
                    min={5}
                    max={35}
                    value={decayPct}
                    onChange={(e) => setDecayPct(Number(e.target.value))}
                    className="w-full precision-slider"
                  />
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Step-0 Pre-Flight Check</div>
                  <div className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    Gradient-Flow Arbiter
                  </div>
                </div>
                <div
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                    deadLayerCount > 0
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {deadLayerCount > 0 ? (
                    <>
                      <AlertTriangle className="w-4 h-4" />
                      <span>FAIL ({deadLayerCount} Dead)</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>PASS (All Finite)</span>
                    </>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-2 font-medium">Parameter</th>
                      <th className="py-2 px-2 font-medium text-right">L2 Grad Norm</th>
                      <th className="py-2 pl-2 font-medium text-right">Check</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {gradRows.map((row) => {
                      const isDead = row.status !== 'Finite & Nonzero';
                      return (
                        <tr key={row.layer} className={isDead ? 'bg-red-50/60 dark:bg-red-950/30' : ''}>
                          <td className="py-2.5 pr-2">
                            <div className="font-mono text-slate-900 dark:text-slate-100">{row.layer}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">{row.module}</div>
                          </td>
                          <td
                            className={`py-2.5 px-2 font-mono tabular-nums text-right ${
                              isDead
                                ? 'text-red-700 dark:text-red-400 font-semibold'
                                : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {row.gradNorm.toFixed(4)}
                          </td>
                          <td
                            className={`py-2.5 pl-2 text-right font-medium ${
                              isDead
                                ? 'text-red-700 dark:text-red-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {isDead ? 'ZERO' : 'OK'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex items-start gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                <p>
                  {injectDeadKernel
                    ? 'Notice the training loss curve on the left still drops smoothly from 5.5 to ~1.7 because residual skip connections route around the broken layer. Only a per-parameter Gradient-Flow Arbiter catches this before burning GPU hours.'
                    : 'All trainable parameters received finite, nonzero gradients on the synthetic step-0 forward/backward pass. Safe to launch multi-GPU pretraining.'}
                </p>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
