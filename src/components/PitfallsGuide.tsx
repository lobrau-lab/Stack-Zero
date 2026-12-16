import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Search,
} from 'lucide-react';
import { PITFALL_ENTRIES, StackLayer } from '../data/stackData';

interface PitfallsGuideProps {
  mitigatedIds: string[];
  onToggleMitigated: (id: string) => void;
}

export const PitfallsGuide: React.FC<PitfallsGuideProps> = ({
  mitigatedIds,
  onToggleMitigated,
}) => {
  const [layerFilter, setLayerFilter] = useState<'all' | StackLayer>('all');
  const [originFilter, setOriginFilter] = useState<'all' | 'Core Stack Insight' | 'Often Overlooked'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [expandedId, setExpandedId] = useState<string>('chat-template-eos-desync');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return PITFALL_ENTRIES.filter((item) => {
      if (layerFilter !== 'all' && item.layer !== layerFilter) return false;
      if (originFilter !== 'all' && item.origin !== originFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.rootCause.toLowerCase().includes(q) ||
        item.mitigation.toLowerCase().includes(q)
      );
    });
  }, [layerFilter, originFilter, searchQuery]);

  const handleCopyCode = (id: string, snippet: string) => {
    navigator.clipboard?.writeText(snippet).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
  };

  return (
    <div className="space-y-8">
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-2 max-w-3xl">
          <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
            Production Failure Modes · Core Insights + 6 Additional Often-Overlooked Traps
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            What Often Goes Unknown When Building an AI Stack
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Beyond standard tutorials, these 12 silent failure modes separate a prototype from a
            reliable end-to-end LLM, universal model server, and CLI agent. Check off each invariant as you harden your stack.
          </p>
        </div>

        <div className="shrink-0 text-left lg:text-right">
          <div className="text-xs text-slate-500 dark:text-slate-400">Hardening Checklist</div>
          <div className="text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
            {mitigatedIds.length}/{PITFALL_ENTRIES.length}
            <span className="text-sm font-normal text-slate-500 dark:text-slate-400 ml-1.5">
              mitigated
            </span>
          </div>
        </div>
      </section>

      <section className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div
            role="tablist"
            aria-label="Filter pitfalls by layer"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg"
          >
            {(
              [
                ['all', 'All Layers'],
                ['llm-core', 'LLM Core'],
                ['training-math', 'Training'],
                ['model-server', 'Server'],
                ['agent-cli', 'Agent CLI'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={layerFilter === key}
                onClick={() => setLayerFilter(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  layerFilter === key
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div
            role="tablist"
            aria-label="Filter by insight origin"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg"
          >
            {(
              [
                ['all', 'All (12)'],
                ['Often Overlooked', 'Often Overlooked (+6)'],
                ['Core Stack Insight', 'Core Stack (6)'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={originFilter === key}
                onClick={() => setOriginFilter(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  originFilter === key
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative w-full xl:w-72 shrink-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search RoPE, OOM, grammar, EOS..."
            aria-label="Search pitfalls"
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </div>
      </section>

      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            No pitfalls match your current filters.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Clear your search query or reset layer filters to inspect all 12 engineering failure modes.
          </p>
          <button
            type="button"
            onClick={() => {
              setLayerFilter('all');
              setOriginFilter('all');
              setSearchQuery('');
            }}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
          {filtered.map((entry) => {
            const isMitigated = mitigatedIds.includes(entry.id);
            const isOpen = expandedId === entry.id;

            return (
              <article key={entry.id} className="p-5">
                <div className="flex items-start gap-4">
                  <button
                    type="button"
                    onClick={() => onToggleMitigated(entry.id)}
                    aria-label={isMitigated ? `Unmark ${entry.title}` : `Mark ${entry.title} mitigated`}
                    className={`mt-1 w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      isMitigated
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700 hover:border-slate-400'
                    }`}
                  >
                    {isMitigated && <Check className="w-3.5 h-3.5" strokeWidth={2.5} />}
                  </button>

                  <div className="flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? '' : entry.id)}
                      className="w-full text-left flex items-start justify-between gap-4 cursor-pointer"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span
                            className={`font-medium ${
                              entry.severity === 'Critical'
                                ? 'text-red-700 dark:text-red-400'
                                : entry.severity === 'High'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-blue-700 dark:text-blue-400'
                            }`}
                          >
                            {entry.severity}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{entry.layerLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              entry.origin === 'Often Overlooked'
                                ? 'text-blue-700 dark:text-blue-400 font-medium'
                                : 'text-slate-500 dark:text-slate-400'
                            }
                          >
                            {entry.origin}
                          </span>
                          {isMitigated && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                                Mitigated
                              </span>
                            </>
                          )}
                        </div>

                        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                          {entry.title}
                        </h2>
                        <p className="text-sm text-slate-600 dark:text-slate-400">{entry.summary}</p>
                      </div>

                      <span className="text-slate-400 shrink-0 mt-1">
                        {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                      </span>
                    </button>

                    {isOpen && (
                      <div className="mt-5 pt-5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-12 gap-6">
                        <div className="lg:col-span-6 space-y-4 text-sm">
                          <div>
                            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                              Production Symptom
                            </div>
                            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                              {entry.symptom}
                            </p>
                          </div>
                          <div>
                            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                              Underlying Root Cause
                            </div>
                            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                              {entry.rootCause}
                            </p>
                          </div>
                          <div>
                            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                              Recommended Engineering Mitigation
                            </div>
                            <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                              {entry.mitigation}
                            </p>
                          </div>
                          <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 rounded-lg p-3.5">
                            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1">
                              CI / Pre-Flight Verification Test
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                              {entry.verificationTest}
                            </p>
                          </div>
                        </div>

                        <div className="lg:col-span-6 flex flex-col">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                              Reference Guardrail ({entry.codeLang})
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyCode(entry.id, entry.codeSnippet)}
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
                            >
                              {copiedId === entry.id ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  <span className="text-emerald-700 dark:text-emerald-400">Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>Copy Snippet</span>
                                </>
                              )}
                            </button>
                          </div>
                          <pre className="flex-1 p-4 rounded-lg bg-slate-900 dark:bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
                            {entry.codeSnippet}
                          </pre>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
