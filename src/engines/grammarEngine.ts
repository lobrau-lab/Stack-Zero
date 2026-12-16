export interface CandidateLogit {
  token: string;
  rawLogit: number;
  fsmAllowed: boolean;
  reason: string;
}

export interface FsmDecodeStep {
  stepIndex: number;
  fsmState: string;
  expectedRule: string;
  chosenValidToken: string;
  hallucinatedRawWinner: string;
  candidates: CandidateLogit[];
}

export interface GrammarScenario {
  id: string;
  name: string;
  toolName: string;
  schemaSummary: string;
  schemaJson: string;
  steps: FsmDecodeStep[];
}

export const GRAMMAR_SCENARIOS: GrammarScenario[] = [
  {
    id: 'fs-patch',
    name: 'Workspace Unified Patch Tool',
    toolName: 'fs_apply_patch',
    schemaSummary: '{ "path": string, "dry_run": boolean, "line": integer }',
    schemaJson: `{
  "type": "object",
  "required": ["path", "dry_run", "line"],
  "additionalProperties": false,
  "properties": {
    "path": { "type": "string", "pattern": "^src/[a-z_]+\\.rs$" },
    "dry_run": { "type": "boolean" },
    "line": { "type": "integer", "minimum": 1 }
  }
}`,
    steps: [
      {
        stepIndex: 0,
        fsmState: 'S0_ROOT_OPEN',
        expectedRule: 'Must emit "{" immediately (blocks conversational preamble or markdown fences)',
        chosenValidToken: '{',
        hallucinatedRawWinner: '```json',
        candidates: [
          { token: '```json', rawLogit: 9.42, fsmAllowed: false, reason: 'Markdown fence violates JSON root' },
          { token: 'Sure,', rawLogit: 8.15, fsmAllowed: false, reason: 'Prose preamble disallowed by FSM' },
          { token: '{', rawLogit: 7.88, fsmAllowed: true, reason: 'Valid JSON object start' },
          { token: '[', rawLogit: 2.11, fsmAllowed: false, reason: 'Root schema expects object, not array' },
          { token: '\\n', rawLogit: 1.94, fsmAllowed: true, reason: 'Optional leading whitespace' },
        ],
      },
      {
        stepIndex: 1,
        fsmState: 'S1_KEY_PATH',
        expectedRule: 'Required key "path" must appear next',
        chosenValidToken: '"path":',
        hallucinatedRawWinner: '"file_path":',
        candidates: [
          { token: '"file_path":', rawLogit: 8.71, fsmAllowed: false, reason: 'Hallucinated key not in schema' },
          { token: '"path":', rawLogit: 8.34, fsmAllowed: true, reason: 'Exact required property match' },
          { token: 'path:', rawLogit: 5.02, fsmAllowed: false, reason: 'Unquoted JS object key invalid JSON' },
          { token: '"target":', rawLogit: 4.19, fsmAllowed: false, reason: 'additionalProperties: false' },
        ],
      },
      {
        stepIndex: 2,
        fsmState: 'S2_VAL_PATH_REGEX',
        expectedRule: 'String matching regex ^src/[a-z_]+\\.rs$',
        chosenValidToken: '"src/kv_cache.rs"',
        hallucinatedRawWinner: '"/etc/passwd"',
        candidates: [
          { token: '"/etc/passwd"', rawLogit: 7.95, fsmAllowed: false, reason: 'Fails ^src/ regex constraint' },
          { token: '"src/kv_cache.rs"', rawLogit: 7.62, fsmAllowed: true, reason: 'Matches strict workspace regex' },
          { token: '"src/main.rs"', rawLogit: 6.41, fsmAllowed: true, reason: 'Matches strict workspace regex' },
          { token: 'null', rawLogit: 3.18, fsmAllowed: false, reason: 'Type mismatch: expected string' },
        ],
      },
      {
        stepIndex: 3,
        fsmState: 'S3_KEY_DRY_RUN',
        expectedRule: 'Comma separator + required key "dry_run" with boolean value',
        chosenValidToken: ',"dry_run":true',
        hallucinatedRawWinner: ',"dry_run":"yes"',
        candidates: [
          { token: ',"dry_run":"yes"', rawLogit: 8.44, fsmAllowed: false, reason: 'String "yes" invalid for boolean' },
          { token: ',"dry_run":true', rawLogit: 8.09, fsmAllowed: true, reason: 'Valid boolean literal true' },
          { token: ',"dry_run":false', rawLogit: 6.87, fsmAllowed: true, reason: 'Valid boolean literal false' },
          { token: ',"dry_run":1', rawLogit: 4.55, fsmAllowed: false, reason: 'Integer 1 invalid for JSON boolean' },
        ],
      },
      {
        stepIndex: 4,
        fsmState: 'S4_KEY_LINE_CLOSE',
        expectedRule: 'Required integer "line" >= 1 followed by "}" (blocks trailing comma)',
        chosenValidToken: ',"line":42}',
        hallucinatedRawWinner: ',"line":42,}',
        candidates: [
          { token: ',"line":42,}', rawLogit: 7.91, fsmAllowed: false, reason: 'Trailing comma breaks JSON.parse' },
          { token: ',"line":42}', rawLogit: 7.73, fsmAllowed: true, reason: 'Valid integer + closing brace' },
          { token: ',"line":"42"}', rawLogit: 6.12, fsmAllowed: false, reason: 'Stringified int violates integer type' },
          { token: ',"line":0}', rawLogit: 3.45, fsmAllowed: false, reason: 'Violates minimum: 1 constraint' },
        ],
      },
    ],
  },
  {
    id: 'rg-search',
    name: 'Codebase Ripgrep Search Tool',
    toolName: 'rg_search',
    schemaSummary: '{ "query": string, "max_results": integer (1..50) }',
    schemaJson: `{
  "type": "object",
  "required": ["query", "max_results"],
  "additionalProperties": false,
  "properties": {
    "query": { "type": "string", "minLength": 2 },
    "max_results": { "type": "integer", "minimum": 1, "maximum": 50 }
  }
}`,
    steps: [
      {
        stepIndex: 0,
        fsmState: 'S0_ROOT_OPEN',
        expectedRule: 'Must emit JSON object opening "{"',
        chosenValidToken: '{',
        hallucinatedRawWinner: 'Calling rg_search:',
        candidates: [
          { token: 'Calling rg_search:', rawLogit: 8.95, fsmAllowed: false, reason: 'Unstructured commentary blocked' },
          { token: '{', rawLogit: 8.12, fsmAllowed: true, reason: 'Valid JSON root' },
          { token: '```', rawLogit: 6.45, fsmAllowed: false, reason: 'Markdown fence blocked' },
        ],
      },
      {
        stepIndex: 1,
        fsmState: 'S1_KEY_QUERY',
        expectedRule: 'Emit required property "query" with non-empty string',
        chosenValidToken: '"query":"PagedAttention"',
        hallucinatedRawWinner: '"pattern":"PagedAttention"',
        candidates: [
          { token: '"pattern":"PagedAttention"', rawLogit: 9.04, fsmAllowed: false, reason: 'Wrong parameter name ("pattern" vs "query")' },
          { token: '"query":"PagedAttention"', rawLogit: 8.21, fsmAllowed: true, reason: 'Matches schema property "query"' },
          { token: '"query":""', rawLogit: 2.91, fsmAllowed: false, reason: 'Violates minLength: 2' },
        ],
      },
      {
        stepIndex: 2,
        fsmState: 'S2_KEY_MAX_CLOSE',
        expectedRule: 'Emit integer "max_results" in [1..50] and close object',
        chosenValidToken: ',"max_results":25}',
        hallucinatedRawWinner: ',"max_results":500}',
        candidates: [
          { token: ',"max_results":500}', rawLogit: 8.38, fsmAllowed: false, reason: 'Exceeds maximum: 50 (prevents context overflow)' },
          { token: ',"max_results":25}', rawLogit: 7.94, fsmAllowed: true, reason: 'Valid bounded integer + closing brace' },
          { token: ',"max_results":10}', rawLogit: 7.41, fsmAllowed: true, reason: 'Valid bounded integer + closing brace' },
        ],
      },
    ],
  },
];

