import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
} from 'lucide-react';
import {
  ChatTemplateFamily,
  GRAMMAR_SCENARIOS,
  auditChatTemplate,
} from '../engines/grammarEngine';

export const GrammarTemplateLab: React.FC = () => {
  // Part A: FSM Grammar Constrained Decoding State
  const [scenarioId, setScenarioId] = useState<string>(GRAMMAR_SCENARIOS[0].id);
  const [grammarMaskEnabled, setGrammarMaskEnabled] = useState<boolean>(true);
  const [currentStep, setCurrentStep] = useState<number>(0);
  const [autoPlaying, setAutoPlaying] = useState<boolean>(false);

  // Part B: Chat Template & Stop-Token Auditor State
  const [templateFamily, setTemplateFamily] = useState<ChatTemplateFamily>('llama3');
  const [systemPrompt, setSystemPrompt] = useState<string>(
    'You are a sandboxed coding CLI agent. Respond with valid MCP tool calls.'
  );
  const [userPrompt, setUserPrompt] = useState<string>(
    'Inspect src/kv_cache.rs and add a 15% VRAM safety headroom check.'
  );
  const [simulateBrokenSpecialSplit, setSimulateBrokenSpecialSplit] = useState<boolean>(false);
  const [simulateMissingEotStop, setSimulateMissingEotStop] = useState<boolean>(true);

  const scenario = GRAMMAR_SCENARIOS.find((s) => s.id === scenarioId) ?? GRAMMAR_SCENARIOS[0];
  const isFinished = currentStep >= scenario.steps.length;
  const activeStepData = scenario.steps[Math.min(currentStep, scenario.steps.length - 1)];

  const resetFsm = (nextScenarioId = scenarioId, nextMask = grammarMaskEnabled) => {
    setAutoPlaying(false);
    setScenarioId(nextScenarioId);
    setGrammarMaskEnabled(nextMask);
    setCurrentStep(0);
  };

  useEffect(() => {
    if (!autoPlaying) return;
    if (isFinished) {
      setAutoPlaying(false);
      return;
    }
    const timer = window.setInterval(() => {
      setCurrentStep((s) => {
        if (s + 1 >= scenario.steps.length) {
          setAutoPlaying(false);
          return scenario.steps.length;
        }
        return s + 1;
      });
    }, 950);
    return () => window.clearInterval(timer);
  }, [autoPlaying, isFinished, scenario.steps.length]);

  const emittedOutput = useMemo(() => {
    return scenario.steps
      .slice(0, currentStep)
      .map((st) => (grammarMaskEnabled ? st.chosenValidToken : st.hallucinatedRawWinner))
      .join('');
  }, [scenario.steps, currentStep, grammarMaskEnabled]);

  const jsonValidation = useMemo(() => {
    if (currentStep === 0) {
      return { state: 'idle' as const, message: 'Step through decoding to build the tool payload.' };
    }
    if (!isFinished) {
      return {
        state: 'partial' as const,
        message: `Decoding step ${currentStep}/${scenario.steps.length} (${
          grammarMaskEnabled ? 'FSM logit mask active' : 'Unconstrained raw argmax'
        })`,
      };
    }
    try {
      JSON.parse(emittedOutput);
      return grammarMaskEnabled
        ? { state: 'valid' as const, message: '100% Schema-Valid JSON Tool Call (Zero Retries)' }
        : {
            state: 'schema-err' as const,
            message: 'Parsed as JSON, but violates MCP JSON Schema keys/types!',
          };
    } catch (err) {
      return {
        state: 'parse-err' as const,
        message: `JSON.parse Failed: ${(err as Error).message}`,
      };
    }
  }, [currentStep, isFinished, emittedOutput, grammarMaskEnabled, scenario.steps.length]);

  const templateAudit = useMemo(
    () =>
      auditChatTemplate(
        templateFamily,
        systemPrompt,
        userPrompt,
        simulateBrokenSpecialSplit,
        simulateMissingEotStop
      ),
    [templateFamily, systemPrompt, userPrompt, simulateBrokenSpecialSplit, simulateMissingEotStop]
  );

  return (
    <div className="space-y-10">
      {/* Header */}
      <section className="pb-6 border-b border-slate-200 dark:border-slate-800 space-y-2">
        <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
          Decoding & Serialization · FSM Grammar Masking · Atomic Special Tokens
        </p>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Constrained Grammar & Chat Template Debugger
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
          Eliminate the two most common serving failures in custom LLM stacks: malformed tool-call
          JSON from unconstrained sampling, and infinite generation loops caused by chat-template stop-token mismatches.
        </p>
      </section>

      {/* PART A: FSM Grammar Constrained Decoding Simulator */}
      <section aria-labelledby="fsm-heading" className="space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 id="fsm-heading" className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              01. Finite-State Machine (FSM) Logit Masking Simulator
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Toggle the FSM grammar mask off vs on to observe how masking invalid token logits to{' '}
              <span className="font-mono text-xs">-Infinity</span> prevents hallucinated keys, markdown fences, and trailing commas.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (isFinished) setCurrentStep(0);
                setAutoPlaying((p) => !p);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {autoPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{autoPlaying ? 'Pause' : isFinished ? 'Replay' : 'Auto-Decode'}</span>
            </button>
            <button
              type="button"
              disabled={isFinished}
              onClick={() => setCurrentStep((s) => Math.min(scenario.steps.length, s + 1))}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5" />
              <span>Step Token</span>
            </button>
            <button
              type="button"
              onClick={() => resetFsm(scenarioId, grammarMaskEnabled)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {/* Scenario + Mask Controls */}
        <div className="flex flex-wrap items-center gap-4">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {GRAMMAR_SCENARIOS.map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => resetFsm(sc.id, grammarMaskEnabled)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  scenarioId === sc.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {sc.toolName}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => resetFsm(scenarioId, true)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                grammarMaskEnabled
                  ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              FSM Grammar Mask: ON
            </button>
            <button
              type="button"
              onClick={() => resetFsm(scenarioId, false)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                !grammarMaskEnabled
                  ? 'bg-white dark:bg-slate-900 text-red-700 dark:text-red-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Unconstrained Sampling: OFF
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 7 cols: Live Logit Distribution & Mask Table */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Active Automaton State · Step {Math.min(currentStep + 1, scenario.steps.length)} of{' '}
                  {scenario.steps.length}
                </div>
                <div className="text-sm font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {isFinished ? 'S_ACCEPT (EOS / Complete)' : activeStepData.fsmState}
                </div>
              </div>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                Mask Latency: ~0.18 ms/step
              </span>
            </div>

            {!isFinished && (
              <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 py-2.5">
                Constraint Rule: {activeStepData.expectedRule}
              </p>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-2 font-medium">Candidate Token</th>
                    <th className="py-2 px-2 font-medium text-right">Raw Logit</th>
                    <th className="py-2 px-2 font-medium text-right">Post-Mask</th>
                    <th className="py-2 pl-2 font-medium">Sampler Verdict</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {activeStepData.candidates.map((cand) => {
                    const effectiveLogit =
                      grammarMaskEnabled && !cand.fsmAllowed ? '-Inf' : cand.rawLogit.toFixed(2);
                    const isWinner = grammarMaskEnabled
                      ? cand.token === activeStepData.chosenValidToken
                      : cand.token === activeStepData.hallucinatedRawWinner;

                    return (
                      <tr
                        key={cand.token}
                        className={
                          isWinner
                            ? grammarMaskEnabled
                              ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                              : 'bg-red-50/70 dark:bg-red-950/30'
                            : ''
                        }
                      >
                        <td className="py-2.5 pr-2 font-mono text-slate-900 dark:text-slate-100">
                          {cand.token}
                        </td>
                        <td className="py-2.5 px-2 font-mono tabular-nums text-right text-slate-600 dark:text-slate-400">
                          {cand.rawLogit.toFixed(2)}
                        </td>
                        <td
                          className={`py-2.5 px-2 font-mono tabular-nums text-right font-semibold ${
                            effectiveLogit === '-Inf'
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {effectiveLogit}
                        </td>
                        <td className="py-2.5 pl-2 text-slate-600 dark:text-slate-400">
                          {isWinner ? (
                            <span
                              className={`font-semibold ${
                                grammarMaskEnabled
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-red-700 dark:text-red-400'
                              }`}
                            >
                              {grammarMaskEnabled ? 'SAMPLED · ' : 'CORRUPT WINNER · '}
                            </span>
                          ) : null}
                          {cand.reason}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Emitted Token Buffer & Parser Status */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Emitted Tool Argument Stream
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 font-medium ${
                    jsonValidation.state === 'valid'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : jsonValidation.state === 'parse-err' || jsonValidation.state === 'schema-err'
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {jsonValidation.state === 'valid' && <CheckCircle2 className="w-3.5 h-3.5" />}
                  {(jsonValidation.state === 'parse-err' || jsonValidation.state === 'schema-err') && (
                    <AlertOctagon className="w-3.5 h-3.5" />
                  )}
                  <span>{jsonValidation.message}</span>
                </span>
              </div>
              <pre className="p-3.5 rounded-lg bg-slate-900 dark:bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto min-h-[52px]">
                {emittedOutput || '(Click "Step Token" or "Auto-Decode" to run sampler)'}
              </pre>
            </div>
          </div>

          {/* Right 5 cols: Target MCP JSON Schema */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Compiled Tool JSON Schema
              </span>
              <span className="font-mono text-blue-600 dark:text-blue-400">{scenario.toolName}</span>
            </div>
            <pre className="p-3.5 rounded-lg bg-slate-900 dark:bg-slate-950 text-slate-100 text-[11px] font-mono overflow-x-auto leading-relaxed">
              {scenario.schemaJson}
            </pre>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Because your inference server precomputes token bitmasks per FSM state offline when
              the MCP tool schema is registered, constrained decoding adds less than 0.3ms per decode
              step while eliminating tool-call JSON syntax failures completely.
            </p>
          </div>
        </div>
      </section>

      {/* PART B: Chat Template & Stop-Token Atomic Auditor */}
      <section
        aria-labelledby="template-audit-heading"
        className="space-y-5 pt-6 border-t border-slate-200 dark:border-slate-800"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2
              id="template-audit-heading"
              className="text-xl font-semibold text-slate-900 dark:text-slate-100"
            >
              02. Chat Template & Stop-Token Atomic Auditor
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Verify that special control tags map to single atomic IDs and that every turn-end ID is registered in your server’s stop list.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start">
            {(
              [
                ['llama3', 'Llama-3 Format'],
                ['chatml', 'ChatML (Qwen/Mistral)'],
                ['stackzero', 'Custom StackZero'],
              ] as [ChatTemplateFamily, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTemplateFamily(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  templateFamily === key
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Controls & Inputs */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="sys-prompt-audit" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                System Turn
              </label>
              <input
                id="sys-prompt-audit"
                type="text"
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="user-prompt-audit" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                User Turn
              </label>
              <input
                id="user-prompt-audit"
                type="text"
                value={userPrompt}
                onChange={(e) => setUserPrompt(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Inject Common Loader Misconfigurations
              </div>
              <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={simulateMissingEotStop}
                  onChange={(e) => setSimulateMissingEotStop(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-blue-600 rounded"
                />
                <span className="text-slate-600 dark:text-slate-300">
                  Omit turn-end token (EOT / im_end) from server <span className="font-mono">stop_token_ids</span>
                </span>
              </label>
              <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={simulateBrokenSpecialSplit}
                  onChange={(e) => setSimulateBrokenSpecialSplit(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-blue-600 rounded"
                />
                <span className="text-slate-600 dark:text-slate-300">
                  Tokenize special tags with <span className="font-mono">split_special_tokens=True</span> (breaks atomic IDs)
                </span>
              </label>
            </div>
          </div>

          {/* Tokenized Prompt & Audit Result */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div
                className={`inline-flex items-center gap-1.5 text-sm font-semibold ${
                  templateAudit.hasAtomicBreakage || templateAudit.hasMissingStopId
                    ? 'text-red-700 dark:text-red-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {templateAudit.hasAtomicBreakage || templateAudit.hasMissingStopId ? (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {templateAudit.hasAtomicBreakage || templateAudit.hasMissingStopId
                    ? 'Template Desync Detected'
                    : 'Atomic Alignment Verified'}
                </span>
              </div>

              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                stop_token_ids: [{templateAudit.stopTokenIds.join(', ')}]
              </span>
            </div>

            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap gap-1.5">
              {templateAudit.tokens.map((tok, i) => (
                <span
                  key={`${tok.tokenId}-${i}`}
                  className={`inline-flex items-center gap-1.5 px-2 py-1 rounded border text-xs font-mono ${
                    tok.kind === 'special-broken'
                      ? 'bg-red-50 dark:bg-red-950/50 border-red-300 dark:border-red-800 text-red-800 dark:text-red-300'
                      : tok.kind === 'special-atomic'
                      ? tok.isStopToken
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                        : 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-300'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <span>{tok.text}</span>
                  <span className="text-[10px] opacity-65 tabular-nums">#{tok.tokenId}</span>
                </span>
              ))}
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {templateAudit.diagnostic}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
