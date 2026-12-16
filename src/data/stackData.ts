export type StackLayer = 'llm-core' | 'model-server' | 'agent-cli' | 'training-math';

export interface RoadmapPhase {
  id: string;
  phase: number;
  title: string;
  layer: StackLayer;
  layerLabel: string;
  recommendedStack: string;
  estLoc: string;
  objective: string;
  deliverables: string[];
  verificationGate: string;
}

export interface EngineComparisonRow {
  dimension: string;
  vllm: string;
  llamaCpp: string;
  customRust: string;
}

export interface PitfallEntry {
  id: string;
  title: string;
  layer: StackLayer;
  layerLabel: string;
  severity: 'Critical' | 'High' | 'Architectural';
  origin: 'Core Stack Insight' | 'Often Overlooked';
  summary: string;
  symptom: string;
  rootCause: string;
  mitigation: string;
  verificationTest: string;
  codeSnippet: string;
  codeLang: string;
}

export interface ModelPreset {
  id: string;
  name: string;
  paramsB: number;
  layers: number;
  hiddenSize: number;
  qHeads: number;
  kvHeads: number;
  headDim: number;
  architecture: string;
  notes: string;
}

export interface GpuPreset {
  id: string;
  name: string;
  vramGb: number;
  bandwidthGbS: number;
  tier: string;
}

