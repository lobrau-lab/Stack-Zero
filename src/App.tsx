import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Cpu,
  Download,
  Layers,
  Map,
  Menu,
  Terminal,
  X,
} from 'lucide-react';
import { PITFALL_ENTRIES, ROADMAP_PHASES } from './data/stackData';
import { StackBlueprint, WorkspaceTab } from './components/StackBlueprint';
import { LlmCoreLab } from './components/LlmCoreLab';
import { ModelServerLab, ServerConfigSnapshot } from './components/ModelServerLab';
import { McpAgentLab } from './components/McpAgentLab';
import { PitfallsGuide } from './components/PitfallsGuide';

const STORAGE_PHASES_KEY = 'stackzero_completed_phases_v1';
const STORAGE_PITFALLS_KEY = 'stackzero_mitigated_pitfalls_v1';

interface NavItem {
  id: WorkspaceTab;
  label: string;
  breadcrumb: string;
  caption: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'blueprint',
    label: 'Stack Blueprint',
    breadcrumb: 'Stack Blueprint',
    caption: 'Architecture & Roadmap',
    icon: Map,
  },
  {
    id: 'llm-core',
    label: 'LLM Core Lab',
    breadcrumb: 'LLM Core & Tokenizer Lab',
    caption: 'BPE Fertility & WSD Arbiter',
    icon: Cpu,
  },
  {
    id: 'model-server',
    label: 'Loader & KV Server',
    breadcrumb: 'Universal Loader & KV Server',
    caption: 'VRAM Budget & Paged Batching',
    icon: Layers,
  },
  {
    id: 'agent-cli',
    label: 'MCP Agent CLI',
    breadcrumb: 'MCP Agent CLI & Security',
    caption: 'JSON-RPC & Injection Defense',
    icon: Terminal,
  },
  {
    id: 'pitfalls',
    label: 'Hidden Pitfalls',
    breadcrumb: 'Hidden Pitfalls & Field Guide',
    caption: '12 Production Invariants',
    icon: BookOpen,
  },
];

