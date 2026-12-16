export interface SimulatedToken {
  text: string;
  id: number;
  bytes: number;
  isByteFallback: boolean;
}

export interface FertilityReport {
  mode: 'english-centric-32k' | 'balanced-multilingual-128k';
  tokens: SimulatedToken[];
  charCount: number;
  byteCount: number;
  wordCount: number;
  tokenCount: number;
  charsPerToken: number;
  tokensPerWord: number;
  bytesPerToken: number;
  byteFallbackCount: number;
  effective4kChars: number;
  status: 'Optimal' | 'Degraded' | 'Fertility Trap';
}

export interface TokenizerSample {
  id: string;
  label: string;
  language: string;
  text: string;
  note: string;
}

export const TOKENIZER_SAMPLES: TokenizerSample[] = [
  {
    id: 'en-sys',
    label: 'English Systems Prose',
    language: 'English (Latin)',
    text: 'Continuous batching admits incoming inference requests at every iteration step, eliminating head-of-line blocking while PagedAttention prevents KV cache memory fragmentation.',
    note: 'Baseline English averages ~3.8 to 4.3 characters per token under standard byte-level BPE.',
  },
  {
    id: 'bn-news',
    label: 'Bengali Technical Text',
    language: 'Bengali (Indic)',
    text: 'নিজস্ব ল্যাঙ্গুয়েজ মডেল তৈরি করতে হলে টোকেনাইজার, ট্রান্সফরমার আর্কিটেকচার এবং কেভি-ক্যাশ মেমরি ব্যবস্থাপনা সঠিকভাবে বুঝতে হয়।',
    note: 'Classic tokenizer-fertility trap: English-biased 32k BPE fragments UTF-8 Bengali bytes to ~1.3–1.5 chars/token.',
  },
  {
    id: 'code-rust',
    label: 'Rust KV Block Allocator',
    language: 'Rust Code',
    text: 'pub fn alloc_block(&mut self, seq_id: u64) -> Option<BlockId> { self.free_list.pop().map(|id| { self.ref_counts[id] = 1; id }) }',
    note: 'Indentation, punctuation, and camelCase/snake_case symbols require code-aware pre-tokenization merges.',
  },
  {
    id: 'ar-tech',
    label: 'Arabic Engineering Note',
    language: 'Arabic (RTL)',
    text: 'يتطلب بناء خادم استدلال فعال إدارة دقيقة لذاكرة التخزين المؤقت للمفاتيح والقيم لمنع نفاد ذاكرة البطاقة الرسومية.',
    note: '2-byte UTF-8 Arabic characters frequently fall back to raw byte merges in small vocabularies.',
  },
  {
    id: 'mcp-json',
    label: 'MCP JSON-RPC Frame',
    language: 'Structured JSON',
    text: '{"jsonrpc":"2.0","id":42,"method":"tools/call","params":{"name":"fs_read_range","arguments":{"path":"src/kv_cache.rs","start_line":1,"end_line":80}}}',
    note: 'Dense JSON keys and punctuation inflate token counts unless common structural tokens are merged.',
  },
];

// Common English & code subwords present in an English-centric 32k BPE vocabulary
const ENGLISH_COMMON_CHUNKS = new Set([
  'the', 'ing', 'tion', 'ment', 'and', 'for', 'with', 'from', 'that', 'this',
  'batch', 'cache', 'memory', 'token', 'model', 'request', 'step', 'block',
  'self', 'mut', 'pub', 'fn', 'let', 'return', 'option', 'some', 'none',
  'json', 'rpc', 'method', 'params', 'name', 'tools', 'call', 'path', 'line',
  'continuous', 'inference', 'iteration', 'prevent', 'system', 'while', 'every',
]);

function deterministicHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Deterministic educational byte-level BPE simulator illustrating how an
 * English-centric 32k vocabulary vs a balanced 128k multilingual vocabulary
 * tokenizes UTF-8 text and triggers the tokenizer-fertility trap.
 */