export type ChatTemplateFamily = 'llama3' | 'chatml' | 'stackzero';

export interface RenderedTemplateToken {
  text: string;
  tokenId: number;
  kind: 'special-atomic' | 'special-broken' | 'text';
  isStopToken: boolean;
}

export interface ChatTemplateAudit {
  family: ChatTemplateFamily;
  tokens: RenderedTemplateToken[];
  stopTokenIds: number[];
  hasAtomicBreakage: boolean;
  hasMissingStopId: boolean;
  diagnostic: string;
}

export function auditChatTemplate(
  family: ChatTemplateFamily,
  systemPrompt: string,
  userPrompt: string,
  simulateBrokenSpecialSplit: boolean,
  simulateMissingEotStop: boolean
): ChatTemplateAudit {
  const templates: Record<
    ChatTemplateFamily,
    {
      bos: { text: string; id: number };
      roleStart: { text: string; id: number };
      roleEnd: { text: string; id: number };
      eot: { text: string; id: number };
      eos: { text: string; id: number };
    }
  > = {
    llama3: {
      bos: { text: '<|begin_of_text|>', id: 128000 },
      roleStart: { text: '<|start_header_id|>', id: 128006 },
      roleEnd: { text: '<|end_header_id|>', id: 128007 },
      eot: { text: '<|eot_id|>', id: 128009 },
      eos: { text: '<|end_of_text|>', id: 128001 },
    },
    chatml: {
      bos: { text: '<|im_start|>', id: 151644 },
      roleStart: { text: '<|im_start|>', id: 151644 },
      roleEnd: { text: '\\n', id: 198 },
      eot: { text: '<|im_end|>', id: 151645 },
      eos: { text: '<|endoftext|>', id: 151643 },
    },
    stackzero: {
      bos: { text: '<|bos|>', id: 1 },
      roleStart: { text: '<|role|>', id: 4 },
      roleEnd: { text: '<|body|>', id: 5 },
      eot: { text: '<|turn_end|>', id: 6 },
      eos: { text: '<|eos|>', id: 2 },
    },
  };

  const t = templates[family];
  const stopTokenIds = simulateMissingEotStop ? [t.eos.id] : [t.eos.id, t.eot.id];
  const tokens: RenderedTemplateToken[] = [];

  const pushSpecial = (sp: { text: string; id: number }, isTurnEnd = false) => {
    if (simulateBrokenSpecialSplit && sp.text.startsWith('<|')) {
      // Simulate naive tokenizer splitting special control string into plain ASCII subtokens!
      const parts = ['<|', sp.text.slice(2, -2), '|>'];
      parts.forEach((p, idx) => {
        tokens.push({
          text: p,
          tokenId: 400 + idx * 71 + p.length,
          kind: 'special-broken',
          isStopToken: false,
        });
      });
    } else {
      tokens.push({
        text: sp.text,
        tokenId: sp.id,
        kind: 'special-atomic',
        isStopToken: isTurnEnd && stopTokenIds.includes(sp.id),
      });
    }
  };

  const pushText = (txt: string) => {
    const trimmed = txt.trim() || '(empty)';
    tokens.push({
      text: trimmed,
      tokenId: 2048 + trimmed.length * 13,
      kind: 'text',
      isStopToken: false,
    });
  };

  if (family !== 'chatml') {
    pushSpecial(t.bos);
  }
  pushSpecial(t.roleStart);
  pushText('system');
  pushSpecial(t.roleEnd);
  pushText(systemPrompt);
  pushSpecial(t.eot, true);

  pushSpecial(t.roleStart);
  pushText('user');
  pushSpecial(t.roleEnd);
  pushText(userPrompt);
  pushSpecial(t.eot, true);

  pushSpecial(t.roleStart);
  pushText('assistant');
  pushSpecial(t.roleEnd);

  let diagnostic =
    'All role delimiters map to single atomic special token IDs and both EOS + EOT IDs are registered in stop_token_ids.';
  if (simulateBrokenSpecialSplit && simulateMissingEotStop) {
    diagnostic =
      'CRITICAL DESYNC: Special delimiters split into raw ASCII subtokens AND turn-end ID is missing from stop_token_ids. The model will ignore system boundaries and loop infinitely.';
  } else if (simulateBrokenSpecialSplit) {
    diagnostic =
      'BROKEN SPECIAL ENCODING: Tokenizer split control tags into plain text pieces instead of single atomic IDs. Pass add_special_tokens=False / split_special_tokens=False in your universal loader.';
  } else if (simulateMissingEotStop) {
    diagnostic =
      `INFINITE LOOP RISK: Server only stops on ${t.eos.text} (${t.eos.id}) and ignores ${t.eot.text} (${t.eot.id}). Assistant will hallucinate the next user turn instead of halting.`;
  }

  return {
    family,
    tokens,
    stopTokenIds,
    hasAtomicBreakage: simulateBrokenSpecialSplit,
    hasMissingStopId: simulateMissingEotStop,
    diagnostic,
  };
}