function loadStringArray(key: string): string[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('blueprint');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [completedPhases, setCompletedPhases] = useState<string[]>(() =>
    loadStringArray(STORAGE_PHASES_KEY)
  );
  const [mitigatedPitfalls, setMitigatedPitfalls] = useState<string[]>(() =>
    loadStringArray(STORAGE_PITFALLS_KEY)
  );
  const [serverSnapshot, setServerSnapshot] = useState<ServerConfigSnapshot | null>(null);
  const [exportFeedback, setExportFeedback] = useState<boolean>(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_PHASES_KEY, JSON.stringify(completedPhases));
    } catch {
      // Ignore storage quota errors in restricted sandboxes
    }
  }, [completedPhases]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_PITFALLS_KEY, JSON.stringify(mitigatedPitfalls));
    } catch {
      // Ignore storage quota errors in restricted sandboxes
    }
  }, [mitigatedPitfalls]);

  const handleTogglePhase = (phaseId: string) => {
    setCompletedPhases((prev) =>
      prev.includes(phaseId) ? prev.filter((id) => id !== phaseId) : [...prev, phaseId]
    );
  };

  const handleTogglePitfall = (pitfallId: string) => {
    setMitigatedPitfalls((prev) =>
      prev.includes(pitfallId) ? prev.filter((id) => id !== pitfallId) : [...prev, pitfallId]
    );
  };

  const handleNavigate = (tab: WorkspaceTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleExportSpec = () => {
    const lines: string[] = [
      '# StackZero — From-Scratch AI Stack Architecture Specification',
      `Generated: ${new Date().toISOString()}`,
      '',
      '## 1. Recommended Polyglot Runtime Split',
      '- Training & Pretraining: PyTorch + Triton + BF16 (Warmup-Stable-Decay + Step-0 Gradient-Flow Arbiter)',
      '- Artifact Packaging: Content-addressed OCI artifacts bundling weights + tokenizer.json + chat_template + stop_token_ids',
      '- Universal Loader & Inference Server: Rust + CUDA/Metal (GGUF -> llama.cpp, Safetensors -> vLLM, Continuous Batching + Paged KV + FSM Grammar Decoding)',
      '- AI Agent CLI: MCP JSON-RPC 2.0 (stdio/SSE) with allowlists, workspace sandbox jail, and human approval gates',
      '',
    ];

    if (serverSnapshot) {
      lines.push(
        '## 2. Active Inference Server KV-Cache Configuration',
        `- Model: ${serverSnapshot.modelName}`,
        `- Accelerator: ${serverSnapshot.gpuName}`,
        `- Weights / KV Precision: ${serverSnapshot.weightPrecision.toUpperCase()} / ${serverSnapshot.kvPrecision.toUpperCase()}`,
        `- Context Length: ${serverSnapshot.contextTokens.toLocaleString()} tokens`,
        `- Target Concurrency: ${serverSnapshot.concurrentSeqs} sequences (Max Safe: ${serverSnapshot.maxSafeConcurrency})`,
        `- Prefix Caching: ${serverSnapshot.prefixCachingEnabled ? 'Enabled' : 'Disabled'}`,
        `- Host RAM / NVMe Offloading: ${serverSnapshot.offloadToHostRam ? 'Enabled' : 'Disabled'}`,
        `- Silent OOM Safety Headroom: ${serverSnapshot.safetyHeadroomPct}% (${serverSnapshot.riskState})`,
        ''
      );
    }

    lines.push('## 3. Build Roadmap Progress');
    for (const phase of ROADMAP_PHASES) {
      const mark = completedPhases.includes(phase.id) ? 'x' : ' ';
      lines.push(`- [${mark}] Phase ${phase.phase}: ${phase.title} (${phase.recommendedStack})`);
    }
    lines.push('');

    lines.push('## 4. Production Pitfalls Hardening Checklist');
    for (const p of PITFALL_ENTRIES) {
      const mark = mitigatedPitfalls.includes(p.id) ? 'x' : ' ';
      lines.push(`- [${mark}] [${p.severity}] ${p.title} — ${p.summary}`);
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'stackzero-ai-architecture-spec.md';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    setExportFeedback(true);
    window.setTimeout(() => setExportFeedback(false), 2000);
  };

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  const renderSidebarNav = () => (
    <div className="flex flex-col h-full">
      <div className="h-16 px-6 flex items-center justify-between border-b border-slate-200 shrink-0">
        <button
          type="button"
          onClick={() => handleNavigate('blueprint')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
        >
          StackZero
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-md text-slate-500 hover:text-slate-900 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav aria-label="Workbench sections" className="flex-1 p-4 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = item.id === activeTab;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full text-left flex items-start gap-3 px-3.5 py-2.5 rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                isActive
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon
                className={`w-4 h-4 mt-0.5 shrink-0 ${
                  isActive ? 'text-blue-400' : 'text-slate-400'
                }`}
              />
              <div className="min-w-0">
                <div className="text-sm font-medium leading-tight whitespace-nowrap truncate">
                  {item.label}
                </div>
                <div
                  className={`text-xs mt-0.5 truncate ${
                    isActive ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {item.caption}
                </div>
              </div>
            </button>
          );
        })}
      </nav>

      {/* Quiet local progress summary in sidebar footer */}
      <div className="p-5 border-t border-slate-200 space-y-3 shrink-0">
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>Build Roadmap</span>
            <span className="font-mono tabular-nums font-medium text-slate-900">
              {completedPhases.length}/{ROADMAP_PHASES.length}
            </span>
          </div>
          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              style={{ width: `${(completedPhases.length / ROADMAP_PHASES.length) * 100}%` }}
              className="h-full bg-blue-600 transition-all duration-150"
            />
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>Pitfalls Mitigated</span>
            <span className="font-mono tabular-nums font-medium text-slate-900">
              {mitigatedPitfalls.length}/{PITFALL_ENTRIES.length}
            </span>
          </div>
          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              style={{ width: `${(mitigatedPitfalls.length / PITFALL_ENTRIES.length) * 100}%` }}
              className="h-full bg-emerald-600 transition-all duration-150"
            />
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 bg-white border-r border-slate-200 sticky top-0 h-screen shrink-0">
        {renderSidebarNav()}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full shadow-xl z-10">
            {renderSidebarNav()}
          </aside>
        </div>
      )}

      {/* Main Workspace Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Contextual Top Bar (Breadcrumb + 1 Primary Action) */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
              <button
                type="button"
                onClick={() => handleNavigate('blueprint')}
                className="text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                StackZero
              </button>
              <span className="text-slate-300" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-slate-900 truncate">{activeNav.breadcrumb}</span>
            </nav>
          </div>

          <button
            type="button"
            onClick={handleExportSpec}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exportFeedback ? 'Exported Spec' : 'Export Spec'}</span>
          </button>
        </header>

        {/* Main Content Viewport */}
        <main className="flex-1 w-full max-w-[1220px] mx-auto px-4 sm:px-8 py-8 sm:py-10">
          {activeTab === 'blueprint' && (
            <StackBlueprint
              completedPhases={completedPhases}
              onTogglePhase={handleTogglePhase}
              onNavigate={handleNavigate}
              mitigatedCount={mitigatedPitfalls.length}
              totalPitfalls={PITFALL_ENTRIES.length}
            />
          )}
          {activeTab === 'llm-core' && <LlmCoreLab />}
          {activeTab === 'model-server' && (
            <ModelServerLab onConfigChange={setServerSnapshot} />
          )}
          {activeTab === 'agent-cli' && <McpAgentLab />}
          {activeTab === 'pitfalls' && (
            <PitfallsGuide
              mitigatedIds={mitigatedPitfalls}
              onToggleMitigated={handleTogglePitfall}
            />
          )}
        </main>

        {/* Quiet Footer */}
        <footer className="border-t border-slate-200 bg-white mt-12">
          <div className="max-w-[1220px] mx-auto px-4 sm:px-8 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
            <span>StackZero · From-Scratch AI Systems Architecture Workbench</span>
            <span>Checklist & hardening state saved locally in browser storage</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