export function simulateTokenization(
  input: string,
  mode: 'english-centric-32k' | 'balanced-multilingual-128k'
): FertilityReport {
  const encoder = new TextEncoder();
  const totalBytes = encoder.encode(input).length;
  const charCount = Array.from(input).length;
  const words = input.trim().length === 0 ? [] : input.trim().split(/\s+/);
  const wordCount = Math.max(words.length, 1);

  const tokens: SimulatedToken[] = [];
  const vocabSize = mode === 'english-centric-32k' ? 32000 : 128000;

  // Pre-tokenize into ASCII words/whitespace/punctuation vs non-ASCII script runs
  const segments = input.match(/[A-Za-z]+|[0-9]+|\s+|[^\sA-Za-z0-9\x00-\x7F]+|[\x00-\x7F]/g) || [];

  for (const seg of segments) {
    const isAscii = /^[\x00-\x7F]+$/.test(seg);

    if (isAscii) {
      if (/^\s+$/.test(seg)) {
        // Whitespace merges better in larger code-aware vocab
        const chunkLen = mode === 'balanced-multilingual-128k' ? 4 : 2;
        for (let i = 0; i < seg.length; i += chunkLen) {
          const piece = seg.slice(i, i + chunkLen);
          tokens.push({
            text: piece,
            id: 256 + (deterministicHash(piece) % (vocabSize - 512)),
            bytes: piece.length,
            isByteFallback: false,
          });
        }
      } else if (/^[A-Za-z]+$/.test(seg)) {
        const lower = seg.toLowerCase();
        if (seg.length <= 5 || ENGLISH_COMMON_CHUNKS.has(lower)) {
          tokens.push({
            text: seg,
            id: 512 + (deterministicHash(seg) % (vocabSize - 1024)),
            bytes: seg.length,
            isByteFallback: false,
          });
        } else {
          // Split longer words into realistic 4-6 char subwords
          const subLen = mode === 'balanced-multilingual-128k' ? 6 : 5;
          for (let i = 0; i < seg.length; i += subLen) {
            const piece = seg.slice(i, i + subLen);
            tokens.push({
              text: piece,
              id: 512 + (deterministicHash(piece) % (vocabSize - 1024)),
              bytes: piece.length,
              isByteFallback: false,
            });
          }
        }
      } else if (/^[0-9]+$/.test(seg)) {
        const digitStep = mode === 'balanced-multilingual-128k' ? 3 : 2;
        for (let i = 0; i < seg.length; i += digitStep) {
          const piece = seg.slice(i, i + digitStep);
          tokens.push({
            text: piece,
            id: 300 + (deterministicHash(piece) % 4000),
            bytes: piece.length,
            isByteFallback: false,
          });
        }
      } else {
        // ASCII punctuation
        tokens.push({
          text: seg,
          id: seg.charCodeAt(0) + 256,
          bytes: 1,
          isByteFallback: false,
        });
      }
    } else {
      // Non-ASCII script run (e.g., Bengali 3-byte UTF-8, Arabic 2-byte UTF-8, CJK 3-byte)
      const chars = Array.from(seg);
      if (mode === 'english-centric-32k') {
        // English-centric 32k BPE suffers severe byte fallback on Indic/RTL/non-Latin scripts
        for (let i = 0; i < chars.length; i++) {
          const ch = chars[i];
          const chBytes = encoder.encode(ch);
          // 3-byte scripts (like Bengali U+0980..U+09FF) often split into 2 byte-level tokens per char (~1.4 chars/tok overall when including spaces)
          if (chBytes.length >= 3 && i % 3 !== 0) {
            tokens.push({
              text: `<0x${chBytes[0].toString(16).toUpperCase()}>`,
              id: chBytes[0],
              bytes: 1,
              isByteFallback: true,
            });
            tokens.push({
              text: `${ch}·b`,
              id: 256 + ((chBytes[1] * 17 + chBytes[2]) % 1800),
              bytes: chBytes.length - 1,
              isByteFallback: true,
            });
          } else {
            tokens.push({
              text: ch,
              id: 256 + (deterministicHash(ch) % 4000),
              bytes: chBytes.length,
              isByteFallback: chBytes.length >= 2 && i % 2 === 1,
            });
          }
        }
      } else {
        // Balanced multilingual 128k merges 2-3 character morphemes cleanly
        let idx = 0;
        while (idx < chars.length) {
          const step = chars.length - idx >= 3 ? 3 : chars.length - idx;
          const piece = chars.slice(idx, idx + step).join('');
          tokens.push({
            text: piece,
            id: 24000 + (deterministicHash(piece) % (vocabSize - 25000)),
            bytes: encoder.encode(piece).length,
            isByteFallback: false,
          });
          idx += step;
        }
      }
    }
  }

  const tokenCount = Math.max(tokens.length, 1);
  const charsPerToken = charCount / tokenCount;
  const tokensPerWord = tokenCount / wordCount;
  const bytesPerToken = totalBytes / tokenCount;
  const byteFallbackCount = tokens.filter((t) => t.isByteFallback).length;
  const effective4kChars = Math.round(4096 * charsPerToken);

  let status: FertilityReport['status'] = 'Optimal';
  if (charCount > 0) {
    if (charsPerToken < 2.0) {
      status = 'Fertility Trap';
    } else if (charsPerToken < 3.0) {
      status = 'Degraded';
    }
  }

  return {
    mode,
    tokens,
    charCount,
    byteCount: totalBytes,
    wordCount,
    tokenCount: tokens.length,
    charsPerToken,
    tokensPerWord,
    bytesPerToken,
    byteFallbackCount,
    effective4kChars,
    status,
  };
}
