import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Code2,
  Cpu,
  Download,
  FileCode2,
  Layers,
  Map,
  Menu,
  Moon,
  Sun,
  Terminal,
  X,
} from 'lucide-react';
import { PITFALL_ENTRIES, ROADMAP_PHASES } from './data/stackData';
import {
  CustomTransformerSpec,
  DEFAULT_CUSTOM_TRANSFORMER,
  analyzeTransformer,
} from './engines/transformerEngine';
import { StackBlueprint, WorkspaceTab } from './components/StackBlueprint';
import { LlmCoreLab } from './components/LlmCoreLab';
import { ModelServerLab, ServerConfigSnapshot } from './components/ModelServerLab';
import { GrammarTemplateLab } from './components/GrammarTemplateLab';
import { McpAgentLab } from './components/McpAgentLab';
import { PitfallsGuide } from './components/PitfallsGuide';
import { StarterCodeDrawer } from './components/StarterCodeDrawer';

const STORAGE_PHASES_KEY = 'stackzero_completed_phases_v1';
const STORAGE_PITFALLS_KEY = 'stackzero_mitigated_pitfalls_v1';
const STORAGE_TRANSFORMER_KEY = 'stackzero_transformer_spec_v2';
const STORAGE_THEME_KEY = 'stackzero_theme_v2';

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
    breadcrumb: 'LLM Core & Transformer Lab',
    caption: 'Sizing, BPE & WSD Arbiter',
    icon: Cpu,
  },
  {
    id: 'model-server',
    label: 'Loader & KV Server',
    breadcrumb: 'Universal Loader & KV Server',
    caption: 'VRAM, Batching & Quant',
    icon: Layers,
  },
  {
    id: 'grammar',
    label: 'Grammar & Templates',
    breadcrumb: 'Constrained Grammar & Templates',
    caption: 'FSM Logits & Stop IDs',
    icon: FileCode2,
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

function loadTransformerSpec(): CustomTransformerSpec {
  try {
    const raw = window.localStorage.getItem(STORAGE_TRANSFORMER_KEY);
    if (!raw) return DEFAULT_CUSTOM_TRANSFORMER;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.layers === 'number' && typeof parsed.hiddenSize === 'number') {
      return { ...DEFAULT_CUSTOM_TRANSFORMER, ...parsed };
    }
    return DEFAULT_CUSTOM_TRANSFORMER;
  } catch {
    return DEFAULT_CUSTOM_TRANSFORMER;
  }
}

