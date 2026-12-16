import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Cpu,
  Database,
  Layers,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { ROADMAP_PHASES, StackLayer } from '../data/stackData';

export type WorkspaceTab = 'blueprint' | 'llm-core' | 'model-server' | 'agent-cli' | 'pitfalls';

interface StackBlueprintProps {
  completedPhases: string[];
  onTogglePhase: (phaseId: string) => void;
  onNavigate: (tab: WorkspaceTab) => void;
  mitigatedCount: number;
  totalPitfalls: number;
}

interface ArchNode {
  id: string;
  step: string;
  title: string;
  runtime: string;
  targetTab: WorkspaceTab;
  actionLabel: string;
  contract: string;
  highlights: string[];
  icon: React.ComponentType<{ className?: string }>;
}

const ARCH_NODES: ArchNode[] = [
  {
    id: 'train',
    step: '01',
    title: 'LLM Core & Pretraining',
    runtime: 'PyTorch · BF16 · Triton',
    targetTab: 'llm-core',
    actionLabel: 'Open Tokenizer & Training Lab',
    contract: 'Outputs: weights.safetensors, vocab.json, chat_template.jinja, stop_token_ids',
    highlights: [
      'Byte-level BPE audited for multilingual fertility (>= 2.5 chars/tok)',
      'Decoder-only Transformer with RoPE, RMSNorm, SwiGLU, and GQA',
      'Warmup-Stable-Decay schedule gated by Step-0 Gradient-Flow Arbiter',
    ],
    icon: Cpu,
  },
  {
    id: 'artifact',
    step: '02',
    title: 'OCI Model Artifact Layer',
    runtime: 'Content-Addressed GGUF / Safetensors',
    targetTab: 'model-server',
    actionLabel: 'Inspect Loader & KV Budget',
    contract: 'Outputs: Immutable OCI digest binding weights + quantization metadata + stop IDs',
    highlights: [
      'Decouples model weights from inference runtime binaries',
      'Eliminates ad-hoc URL downloads and chat-template desynchronization',
      'Routes GGUF to llama.cpp / hybrid CPU+GPU, Safetensors to vLLM / pure GPU',
    ],
    icon: Database,
  },
  {
    id: 'server',
    step: '03',
    title: 'Universal Inference Server',
    runtime: 'Rust · CUDA / Metal · OpenAI SSE',
    targetTab: 'model-server',
    actionLabel: 'Run Continuous Batching Sim',
    contract: 'Outputs: Streaming SSE tokens + FSM grammar-constrained JSON tool deltas',
    highlights: [
      'Iteration-level continuous batching eliminates head-of-line blocking',
      'Block-table Paged KV Cache + Radix Prefix Caching for shared system prompts',
      'Explicit 12–18% VRAM safety headroom governor preventing Silent GPU OOMs',
    ],
    icon: Layers,
  },
  {
    id: 'agent',
    step: '04',
    title: 'MCP Agent CLI & Tool Sandbox',
    runtime: 'Rust / TypeScript · JSON-RPC 2.0',
    targetTab: 'agent-cli',
    actionLabel: 'Launch MCP CLI Sandbox',
    contract: 'Outputs: Audited tool execution results isolated from untrusted prompt streams',
    highlights: [
      'Replaces unconstrained raw shell strings with typed MCP stdio/SSE tool servers',
      'Enforces allowlists, workspace path jails, and human-in-the-loop approval gates',
      'Defends multi-step workflows against indirect prompt injection cascades',
    ],
    icon: Terminal,
  },
];

