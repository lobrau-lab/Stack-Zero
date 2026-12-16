import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, RotateCcw, ShieldAlert } from 'lucide-react';
import {
  FertilityReport,
  TOKENIZER_SAMPLES,
  simulateTokenization,
} from '../engines/tokenizerEngine';

interface LayerGradRow {
  layer: string;
  module: string;
  paramCountM: number;
  gradNorm: number;
  status: 'Finite & Nonzero' | 'Zero Gradient (Dead Kernel)';
}

export const LlmCoreLab: React.FC = () => {
  // Tokenizer state
  const [selectedSampleId, setSelectedSampleId] = useState<string>('bn-news');
  const [inputText, setInputText] = useState<string>(TOKENIZER_SAMPLES[1].text);
  const [compareMode, setCompareMode] = useState<'english-centric-32k' | 'balanced-multilingual-128k'>(
    'english-centric-32k'
  );
  const [hoveredTokenIdx, setHoveredTokenIdx] = useState<number | null>(null);

  // Gradient-Flow Arbiter & WSD state
  const [injectDeadKernel, setInjectDeadKernel] = useState<boolean>(true);
  const [warmupPct, setWarmupPct] = useState<number>(8);
  const [decayPct, setDecayPct] = useState<number>(15);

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

  // Generate WSD LR curve + Deceptive Loss curve points (100 normalized steps)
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

      // Healthy WSD loss drops cleanly, with a sharp late annealing drop during decay
      const baseDrop = 3.8 * Math.exp(-s / 24) + 1.65;
      const annealBonus = s >= stableEnd ? -0.26 * ((s - stableEnd) / Math.max(100 - stableEnd, 1)) : 0;
      const healthyLoss = Number((baseDrop + annealBonus).toFixed(3));

      // Broken fused kernel STILL shows a deceptively smooth downward curve because residual skips compensate!
      const brokenLoss = Number((baseDrop + 0.14 + annealBonus * 0.45).toFixed(3));

      points.push({ step: s, lr, healthyLoss, brokenLoss });
    }
    return { points, stableEnd };
  }, [warmupPct, decayPct]);

  // Gradient-Flow Arbiter table rows
  const gradRows: LayerGradRow[] = useMemo(
    () => [
      {
        layer: 'tok_embeddings.weight',
        module: 'Token Embeddings (128k × 2048)',
        paramCountM: 262.1,
        gradNorm: 0.4182,
        status: 'Finite & Nonzero',
      },
      {
        layer: 'layers.0.attn.wqkv',
        module: 'GQA Attention Projection (RoPE)',
        paramCountM: 8.4,
        gradNorm: 0.1945,
        status: 'Finite & Nonzero',
      },
      {
        layer: 'layers.12.ffn.swiglu_fused',
        module: 'Custom Fused SwiGLU Kernel',
        paramCountM: 33.6,
        gradNorm: injectDeadKernel ? 0.0 : 0.1631,
        status: injectDeadKernel ? 'Zero Gradient (Dead Kernel)' : 'Finite & Nonzero',
      },
      {
        layer: 'layers.12.norm.rmsnorm',
        module: 'Pre-FFN RMSNorm Scale',
        paramCountM: 0.002,
        gradNorm: injectDeadKernel ? 0.0 : 0.0842,
        status: injectDeadKernel ? 'Zero Gradient (Dead Kernel)' : 'Finite & Nonzero',
      },
      {
        layer: 'layers.23.attn.wo',
        module: 'Final Attention Output Proj',
        paramCountM: 4.2,
        gradNorm: 0.2214,
        status: 'Finite & Nonzero',
      },
      {
        layer: 'lm_head.weight',
        module: 'Untied Output Projection',
        paramCountM: 262.1,
        gradNorm: 0.5893,
        status: 'Finite & Nonzero',
      },
    ],
    [injectDeadKernel]
  );

  const deadLayerCount = gradRows.filter((r) => r.status !== 'Finite & Nonzero').length;

  // SVG polyline helpers for WSD + Loss chart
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
    Optimal: 'text-emerald-700',
    Degraded: 'text-amber-700',
    'Fertility Trap': 'text-red-700',
  };

  return (
    <div className="space-y-10">
      {/* Header */}
      <section className="pb-6 border-b border-slate-200 space-y-2">
        <p className="text-xs font-medium text-blue-600">
          LLM Core · Byte-Level BPE · Warmup-Stable-Decay · Gradient-Flow Arbiter
        </p>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
          Tokenizer Fertility & Training Integrity Lab
        </h1>
        <p className="text-sm text-slate-600 max-w-3xl">
          Test how vocabulary design affects non-English and code token efficiency, then inspect why
          a healthy-looking loss curve cannot detect silent zero-gradient kernel bugs.
        </p>
      </section>

      {/* LAB 1: Byte-Level BPE & Fertility Trap Inspector */}
      <section aria-labelledby="bpe-lab-heading" className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 id="bpe-lab-heading" className="text-xl font-semibold text-slate-900">
              01. Byte-Level BPE & Multilingual Fertility Analyzer
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Compare an English-centric 32k BPE vocabulary against a balanced 128k multilingual vocabulary.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Tokenizer vocabulary mode"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start"
          >
            <button
              type="button"
              role="tab"
              aria-selected={compareMode === 'english-centric-32k'}
              onClick={() => setCompareMode('english-centric-32k')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                compareMode === 'english-centric-32k'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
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
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Balanced 128k Multilingual
            </button>
          </div>
        </div>

        {/* Sample presets */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 mr-1">Test corpus:</span>
          {TOKENIZER_SAMPLES.map((sample) => (
            <button
              key={sample.id}
              type="button"
              onClick={() => handleSelectSample(sample.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedSampleId === sample.id && inputText === sample.text
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
              }`}
            >
              {sample.label}
            </button>
          ))}
        </div>

        {/* Two-zone sandbox: Input & Token Stream (Left 7 cols) + Fertility Metrics (Right 5 cols) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="bpe-input" className="text-xs font-medium text-slate-700">
                  Raw UTF-8 Input Text
                </label>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {activeReport.charCount} chars · {activeReport.byteCount} UTF-8 bytes
                </span>
              </div>
              <textarea
                id="bpe-input"
                rows={3}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Paste English, Bengali, Arabic, JSON, or source code to evaluate token fertility..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 font-mono focus:bg-white focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-700">
                  Segmented Token Stream ({activeReport.tokenCount} tokens)
                </span>
                <span className="text-xs text-slate-500">
                  Red highlight = UTF-8 byte fallback split
                </span>
              </div>
              <div className="min-h-[112px] p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap gap-1.5 content-start">
                {activeReport.tokens.length === 0 ? (
                  <span className="text-sm text-slate-400">Type or select a sample above to inspect token boundaries.</span>
                ) : (
                  activeReport.tokens.map((tok, idx) => (
                    <span
                      key={`${tok.id}-${idx}`}
                      onMouseEnter={() => setHoveredTokenIdx(idx)}
                      onMouseLeave={() => setHoveredTokenIdx(null)}
                      title={`Token ID: ${tok.id} · ${tok.bytes} byte(s)`}
                      className={`inline-flex items-baseline font-mono text-xs px-1.5 py-0.5 rounded border transition-colors cursor-default ${
                        tok.isByteFallback
                          ? 'bg-red-50 border-red-200 text-red-800'
                          : idx % 2 === 0
                          ? 'bg-white border-slate-200 text-slate-800'
                          : 'bg-blue-50/60 border-blue-200/70 text-slate-900'
                      }`}
                    >
                      {tok.text === ' ' ? '·' : tok.text.replace(/\n/g, '↵')}
                    </span>
                  ))
                )}
              </div>

              <div className="h-5 flex items-center text-xs font-mono text-slate-500">
                {hoveredTokenIdx !== null && activeReport.tokens[hoveredTokenIdx] ? (
                  <span>
                    Selected Token #{hoveredTokenIdx}: ID{' '}
                    <strong className="text-slate-900">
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

          {/* Right Deck: Fertility Readout */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <div className="text-xs text-slate-500">Fertility Diagnostic</div>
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
                <div className="text-xs text-slate-500">Chars / Token</div>
                <div className="text-2xl font-mono font-semibold tabular-nums text-slate-900">
                  {activeReport.charsPerToken.toFixed(2)}
                </div>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Total Tokens</dt>
                <dd className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {activeReport.tokenCount}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Tokens / Word</dt>
                <dd className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {activeReport.tokensPerWord.toFixed(2)}x
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Byte Fallbacks</dt>
                <dd className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {activeReport.byteFallbackCount}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">4,096-Tok Window</dt>
                <dd className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  ~{activeReport.effective4kChars.toLocaleString()} chars
                </dd>
              </div>
            </dl>

            <div className="pt-4 border-t border-slate-100 space-y-2 text-xs text-slate-600 leading-relaxed">
              <div className="flex items-center justify-between text-slate-700 font-medium">
                <span>Comparison vs Alternate Vocab</span>
                <span className="font-mono tabular-nums">
                  {oppositeReport.tokenCount} tok ({oppositeReport.charsPerToken.toFixed(2)} ch/tok)
                </span>
              </div>
              <p>
                English baseline averages{' '}
                <span className="font-mono font-medium text-slate-900">
                  {baselineEnglishReport.charsPerToken.toFixed(2)} chars/tok
                </span>
                . When a target language drops to ~1.4 chars/tok, every request burns nearly 3x the
                KV cache and silently skews pretraining compute away from that script.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* LAB 2: Gradient-Flow Arbiter & Warmup-Stable-Decay */}
      <section aria-labelledby="training-arbiter-heading" className="space-y-5 pt-4 border-t border-slate-200">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 id="training-arbiter-heading" className="text-xl font-semibold text-slate-900">
              02. Why the Loss Curve Lies & Warmup-Stable-Decay (WSD)
            </h2>
            <p className="text-sm text-slate-600 mt-1">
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
                  : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <ShieldAlert className="w-4 h-4" />
              <span>{injectDeadKernel ? 'Dead Kernel Injected (Layer 12)' : 'Inject Dead Fused Kernel'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setWarmupPct(8);
                setDecayPct(15);
                setInjectDeadKernel(true);
              }}
              aria-label="Reset training simulation"
              className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Interactive WSD + Loss SVG Stage */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-blue-600 inline-block" />
                  <span>WSD Learning Rate</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-slate-900 inline-block" />
                  <span>Observed Loss ({injectDeadKernel ? 'Broken Kernel' : 'Healthy'})</span>
                </span>
                {injectDeadKernel && (
                  <span className="inline-flex items-center gap-1.5 text-slate-400">
                    <span className="w-3 h-0.5 border-t border-dashed border-slate-400 inline-block" />
                    <span>Healthy Baseline</span>
                  </span>
                )}
              </div>
              <span className="font-mono tabular-nums text-slate-500">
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
                {/* Annealing decay highlight band */}
                <rect
                  x={toX(chartData.stableEnd)}
                  y={padT}
                  width={plotW - (toX(chartData.stableEnd) - padL)}
                  height={plotH}
                  fill="#eff6ff"
                />
                {/* Horizontal grid lines */}
                {[2.0, 3.0, 4.0, 5.0].map((lossTick) => (
                  <g key={lossTick}>
                    <line
                      x1={padL}
                      x2={svgW - padR}
                      y1={toLossY(lossTick)}
                      y2={toLossY(lossTick)}
                      stroke="#e2e8f0"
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

                {/* Phase labels */}
                <text
                  x={toX(warmupPct / 2)}
                  y={padT + 12}
                  textAnchor="middle"
                  className="fill-slate-500 text-[10px] font-sans"
                >
                  Warmup
                </text>
                <text
                  x={toX((warmupPct + chartData.stableEnd) / 2)}
                  y={padT + 12}
                  textAnchor="middle"
                  className="fill-slate-500 text-[10px] font-sans"
                >
                  Stable Plateau (Broad Corpus)
                </text>
                <text
                  x={toX((chartData.stableEnd + 100) / 2)}
                  y={padT + 12}
                  textAnchor="middle"
                  className="fill-blue-700 text-[10px] font-medium font-sans"
                >
                  Decay + Clean Code/Tools
                </text>

                {/* WSD Learning Rate curve */}
                <polyline
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth={2}
                  points={lrPolyline}
                />

                {/* Baseline healthy loss dashed when broken kernel is injected */}
                {injectDeadKernel && (
                  <polyline
                    fill="none"
                    stroke="#94a3b8"
                    strokeWidth={1.75}
                    strokeDasharray="4 4"
                    points={healthyPolyline}
                  />
                )}

                {/* Observed training loss */}
                <polyline
                  fill="none"
                  stroke="#0f172a"
                  strokeWidth={2.5}
                  points={injectDeadKernel ? brokenPolyline : healthyPolyline}
                />

                {/* X-axis ticks */}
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

            {/* Sliders for WSD Schedule */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-3 border-t border-slate-100">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="warmup-slider" className="font-medium text-slate-700">
                    Warmup Window
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">{warmupPct}% of tokens</span>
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
                  <label htmlFor="decay-slider" className="font-medium text-slate-700">
                    Annealing Decay Stage
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">{decayPct}% of tokens</span>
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

          {/* Right: Gradient-Flow Arbiter Verification Table */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <div className="text-xs text-slate-500">Step-0 Pre-Flight Check</div>
                <div className="text-base font-semibold text-slate-900 mt-0.5">
                  Gradient-Flow Arbiter
                </div>
              </div>
              <div
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  deadLayerCount > 0 ? 'text-red-700' : 'text-emerald-700'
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
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-2 font-medium">Parameter</th>
                    <th className="py-2 px-2 font-medium text-right">L2 Grad Norm</th>
                    <th className="py-2 pl-2 font-medium text-right">Check</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {gradRows.map((row) => {
                    const isDead = row.status !== 'Finite & Nonzero';
                    return (
                      <tr key={row.layer} className={isDead ? 'bg-red-50/60' : ''}>
                        <td className="py-2.5 pr-2">
                          <div className="font-mono text-slate-900">{row.layer}</div>
                          <div className="text-[11px] text-slate-500">{row.module}</div>
                        </td>
                        <td
                          className={`py-2.5 px-2 font-mono tabular-nums text-right ${
                            isDead ? 'text-red-700 font-semibold' : 'text-slate-700'
                          }`}
                        >
                          {row.gradNorm.toFixed(4)}
                        </td>
                        <td
                          className={`py-2.5 pl-2 text-right font-medium ${
                            isDead ? 'text-red-700' : 'text-emerald-700'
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

            <div className="flex items-start gap-2.5 pt-3 border-t border-slate-100 text-xs text-slate-600 leading-relaxed">
              <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <p>
                {injectDeadKernel
                  ? 'Notice the training loss curve on the left still drops smoothly from 5.5 to ~1.7 because residual skip connections route around Layer 12. Only a per-parameter Gradient-Flow Arbiter catches this before burning GPU hours.'
                  : 'All trainable parameters received finite, nonzero gradients on the synthetic step-0 forward/backward pass. Safe to launch multi-GPU pretraining.'}
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