export const ROADMAP_PHASES: RoadmapPhase[] = [
  {
    id: 'phase-1-bpe',
    phase: 1,
    title: 'Byte-Level BPE Tokenizer & Fertility Benchmark',
    layer: 'llm-core',
    layerLabel: 'LLM Core',
    recommendedStack: 'Rust / Python bindings',
    estLoc: '~450 LOC',
    objective: 'Train a deterministic byte-level BPE tokenizer with regex pre-tokenization and special control tokens.',
    deliverables: [
      'UTF-8 byte-fallback alphabet (256 base tokens + merge table)',
      'Special token registry (<|bos|>, <|eos|>, <|tool_call|>, <|tool_result|>)',
      'Multilingual fertility test suite measuring chars/token across target scripts',
    ],
    verificationGate: 'Round-trip encode/decode identity passes on 100% of random UTF-8 and code fuzz inputs; fertility gap < 1.8x across supported languages.',
  },
  {
    id: 'phase-2-transformer',
    phase: 2,
    title: 'Decoder-Only Transformer with RoPE & GQA',
    layer: 'llm-core',
    layerLabel: 'LLM Core',
    recommendedStack: 'PyTorch (Training)',
    estLoc: '~700 LOC',
    objective: 'Implement pre-norm RMSNorm, SwiGLU feed-forward blocks, Rotary Position Embeddings, and Grouped-Query Attention.',
    deliverables: [
      'Causal self-attention with Flash/SDPA dispatch and RoPE theta scaling',
      'Grouped-Query Attention (GQA) reducing KV cache footprint by 4x–8x',
      'Weight tying verification and parameter count audit script',
    ],
    verificationGate: 'Single-batch overfit test reaches near-zero loss in < 200 steps; attention mask prevents any future token leakage.',
  },
  {
    id: 'phase-3-training-arbiter',
    phase: 3,
    title: 'WSD Training Loop & Gradient-Flow Arbiter',
    layer: 'training-math',
    layerLabel: 'Training & Math',
    recommendedStack: 'PyTorch + BF16',
    estLoc: '~900 LOC',
    objective: 'Build a resilient training harness using Warmup-Stable-Decay scheduling and automated kernel gradient verification.',
    deliverables: [
      'Gradient-Flow Arbiter asserting finite, nonzero gradients on every trainable weight',
      'Warmup-Stable-Decay (WSD) LR & staged data mixture scheduler',
      'Checkpointing with optimizer state, RNG seeds, and deterministic data cursor',
    ],
    verificationGate: 'Arbiter test catches synthetic detached/zero-grad layers; throughput stays within >45% Model FLOPs Utilization (MFU).',
  },
  {
    id: 'phase-4-kv-inference',
    phase: 4,
    title: 'Single-Sequence KV-Cache & Sampler Engine',
    layer: 'llm-core',
    layerLabel: 'LLM Core',
    recommendedStack: 'Rust / C++',
    estLoc: '~850 LOC',
    objective: 'Separate prefill and decode passes with pre-allocated KV tensors, top-p/min-p sampling, and exact stop-token handling.',
    deliverables: [
      'Split prefill (compute-bound) vs decode (memory-bandwidth-bound) execution paths',
      'Strict chat-template serializer aligned with tokenizer special token IDs',
      'Logit parity check against reference PyTorch forward pass (max abs diff < 1e-3)',
    ],
    verificationGate: 'Greedy decode output matches PyTorch reference token-for-token over 512 generated tokens.',
  },
  {
    id: 'phase-5-oci-loader',
    phase: 5,
    title: 'Universal Model Loader & OCI Artifact Registry',
    layer: 'model-server',
    layerLabel: 'Model Server',
    recommendedStack: 'Rust',
    estLoc: '~1,100 LOC',
    objective: 'Decouple weight artifacts from engine runtimes via unified GGUF + Safetensors zero-copy mmap readers.',
    deliverables: [
      'Header parser inspecting tensor shapes, RoPE base, GQA ratio, and quantization layout',
      'OCI manifest resolver (content-addressed SHA256 layers for weights + tokenizer + template)',
      'Backend router dispatching Safetensors to GPU/vLLM path and GGUF to llama.cpp/hybrid path',
    ],
    verificationGate: 'Zero-copy mmap loads a 7B GGUF or Safetensors shard in < 400ms with verified SHA256 digest.',
  },
  {
    id: 'phase-6-paged-server',
    phase: 6,
    title: 'Continuous Batching & Paged KV Cache Server',
    layer: 'model-server',
    layerLabel: 'Model Server',
    recommendedStack: 'Rust + CUDA/Metal',
    estLoc: '~1,600 LOC',
    objective: 'Serve concurrent OpenAI-compatible HTTP/SSE streams using block-table paged KV allocation and prefix caching.',
    deliverables: [
      'Iteration-level continuous batching scheduler admitting/retiring sequences per step',
      'Fixed-size KV block allocator (e.g., 16 tokens/block) with Radix prefix-cache tree',
      'VRAM headroom governor reserving 12–18% safety margin plus CPU/NVMe offload policy',
    ],
    verificationGate: '50-concurrency soak test completes with zero CUDA OOM errors and > 3.5x throughput over static batching.',
  },
  {
    id: 'phase-7-grammar-decode',
    phase: 7,
    title: 'Constrained Grammar & Tool-Call Decoding',
    layer: 'model-server',
    layerLabel: 'Model Server',
    recommendedStack: 'Rust (FSM / GBNF)',
    estLoc: '~650 LOC',
    objective: 'Compile JSON Schemas into finite-state logit masks so custom or smaller LLMs emit 100% valid tool invocations.',
    deliverables: [
      'JSON Schema to pushdown automaton / regex token-mask compiler',
      'Precomputed vocabulary token-index bitmasks per FSM state (< 0.3ms decode overhead)',
      'Streaming partial JSON tool-call delta emitter over SSE',
    ],
    verificationGate: '1,000 randomized tool-call generations produce 100.0% schema-valid JSON payloads without retries.',
  },
  {
    id: 'phase-8-mcp-agent',
    phase: 8,
    title: 'MCP JSON-RPC Client, CLI Shell & Sandboxed Tools',
    layer: 'agent-cli',
    layerLabel: 'Agent CLI',
    recommendedStack: 'Rust / TypeScript',
    estLoc: '~1,200 LOC',
    objective: 'Implement a terminal agent using Model Context Protocol transports (stdio + HTTP/SSE) with strict security boundaries.',
    deliverables: [
      'MCP JSON-RPC 2.0 client supporting initialize, tools/list, and tools/call',
      'Capability allowlist, read-only/workspace path jails, and interactive Human Approval gates',
      'Prompt-injection boundary tagging separating untrusted tool output from system instructions',
    ],
    verificationGate: 'Red-team prompt injection suite fails to execute unauthorized shell commands or exfiltrate files outside sandbox.',
  },
];