function loadInitialTheme(): 'light' | 'dark' {
  try {
    const saved = window.localStorage.getItem(STORAGE_THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Fallback to light
  }
  return 'light';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('blueprint');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [codeDrawerOpen, setCodeDrawerOpen] = useState<boolean>(false);
  const [preferCustomModel, setPreferCustomModel] = useState<boolean>(false);

  const [theme, setTheme] = useState<'light' | 'dark'>(loadInitialTheme);
  const [transformerSpec, setTransformerSpec] =
    useState<CustomTransformerSpec>(loadTransformerSpec);
  const [completedPhases, setCompletedPhases] = useState<string[]>(() =>
    loadStringArray(STORAGE_PHASES_KEY)
  );
  const [mitigatedPitfalls, setMitigatedPitfalls] = useState<string[]>(() =>
    loadStringArray(STORAGE_PITFALLS_KEY)
  );
  const [serverSnapshot, setServerSnapshot] = useState<ServerConfigSnapshot | null>(null);
  const [exportFeedback, setExportFeedback] = useState<boolean>(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);

  const customModelMetrics = useMemo(
    () => analyzeTransformer(transformerSpec),
    [transformerSpec]
  );

  // Sync Tailwind v4 .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_PHASES_KEY, JSON.stringify(completedPhases));
    } catch {
      // ignore
    }
  }, [completedPhases]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_PITFALLS_KEY, JSON.stringify(mitigatedPitfalls));
    } catch {
      // ignore
    }
  }, [mitigatedPitfalls]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_TRANSFORMER_KEY, JSON.stringify(transformerSpec));
    } catch {
      // ignore
    }
  }, [transformerSpec]);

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

  const handleSendToKvServer = () => {
    setPreferCustomModel(true);
    handleNavigate('model-server');
  };

  const handleExportSpec = () => {
    const lines: string[] = [
      '# StackZero — From-Scratch AI Stack Architecture Specification',
      `Generated: ${new Date().toISOString()}`,
      '',
      '## 1. Custom Transformer Architecture',
      `- Name: ${transformerSpec.name} (${customModelMetrics.totalParamsB.toFixed(2)}B params)`,
      `- Geometry: ${transformerSpec.layers} Layers, d_model=${transformerSpec.hiddenSize}, Q=${transformerSpec.qHeads}, KV=${transformerSpec.kvHeads} (GQA ${customModelMetrics.gqaRatio.toFixed(0)}:1), head_dim=${customModelMetrics.headDim}`,
      `- Vocab & RoPE: vocab=${transformerSpec.vocabSize}, RoPE theta=${transformerSpec.ropeTheta}, FFN=${transformerSpec.useSwiGlu ? 'SwiGLU' : 'GELU'} (${customModelMetrics.intermediateSize})`,
      `- Pretraining Budget: ${transformerSpec.trainingTokensB}B tokens (${customModelMetrics.chinchillaTokensPerParam.toFixed(1)}x D/N — ${customModelMetrics.chinchillaStatus})`,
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

  const handleExportJsonBackup = () => {
    const payload = {
      schema: 'stackzero-workspace-v2',
      exportedAt: new Date().toISOString(),
      transformerSpec,
      completedPhases,
      mitigatedPitfalls,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'stackzero-workspace-backup.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setImportStatus('Workspace JSON backup downloaded.');
  };

  const handleImportJsonBackup = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (parsed.transformerSpec && typeof parsed.transformerSpec.layers === 'number') {
          setTransformerSpec({ ...DEFAULT_CUSTOM_TRANSFORMER, ...parsed.transformerSpec });
        }
        if (Array.isArray(parsed.completedPhases)) {
          setCompletedPhases(parsed.completedPhases.filter((v: unknown) => typeof v === 'string'));
        }
        if (Array.isArray(parsed.mitigatedPitfalls)) {
          setMitigatedPitfalls(
            parsed.mitigatedPitfalls.filter((v: unknown) => typeof v === 'string')
          );
        }
        setImportStatus(`Restored workspace from "${file.name}".`);
      } catch {
        setImportStatus('Import failed: file is not a valid StackZero JSON backup.');
      }
    };
    reader.readAsText(file);
  };

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  const renderSidebarNav = () => (
    <div className="flex flex-col h-full">
      <div className="h-16 px-6 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => handleNavigate('blueprint')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
        >
          StackZero
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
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
                  ? 'bg-slate-900 dark:bg-blue-600 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Icon
                className={`w-4 h-4 mt-0.5 shrink-0 ${
                  isActive ? 'text-blue-300 dark:text-blue-100' : 'text-slate-400'
                }`}
              />
              <div className="min-w-0">
                <div className="text-sm font-medium leading-tight whitespace-nowrap truncate">
                  {item.label}
                </div>
                <div
                  className={`text-xs mt-0.5 truncate ${
                    isActive ? 'text-slate-300 dark:text-blue-100' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {item.caption}
                </div>
              </div>
            </button>
          );
        })}
      </nav>

      <div className="p-5 border-t border-slate-200 dark:border-slate-800 space-y-3.5 shrink-0">
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span>Build Roadmap</span>
            <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
              {completedPhases.length}/{ROADMAP_PHASES.length}
            </span>
          </div>
          <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              style={{ width: `${(completedPhases.length / ROADMAP_PHASES.length) * 100}%` }}
              className="h-full bg-blue-600 transition-all duration-150"
            />
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span>Pitfalls Mitigated</span>
            <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
              {mitigatedPitfalls.length}/{PITFALL_ENTRIES.length}
            </span>
          </div>
          <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              style={{ width: `${(mitigatedPitfalls.length / PITFALL_ENTRIES.length) * 100}%` }}
              className="h-full bg-emerald-600 transition-all duration-150"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          className="w-full inline-flex items-center justify-between px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
          {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-slate-500" />}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 sticky top-0 h-screen shrink-0">
        {renderSidebarNav()}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] bg-white dark:bg-slate-900 h-full shadow-xl z-10">
            {renderSidebarNav()}
          </aside>
        </div>
      )}

      {/* Main Workspace Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
              <button
                type="button"
                onClick={() => handleNavigate('blueprint')}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                StackZero
              </button>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                {activeNav.breadcrumb}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setCodeDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Starter Code</span>
            </button>
            <button
              type="button"
              onClick={handleExportSpec}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exportFeedback ? 'Exported Spec' : 'Export Spec'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1220px] mx-auto px-4 sm:px-8 py-8 sm:py-10">
          {activeTab === 'blueprint' && (
            <StackBlueprint
              completedPhases={completedPhases}
              onTogglePhase={handleTogglePhase}
              onNavigate={handleNavigate}
              onOpenStarterCode={() => setCodeDrawerOpen(true)}
              onExportJsonBackup={handleExportJsonBackup}
              onImportJsonBackup={handleImportJsonBackup}
              importStatus={importStatus}
              mitigatedCount={mitigatedPitfalls.length}
              totalPitfalls={PITFALL_ENTRIES.length}
            />
          )}
          {activeTab === 'llm-core' && (
            <LlmCoreLab
              transformerSpec={transformerSpec}
              onChangeTransformerSpec={setTransformerSpec}
              onSendToKvServer={handleSendToKvServer}
              onOpenStarterCode={() => setCodeDrawerOpen(true)}
            />
          )}
          {activeTab === 'model-server' && (
            <ModelServerLab
              customModelPreset={customModelMetrics.toModelPreset}
              preferCustomModel={preferCustomModel}
              onConfigChange={setServerSnapshot}
            />
          )}
          {activeTab === 'grammar' && <GrammarTemplateLab />}
          {activeTab === 'agent-cli' && <McpAgentLab />}
          {activeTab === 'pitfalls' && (
            <PitfallsGuide
              mitigatedIds={mitigatedPitfalls}
              onToggleMitigated={handleTogglePitfall}
            />
          )}
        </main>

        <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 mt-12">
          <div className="max-w-[1220px] mx-auto px-4 sm:px-8 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>StackZero · From-Scratch AI Systems Architecture Workbench</span>
            <span>Custom architecture, roadmap, and hardening state saved locally</span>
          </div>
        </footer>
      </div>

      {/* Synchronized Starter Code Generator Slide-Over */}
      <StarterCodeDrawer
        open={codeDrawerOpen}
        onClose={() => setCodeDrawerOpen(false)}
        transformerSpec={transformerSpec}
        serverSnapshot={serverSnapshot}
      />
    </div>
  );
}