export const StackBlueprint: React.FC<StackBlueprintProps> = ({
  completedPhases,
  onTogglePhase,
  onNavigate,
  mitigatedCount,
  totalPitfalls,
}) => {
  const [selectedNodeId, setSelectedNodeId] = useState<string>('train');
  const [layerFilter, setLayerFilter] = useState<'all' | StackLayer>('all');
  const [expandedPhase, setExpandedPhase] = useState<string>('phase-1-bpe');

  const selectedNode = ARCH_NODES.find((n) => n.id === selectedNodeId) ?? ARCH_NODES[0];
  const filteredPhases =
    layerFilter === 'all'
      ? ROADMAP_PHASES
      : ROADMAP_PHASES.filter((p) => p.layer === layerFilter);

  const completionPct = Math.round((completedPhases.length / ROADMAP_PHASES.length) * 100);

  return (
    <div className="space-y-10">
      {/* Intro Section */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-slate-200">
        <div className="max-w-3xl space-y-3">
          <p className="text-xs font-medium text-blue-600 tracking-normal">
            End-to-End Systems Blueprint · PyTorch Training · Rust Serving · MCP Agent Runtime
          </p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900">
            Build an entire AI stack from zero without hidden production traps
          </h1>
          <p className="text-base text-slate-600 leading-relaxed">
            Inspect every boundary between your custom Transformer, universal model loader, paged KV
            inference server, and sandboxed MCP CLI agent. Use the interactive labs to stress-test
            tokenizer fertility, GPU memory headroom, continuous batching, and prompt-injection defenses.
          </p>
        </div>

        {/* Clean unboxed summary metrics */}
        <div className="flex flex-wrap items-center gap-8 shrink-0 pt-2 lg:pt-0">
          <div>
            <div className="text-xs text-slate-500">Build Roadmap</div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
              {completedPhases.length}/{ROADMAP_PHASES.length}
              <span className="text-sm font-normal text-slate-500 ml-1.5">({completionPct}%)</span>
            </div>
          </div>
          <div className="h-9 w-px bg-slate-200" aria-hidden="true" />
          <div>
            <div className="text-xs text-slate-500">Pitfalls Mitigated</div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
              {mitigatedCount}/{totalPitfalls}
            </div>
          </div>
        </div>
      </section>

      {/* Interactive 4-Layer Architecture Pipeline */}
      <section aria-labelledby="arch-pipeline-heading" className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 id="arch-pipeline-heading" className="text-xl font-semibold text-slate-900">
              01. System Architecture & Runtime Boundaries
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Select any stage in the pipeline to inspect its artifact contract, language choice, and core invariants.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('pitfalls')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:text-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Review 12 Hidden Pitfalls</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* 4-column interactive pipeline flow */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {ARCH_NODES.map((node) => {
            const Icon = node.icon;
            const isSelected = node.id === selectedNode.id;
            return (
              <button
                key={node.id}
                type="button"
                onClick={() => setSelectedNodeId(node.id)}
                className={`text-left p-5 rounded-xl border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  isSelected
                    ? 'bg-white border-blue-600 shadow-sm'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between text-xs text-slate-500 mb-3">
                  <span className="font-mono tabular-nums font-medium">Stage {node.step}</span>
                  <Icon
                    className={`w-4 h-4 ${isSelected ? 'text-blue-600' : 'text-slate-400'}`}
                  />
                </div>
                <div className="text-base font-semibold text-slate-900">{node.title}</div>
                <div className="text-xs font-mono text-slate-500 mt-1.5">{node.runtime}</div>
              </button>
            );
          })}
        </div>

        {/* Active Layer Detail Panel (single elevation, no nested cards) */}
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
            <div className="space-y-4 max-w-3xl">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-mono font-medium text-blue-600">Stage {selectedNode.step}</span>
                <span aria-hidden="true">·</span>
                <span>{selectedNode.runtime}</span>
              </div>
              <h3 className="text-lg font-semibold text-slate-900">{selectedNode.title}</h3>
              <p className="text-xs font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
                {selectedNode.contract}
              </p>
              <ul className="space-y-2.5 pt-1">
                {selectedNode.highlights.map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm text-slate-700">
                    <span className="text-blue-600 font-mono text-xs mt-1 shrink-0">—</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="shrink-0 flex flex-col items-start lg:items-end gap-3">
              <button
                type="button"
                onClick={() => onNavigate(selectedNode.targetTab)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>{selectedNode.actionLabel}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Polyglot Architecture Principle Table */}
      <section aria-labelledby="polyglot-heading" className="space-y-4">
        <div>
          <h2 id="polyglot-heading" className="text-xl font-semibold text-slate-900">
            02. Recommended Polyglot Language Split
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Avoid forcing one language across autograd training and production serving. Match each layer to its kernel and I/O bottleneck.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-3 px-5">Subsystem</th>
                <th className="py-3 px-5">Primary Language</th>
                <th className="py-3 px-5">Why This Wins</th>
                <th className="py-3 px-5">Avoid</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              <tr className="hover:bg-slate-50/70 transition-colors">
                <td className="py-3.5 px-5 font-medium text-slate-900">Model Pretraining & SFT</td>
                <td className="py-3.5 px-5 font-mono text-xs text-blue-700">PyTorch + Triton</td>
                <td className="py-3.5 px-5 text-slate-600">Mature FlashAttention backward kernels, FSDP, BF16 autocast, torch.compile</td>
                <td className="py-3.5 px-5 text-slate-500">Pure-Rust end-to-end training (missing fused backward kernels)</td>
              </tr>
              <tr className="hover:bg-slate-50/70 transition-colors">
                <td className="py-3.5 px-5 font-medium text-slate-900">Universal Loader & Server</td>
                <td className="py-3.5 px-5 font-mono text-xs text-blue-700">Rust + CUDA/Metal FFI</td>
                <td className="py-3.5 px-5 text-slate-600">Zero GC pauses during decode loops, safe mmap GGUF/Safetensors, single binary</td>
                <td className="py-3.5 px-5 text-slate-500">Pure-Python async scheduler loops under high concurrency</td>
              </tr>
              <tr className="hover:bg-slate-50/70 transition-colors">
                <td className="py-3.5 px-5 font-medium text-slate-900">MCP Agent CLI & Tools</td>
                <td className="py-3.5 px-5 font-mono text-xs text-blue-700">Rust or TypeScript</td>
                <td className="py-3.5 px-5 text-slate-600">Instant CLI startup (&lt; 30ms), official MCP JSON-RPC SDKs, strict schema typing</td>
                <td className="py-3.5 px-5 text-slate-500">Unvalidated shell interpolation (exec/bash strings without sandboxing)</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Interactive 8-Phase Build Roadmap */}
      <section aria-labelledby="roadmap-heading" className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 id="roadmap-heading" className="text-xl font-semibold text-slate-900">
              03. Staged From-Scratch Build Roadmap
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Track your implementation milestones. Every phase includes an objective verification gate before moving forward.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Filter roadmap by layer"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start"
          >
            {(
              [
                ['all', 'All Phases'],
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
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {filteredPhases.map((item) => {
            const isDone = completedPhases.includes(item.id);
            const isOpen = expandedPhase === item.id;

            return (
              <div key={item.id} className="p-5">
                <div className="flex items-start gap-4">
                  <button
                    type="button"
                    onClick={() => onTogglePhase(item.id)}
                    aria-label={isDone ? `Mark ${item.title} incomplete` : `Mark ${item.title} complete`}
                    className={`mt-0.5 w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      isDone
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-white border-slate-300 hover:border-slate-400'
                    }`}
                  >
                    {isDone && <Check className="w-3.5 h-3.5" strokeWidth={2.5} />}
                  </button>

                  <div className="flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => setExpandedPhase(isOpen ? '' : item.id)}
                      className="w-full text-left flex flex-col sm:flex-row sm:items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono tabular-nums font-medium text-slate-700">
                            Phase {String(item.phase).padStart(2, '0')}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{item.layerLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{item.recommendedStack}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{item.estLoc}</span>
                          {isDone && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-emerald-700 font-medium">Completed</span>
                            </>
                          )}
                        </div>
                        <div
                          className={`text-base font-semibold ${
                            isDone ? 'text-slate-500 line-through' : 'text-slate-900'
                          }`}
                        >
                          {item.title}
                        </div>
                      </div>
                      <span className="text-slate-400 shrink-0 self-start sm:self-center">
                        {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                      </span>
                    </button>

                    {isOpen && (
                      <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-1 lg:grid-cols-12 gap-6">
                        <div className="lg:col-span-7 space-y-3">
                          <p className="text-sm text-slate-600 leading-relaxed">{item.objective}</p>
                          <div className="space-y-1.5">
                            <div className="text-xs font-medium text-slate-500">Core Deliverables</div>
                            <ul className="space-y-1.5">
                              {item.deliverables.map((del) => (
                                <li key={del} className="text-sm text-slate-700 flex items-start gap-2">
                                  <span className="text-slate-400 font-mono text-xs mt-0.5">—</span>
                                  <span>{del}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>

                        <div className="lg:col-span-5 bg-slate-50 border border-slate-200/80 rounded-lg p-4 space-y-2 self-start">
                          <div className="text-xs font-medium text-slate-700">
                            Verification Gate (Do Not Skip)
                          </div>
                          <p className="text-sm text-slate-600 leading-relaxed">
                            {item.verificationGate}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