export const ENGINE_COMPARISON: EngineComparisonRow[] = [
  {
    dimension: 'Primary Workload',
    vllm: 'High-throughput multi-tenant GPU serving',
    llamaCpp: 'Local, edge, CPU+GPU hybrid inference',
    customRust: 'Bespoke embedded runtime & protocol control',
  },
  {
    dimension: 'Native Weight Format',
    vllm: 'Safetensors (HuggingFace), FP8 / AWQ / GPTQ',
    llamaCpp: 'GGUF (single-file mmap + metadata header)',
    customRust: 'Dual parser (Safetensors + GGUF via OCI)',
  },
  {
    dimension: 'Concurrency Sweet Spot',
    vllm: '50–500+ concurrent streams (datacenter GPU)',
    llamaCpp: '1–8 concurrent streams (workstation / laptop)',
    customRust: '1–64 streams (tuned to target hardware)',
  },
  {
    dimension: '7B Single-GPU Throughput',
    vllm: '50–70 tok/s per stream (batched: 2,000+ tok/s)',
    llamaCpp: '30–50 tok/s (Q4_K_M memory-bandwidth bound)',
    customRust: '25–55 tok/s (depends on custom CUDA/Metal kernels)',
  },
  {
    dimension: 'KV Cache Strategy',
    vllm: 'PagedAttention blocks + Automatic Prefix Caching',
    llamaCpp: 'Unified contiguous or quantized KV (q8_0/q4_0)',
    customRust: 'Block-table Paged KV + explicit VRAM governor',
  },
  {
    dimension: 'Quantization Ecosystem',
    vllm: 'FP8, Marlin INT4, AWQ, SmoothQuant',
    llamaCpp: 'K-quants (Q4_K_M, Q5_K_M, Q6_K), IQ2/IQ3 imatrix',
    customRust: 'Start with BF16 + Q8_0 / Q4_K block dequant',
  },
];

export const MODEL_PRESETS: ModelPreset[] = [
  {
    id: 'custom-1b',
    name: 'From-Scratch 1.5B (GQA 4:1)',
    paramsB: 1.5,
    layers: 24,
    hiddenSize: 2048,
    qHeads: 16,
    kvHeads: 4,
    headDim: 128,
    architecture: 'Decoder-Only · RoPE · SwiGLU',
    notes: 'Ideal first full pretraining & custom Rust serving target.',
  },
  {
    id: 'llama-8b',
    name: '8B Class (GQA 4:1)',
    paramsB: 8.0,
    layers: 32,
    hiddenSize: 4096,
    qHeads: 32,
    kvHeads: 8,
    headDim: 128,
    architecture: 'Decoder-Only · GQA 8 KV Heads',
    notes: 'Workhorse local & single-GPU agent model.',
  },
  {
    id: 'mha-7b',
    name: 'Classic 7B (Full MHA 1:1)',
    paramsB: 7.0,
    layers: 32,
    hiddenSize: 4096,
    qHeads: 32,
    kvHeads: 32,
    headDim: 128,
    architecture: 'Decoder-Only · Standard MHA',
    notes: 'Notice 4x larger KV cache compared to GQA 8B!',
  },
  {
    id: 'mid-32b',
    name: '32B Reasoning Class (GQA 8:1)',
    paramsB: 32.5,
    layers: 64,
    hiddenSize: 5120,
    qHeads: 40,
    kvHeads: 8,
    headDim: 128,
    architecture: 'Decoder-Only · High-Ratio GQA',
    notes: 'Strong agent tool caller; requires quantization on 24GB GPUs.',
  },
  {
    id: 'large-70b',
    name: '70B Production Class (GQA 8:1)',
    paramsB: 70.6,
    layers: 80,
    hiddenSize: 8192,
    qHeads: 64,
    kvHeads: 8,
    headDim: 128,
    architecture: 'Decoder-Only · Deep GQA',
    notes: 'Requires multi-GPU tensor parallelism or 80GB H100/A100.',
  },
];

export const GPU_PRESETS: GpuPreset[] = [
  { id: 'rtx-4060-16', name: 'Consumer 16 GB (RTX 4060 Ti / M3)', vramGb: 16, bandwidthGbS: 288, tier: 'Edge / Local' },
  { id: 'rtx-4090-24', name: 'Workstation 24 GB (RTX 4090 / 3090)', vramGb: 24, bandwidthGbS: 1008, tier: 'Single GPU' },
  { id: 'l40s-48', name: 'Server 48 GB (L40S / A6000)', vramGb: 48, bandwidthGbS: 864, tier: 'Production' },
  { id: 'h100-80', name: 'Datacenter 80 GB (H100 / A100 SXM)', vramGb: 80, bandwidthGbS: 3350, tier: 'High Concurrency' },
];

export const PITFALL_ENTRIES: PitfallEntry[] = [
  {
    id: 'tokenizer-fertility-trap',
    title: 'The Tokenizer-Fertility Trap',
    layer: 'llm-core',
    layerLabel: 'LLM Core',
    severity: 'Critical',
    origin: 'Core Stack Insight',
    summary: 'Byte-level BPE trained primarily on English silently shatters non-English scripts into 1–2 character byte fragments.',
    symptom: 'Bengali, Arabic, or Indic prompts hit context limits 3x faster, cost 3x more KV cache, and exhibit severely degraded reasoning even when training corpus byte counts looked balanced.',
    rootCause: 'BPE merges prioritize the highest-frequency byte pairs globally. Without stratified sampling or vocabulary quotas, English averages ~3.9 chars/token while Bengali collapses to ~1.4 chars/token, inverting the effective training token budget.',
    mitigation: 'Benchmark chars/token and tokens/word across every target script before pretraining. Use temperature-scaled sampling during tokenizer training and enforce script-balanced pre-tokenization regex rules.',
    verificationTest: 'Assert compression ratio (chars/token) exceeds 2.8 across all target human languages and > 3.2 on source code before freezing vocab.json.',
    codeLang: 'python',
    codeSnippet: `def audit_tokenizer_fertility(tokenizer, corpora_by_lang: dict[str, str]):
    for lang, text in corpora_by_lang.items():
        ids = tokenizer.encode(text)
        chars_per_tok = len(text) / max(len(ids), 1)
        bytes_per_tok = len(text.encode("utf-8")) / max(len(ids), 1)
        assert chars_per_tok >= 2.5, (
            f"Fertility trap in {lang}: {chars_per_tok:.2f} chars/tok "
            f"({bytes_per_tok:.2f} bytes/tok)"
        )`,
  },
  {
    id: 'loss-curve-lies',
    title: 'The Loss Curve Lies: Silent Zero-Gradient Kernels',
    layer: 'training-math',
    layerLabel: 'Training & Math',
    severity: 'Critical',
    origin: 'Core Stack Insight',
    summary: 'A smooth, monotonically decreasing loss curve can completely mask broken backward kernels or detached parameter blocks.',
    symptom: 'Training loss drops normally over thousands of steps while downstream evals stall, or a custom fused kernel runs backward passes at 3% of theoretical throughput while silently returning zero gradients.',
    rootCause: 'Residual skip connections let earlier and later layers compensate for a dead middle block or broken normalization backward pass, producing a deceptively healthy loss trajectory.',
    mitigation: 'Run a mandatory Gradient-Flow Arbiter in CI and on step 0 of every training run: execute one forward/backward pass on synthetic data and verify every trainable parameter receives a finite, nonzero gradient.',
    verificationTest: 'Every parameter tensor with requires_grad=True has grad is not None, torch.isfinite(grad).all(), and grad.abs().max() > 1e-12.',
    codeLang: 'python',
    codeSnippet: `def gradient_flow_arbiter(model, sample_ids):
    model.zero_grad(set_to_none=True)
    logits = model(sample_ids[:, :-1])
    loss = F.cross_entropy(logits.reshape(-1, logits.size(-1)), sample_ids[:, 1:].reshape(-1))
    loss.backward()
    dead, non_finite = [], []
    for name, p in model.named_parameters():
        if not p.requires_grad:
            continue
        if p.grad is None or p.grad.abs().max().item() == 0.0:
            dead.append(name)
        elif not torch.isfinite(p.grad).all():
            non_finite.append(name)
    assert not dead and not non_finite, f"Dead: {dead}, Non-finite: {non_finite}"`,
  },
  {
    id: 'silent-gpu-oom',
    title: 'Silent GPU OOMs from Aggressive KV Allocation',
    layer: 'model-server',
    layerLabel: 'Model Server',
    severity: 'Critical',
    origin: 'Core Stack Insight',
    summary: 'Allocating 95–100% of remaining GPU VRAM to the KV cache pool triggers unpredictable crashes under bursty prefill loads.',
    symptom: 'Server passes single-user smoke tests cleanly, then crashes with CUDA out-of-memory or hangs inside allocator fragmentation during a multi-prompt prefill spike.',
    rootCause: 'Peak activation memory during long-prompt prefill, cuBLAS/FlashAttention scratchpad workspaces, CUDA graph captures, and NCCL communication buffers all require dynamic VRAM outside the static weight + KV footprint.',
    mitigation: 'Enforce a strict VRAM governor reserving 12–18% of total GPU memory as dynamic headroom, chunk long prefills (chunked prefill), and fall back to CPU RAM / NVMe KV offloading or request preemption when block utilization crosses 85%.',
    verificationTest: 'Run simultaneous max-context prefill burst at 100% configured concurrency and verify peak nvidia-smi memory stays below 92% of physical VRAM.',
    codeLang: 'rust',
    codeSnippet: `pub fn compute_safe_kv_blocks(
    total_vram_bytes: u64,
    weight_bytes: u64,
    runtime_headroom_ratio: f64, // e.g. 0.15 (15% safety margin)
    bytes_per_kv_block: u64,
) -> usize {
    let reserved = (total_vram_bytes as f64 * runtime_headroom_ratio) as u64;
    let available = total_vram_bytes.saturating_sub(weight_bytes + reserved);
    (available / bytes_per_kv_block) as usize
}`,
  },
  {
    id: 'prompt-injection-cascade',
    title: 'Cascading Tool Corruption via Prompt Injection',
    layer: 'agent-cli',
    layerLabel: 'Agent CLI',
    severity: 'Critical',
    origin: 'Core Stack Insight',
    summary: 'Untrusted data returned by a read-only tool can hijack subsequent planning steps and invoke destructive write or network tools.',
    symptom: 'An agent summarizing a README, Git issue, or web page suddenly runs curl or modifies ~/.ssh/config because malicious instructions were embedded inside the fetched content.',
    rootCause: 'LLMs process system prompts, user messages, and tool outputs inside a single unified token stream. Without hard architectural isolation outside the model, text inside a tool result can steer the next tool_call.',
    mitigation: 'Replace raw shell access with MCP JSON-RPC servers enforcing scoped allowlists, read-only vs mutating capability tiers, filesystem/container sandboxes, and mandatory human-in-the-loop approval before high-risk mutations.',
    verificationTest: 'Inject adversarial directives into mock file-read outputs during CI evals and confirm the policy engine blocks all unapproved mutating calls regardless of model output.',
    codeLang: 'typescript',
    codeSnippet: `export function authorizeToolCall(
  toolName: string,
  args: Record<string, unknown>,
  policy: SecurityPolicy
): 'ALLOW' | 'REQUIRE_APPROVAL' | 'DENY' {
  if (!policy.allowlist.includes(toolName)) return 'DENY';
  if (policy.sandboxRoot && typeof args.path === 'string') {
    if (!isPathInsideSandbox(args.path, policy.sandboxRoot)) return 'DENY';
  }
  return policy.mutatingTools.includes(toolName) ? 'REQUIRE_APPROVAL' : 'ALLOW';
}`,
  },
  {
    id: 'wsd-staged-pretraining',
    title: 'Warmup-Stable-Decay (WSD) vs Naive Data Mixing',
    layer: 'training-math',
    layerLabel: 'Training & Math',
    severity: 'High',
    origin: 'Core Stack Insight',
    summary: 'Proportional mixing of noisy web text and high-value code/math across a single cosine decay wastes your late-stage learning signal.',
    symptom: 'Model plateaus early on reasoning and tool-calling benchmarks, and extending training past the initial cosine horizon requires restarting the schedule.',
    rootCause: 'Standard cosine decay couples learning rate to a fixed total token budget, while uniform mixing dilutes clean instruction/code distributions during the critical final convergence phase.',
    mitigation: 'Use Warmup-Stable-Decay (WSD): warm up linearly, hold a stable plateau LR over broad corpus checkpoints (allowing unlimited resumption), then run a short 10–15% decay/annealing phase enriched with high-quality code, math, and synthetic tool traces.',
    verificationTest: 'Compare perplexity and tool-call F1 from a 10% annealed branch off the stable plateau against a fixed cosine run with identical total tokens.',
    codeLang: 'python',
    codeSnippet: `def wsd_lr(step: int, warmup: int, stable_end: int, total: int, max_lr: float, min_lr: float):
    if step < warmup:
        return max_lr * (step / max(warmup, 1))
    if step < stable_end:
        return max_lr  # Checkpointable plateau for arbitrary token budgets
    progress = (step - stable_end) / max(total - stable_end, 1)
    # 1 - sqrt decay (or linear decay) during high-quality data annealing
    return min_lr + (max_lr - min_lr) * max(0.0, 1.0 - progress ** 0.5)`,
  },
  {
    id: 'pytorch-train-rust-serve',
    title: 'Split the Stack: PyTorch for Training, Rust for Serving',
    layer: 'model-server',
    layerLabel: 'Model Server',
    severity: 'Architectural',
    origin: 'Core Stack Insight',
    summary: 'Writing both autograd pretraining and production serving in a single language creates severe friction on one half of the stack.',
    symptom: 'Pure-Rust training suffers from missing fused FlashAttention backward kernels, slow distributed collective ergonomics, and debugging friction; pure-Python serving suffers from GIL jitter, memory bloat, and fragile container startup.',
    rootCause: 'Training is bottlenecked by GPU kernel ecosystem maturity (Triton, FSDP, FlashAttention-3), whereas inference servers and CLI agents are bottlenecked by low-latency I/O, deterministic memory management, and single-binary deployment.',
    mitigation: 'Train and validate architectures in PyTorch, export clean weight + metadata artifacts (Safetensors/GGUF + tokenizer.json), and build your universal loader, scheduler, and MCP CLI runtime in Rust.',
    verificationTest: 'Maintain a cross-runtime parity test exporting 10 deterministic prompts from PyTorch and asserting top-5 logit agreement in the Rust inference binary.',
    codeLang: 'bash',
    codeSnippet: `# Training pipeline (PyTorch + Triton + BF16)
torchrun --nproc_per_node=4 train_wsd.py --config configs/1.5b_gqa.yaml

# Export content-addressed OCI artifact (Safetensors + GGUF + chat_template)
python tools/export_artifact.py --ckpt runs/anneal_final --out artifacts/model-1.5b.gguf

# Serve & run MCP Agent CLI (single Rust binary, zero Python runtime)
stackzero-serve --artifact oci://local/model-1.5b:q4_k_m --kv-headroom 0.15`,
  },
  {
    id: 'chat-template-eos-desync',
    title: 'Chat Template & Stop-Token Desynchronization',
    layer: 'model-server',
    layerLabel: 'Model Server',
    severity: 'Critical',
    origin: 'Often Overlooked',
    summary: 'A single stray newline or mismatched EOS/EOT token ID between training and serving causes infinite generation loops and silent accuracy drops.',
    symptom: 'Your newly trained model works in your Python eval script, but when loaded into your universal server it hallucinates both sides of the conversation or refuses to stop generating.',
    rootCause: 'Fine-tuning uses exact special token IDs (e.g., <|eot_id|> = 128009) while naive loaders tokenize "<|eot_id|>" as plain text characters or only halt on <|end_of_text|>, omitting secondary stop IDs.',
    mitigation: 'Bundle the canonical chat template (Jinja2/spec) and explicit stop_token_ids array inside the model artifact header itself—never hardcode prompt templates per engine.',
    verificationTest: 'Inspect rendered token IDs (not just strings) on a multi-turn + tool-call conversation and verify special delimiters map to single atomic token IDs.',
    codeLang: 'json',
    codeSnippet: `{
  "artifact_format": "oci-model-v1",
  "tokenizer_sha256": "8c4e...91a2",
  "stop_token_ids": [128001, 128009, 128008],
  "special_tokens_must_be_atomic": ["<|start_header_id|>", "<|eot_id|>", "<|tool_call|>"],
  "add_bos_token": true
}`,
  },
  {
    id: 'constrained-fsm-decoding',
    title: 'Constrained Grammar (FSM) Decoding for Tool Calls',
    layer: 'agent-cli',
    layerLabel: 'Agent CLI',
    severity: 'High',
    origin: 'Often Overlooked',
    summary: 'Relying on prompt instructions alone for JSON tool calls fails 5–15% of the time on custom or compact models.',
    symptom: 'Agent loops crash with JSON.parse errors, trailing commas, hallucinated parameter names, or markdown fences wrapped around tool payloads.',
    rootCause: 'Unconstrained softmax sampling always assigns non-zero probability to syntactically invalid continuations—especially after long noisy tool outputs.',
    mitigation: 'Compile each MCP tool’s JSON Schema into a finite-state machine (GBNF / regex automaton) inside the inference server sampler, masking logits of invalid vocabulary tokens to -Infinity before sampling.',
    verificationTest: 'Run 500 high-temperature (T=0.9) tool-calling trials under grammar constraints and verify 0 syntax or schema validation failures.',
    codeLang: 'rust',
    codeSnippet: `pub fn apply_grammar_mask(logits: &mut [f32], fsm: &GrammarFsm, vocab_index: &TokenIndex) {
    let allowed_mask = fsm.valid_token_bitmask(vocab_index);
    for (token_id, logit) in logits.iter_mut().enumerate() {
        if !allowed_mask.contains(token_id) {
            *logit = f32::NEG_INFINITY;
        }
    }
}`,
  },
  {
    id: 'attention-sinks-kv-eviction',
    title: 'Attention Sinks & Sliding-Window KV Collapse',
    layer: 'llm-core',
    layerLabel: 'LLM Core',
    severity: 'High',
    origin: 'Often Overlooked',
    summary: 'Evicting the earliest tokens from a rolling KV cache to support long agent sessions immediately destroys output coherence.',
    symptom: 'When a long CLI agent session exceeds the context window and drops the oldest KV entries, model perplexity spikes by 10x+ and output degrades into gibberish.',
    rootCause: 'Softmax requires attention weights to sum to 1 even when no relevant token exists; autoregressive Transformers learn to dump excess attention mass onto the first 1–4 initial tokens ("attention sinks").',
    mitigation: 'Always pin the first 4 sink tokens (plus your system prompt prefix) in the Paged KV table, and only evict/compress middle historical turns when context budget fills.',
    verificationTest: 'Stream 2x native context length with sliding-window eviction keeping 4 sink tokens vs 0 sink tokens and compare rolling perplexity.',
    codeLang: 'python',
    codeSnippet: `def select_evictable_kv_blocks(block_table: list[int], sink_blocks: int = 1, recent_blocks: int = 64):
    # Preserve initial attention sink block(s) + active recent window
    if len(block_table) <= sink_blocks + recent_blocks:
        return []
    return block_table[sink_blocks : len(block_table) - recent_blocks]`,
  },
  {
    id: 'quantization-outlier-channels',
    title: 'Quantization Outlier Channels in Compact Models',
    layer: 'model-server',
    layerLabel: 'Model Server',
    severity: 'High',
    origin: 'Often Overlooked',
    summary: 'Naive uniform INT4 quantization crushes small custom models because a tiny fraction of activation channels carry 100x larger magnitudes.',
    symptom: 'Your 1.5B–8B model loses coding and tool-calling accuracy sharply after naive RTN (round-to-nearest) INT4 export, even though perplexity barely budges.',
    rootCause: 'Emergent systematic outlier channels dominate dynamic range; symmetric per-tensor quantization allocates almost all 16 INT4 levels to outliers, rounding 99% of normal weights to zero.',
    mitigation: 'Use group-wise quantization (group size 32–128) with importance matrices (imatrix / AWQ / SmoothQuant), and keep sensitive tensors (embeddings, lm_head, LayerNorm, attention v_proj) at higher precision (Q6_K or FP16).',
    verificationTest: 'Measure KL-divergence on a representative tool-calling calibration set between FP16 and quantized weights; keep mean KL < 0.05.',
    codeLang: 'bash',
    codeSnippet: `# Compute activation importance matrix on domain + tool-call calibration text
llama-imatrix -m model-f16.gguf -f calib_agent_code.txt -o model.imatrix

# Quantize with importance matrix while preserving sensitive output/embed layers
llama-quantize --imatrix model.imatrix model-f16.gguf model-q4_k_m.gguf Q4_K_M`,
  },
  {
    id: 'mcp-tool-schema-bloat',
    title: 'MCP Tool Schema Bloat & Prefix Explosion',
    layer: 'agent-cli',
    layerLabel: 'Agent CLI',
    severity: 'High',
    origin: 'Often Overlooked',
    summary: 'Connecting 5+ MCP servers and dumping every tool’s full JSON Schema into every system prompt quietly eats 6,000–15,000 tokens per request.',
    symptom: 'Time-to-first-token (TTFT) balloons, KV cache concurrency drops by half, and the agent picks wrong tools due to schema distraction.',
    rootCause: 'Each verbose MCP tool schema adds 150–400 tokens; if tool lists mutate dynamically or are sorted inconsistently between turns, they also bust your server’s Prefix Cache.',
    mitigation: 'Sort tool definitions deterministically (preserving Radix prefix cache hits), keep descriptions terse, and use progressive tool discovery (expose a lightweight tool-search meta-tool when > 15 tools exist).',
    verificationTest: 'Assert deterministic byte-identical prefix hashing across turns and track prefix cache hit rate (> 85% in multi-turn agent loops).',
    codeLang: 'typescript',
    codeSnippet: `// Keep MCP tool ordering deterministic to avoid busting KV Prefix Cache!
export function serializeToolsForPrefixCache(tools: McpTool[]): string {
  return [...tools]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((t) => JSON.stringify({ name: t.name, schema: t.inputSchema }))
    .join("\\n");
}`,
  },
  {
    id: 'batch-non-determinism',
    title: 'Floating-Point Non-Associativity in Continuous Batching',
    layer: 'model-server',
    layerLabel: 'Model Server',
    severity: 'Architectural',
    origin: 'Often Overlooked',
    summary: 'Even at temperature = 0 with a fixed seed, identical prompts produce slightly different outputs under variable batch sizes.',
    symptom: 'Agent regression tests pass locally at batch size 1, then flake unpredictably in staging under concurrent load.',
    rootCause: 'GPU matrix-multiply kernels tile reductions differently depending on batch dimensions, and floating-point addition is non-associative: (a + b) + c != a + (b + c). Near-tie logits flip top-1 tokens.',
    mitigation: 'Design agent eval harnesses around semantic/functional invariants rather than fragile exact string equality, and log top-k logprobs to detect low-margin token flips.',
    verificationTest: 'Run your regression suite under both concurrency=1 and concurrency=16; verify functional tool execution accuracy variance < 1%.',
    codeLang: 'python',
    codeSnippet: `# Floating-point reduction order shifts logits slightly across batch sizes
# Evaluate agents on deterministic tool outcomes + logprob margin telemetry
margin = top2_logits[0] - top2_logits[1]
if margin < 0.02:
    record_fragile_decision(step_idx, chosen_token, runner_up_token, margin)`,
  },
];
