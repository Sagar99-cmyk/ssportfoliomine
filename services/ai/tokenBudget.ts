import type { VisitorIntent, KnowledgeSource } from './knowledge';
import type { ChatTurn } from './router';

/**
 * Token budget planner for the public JARVIS.
 *
 * Directly adapted from the "token-saving-mods" patterns:
 *  - effort-optimizer  → every prompt is classified into an effort (answer) level
 *  - input-router      → oversized portfolio context is compressed to the blocks
 *                        that actually match the question instead of being sent whole
 *  - handoff           → long histories are compacted to the last few exchanges
 *  - cache-clock       → short-lived reply cache for repeated questions
 *
 * The visitor-visible effect is the one that matters: short questions get short,
 * professional answers; complex questions still get the room they need.
 */

export type AnswerDepth = 'micro' | 'short' | 'standard' | 'deep';

export interface AnswerBudget {
  depth: AnswerDepth;
  maxTokens: number;
  temperature: number;
  /** Number of user↔assistant exchanges kept in context. */
  historyTurns: number;
  guidance: string;
}

const GREETING_ONLY =
  /^\s*(hi|hey|hello|hii|yo|sup|namaste|good\s+(morning|afternoon|evening)|thanks|thank you|thx|ok|okay|k|cool|nice|great|bye|goodbye|who are you|what can you do)\s*[!.,?]*\s*$/i;

const DEEP_HINTS =
  /\b(compare|contrast|difference between|step[- ]by[- ]step|in detail|explain why|how does|how do|walk me through|list all|every project|everything|architecture|end[- ]to[- ]end|deep dive|pros and cons)\b/i;

const isShortFactual = (text: string) => {
  const words = text.trim().split(/\s+/).length;
  return words <= 12 && /^(who|what|when|where|which|is|are|can|does|do|has|did)\b/i.test(text.trim());
};

export function planAnswer(message: string, intent: VisitorIntent): AnswerBudget {
  const text = String(message || '').trim();
  const words = text ? text.split(/\s+/).length : 0;

  // Greetings and acknowledgements never need a paragraph.
  if (GREETING_ONLY.test(text)) {
    return {
      depth: 'micro',
      maxTokens: 90,
      temperature: 0.5,
      historyTurns: 2,
      guidance:
        'Reply with one short sentence (max 25 words). No lists, no recap, no offer to "help further" unless asked.',
    };
  }

  if (intent === 'smalltalk') {
    return {
      depth: 'short',
      maxTokens: 150,
      temperature: 0.6,
      historyTurns: 2,
      guidance: 'Reply in one or two conversational sentences. Stay warm, stay brief.',
    };
  }

  if (intent === 'live') {
    return {
      depth: 'standard',
      maxTokens: 280,
      temperature: 0.3,
      historyTurns: 2,
      guidance:
        'Give the current fact first, then one line of context and the source marker. Max 4 sentences.',
    };
  }

  if (DEEP_HINTS.test(text) || words > 45) {
    return {
      depth: 'deep',
      maxTokens: 620,
      temperature: 0.35,
      historyTurns: 3,
      guidance:
        'Lead with the direct answer, then at most 5 compact bullets or 6 short sentences of detail. No preamble, no repetition.',
    };
  }

  if (intent === 'portfolio') {
    return {
      depth: isShortFactual(text) ? 'short' : 'standard',
      maxTokens: isShortFactual(text) ? 190 : 320,
      temperature: 0.4,
      historyTurns: 3,
      guidance: isShortFactual(text)
        ? 'Answer in 1-2 sentences using only VERIFIED PORTFOLIO DATA.'
        : 'Answer in 2-4 sentences with one concrete example from VERIFIED PORTFOLIO DATA. Never invent metrics, employers or dates.',
    };
  }

  // general
  return {
    depth: isShortFactual(text) ? 'short' : 'standard',
    maxTokens: isShortFactual(text) ? 200 : 340,
    temperature: 0.4,
    historyTurns: 2,
    guidance: isShortFactual(text)
      ? 'Answer in one or two sentences, plain language.'
      : 'Explain in 3-5 short sentences, then stop. Cite sources as [1], [2] when provided.',
  };
}

const collapse = (value: string) => String(value || '').replace(/\s+/g, ' ').trim();

/** Keep only the recent exchanges, with per-role character ceilings (handoff pattern). */
export function compactHistory(
  entries: { role: string; content: string }[],
  budget: AnswerBudget
): ChatTurn[] {
  const limit = Math.max(2, budget.historyTurns * 2);
  const tail = entries.slice(-limit);
  const turns: ChatTurn[] = [];

  for (const item of tail) {
    const role: ChatTurn['role'] = item.role === 'user' ? 'user' : 'assistant';
    const cap = role === 'user' ? 340 : 760;
    const text = collapse(item.content).slice(0, cap);
    if (!text) continue;
    const previous = turns[turns.length - 1];
    if (previous && previous.role === role && previous.content === text) continue;
    turns.push({ role, content: text });
  }

  return turns;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'what', 'who', 'how', 'why',
  'does', 'did', 'can', 'you', 'your', 'his', 'her', 'about', 'tell', 'show', 'give',
  'sagar', 'jarvis', 'please', 'would', 'could', 'should', 'there', 'their', 'have',
]);

function keywords(message: string): string[] {
  return Array.from(
    new Set(
      collapse(message)
        .toLowerCase()
        .replace(/[^a-z0-9\s+#./-]/g, ' ')
        .split(/\s+/)
        .filter((word) => word.length > 2 && !STOP_WORDS.has(word))
    )
  ).slice(0, 12);
}

/**
 * Compress oversized portfolio context to the blocks that match the question.
 * Falls back to the head of the document when nothing scores (input-router pattern).
 */
export function trimPortfolioContext(context: string, message: string, limit = 2600): string {
  const text = String(context || '').trim();
  if (text.length <= limit) return text;

  const blocks = text.split(/\n{2,}/).filter((block) => block.trim().length > 0);
  if (blocks.length <= 3) return text.slice(0, limit);

  const terms = keywords(message);
  const scored = blocks.map((block, index) => {
    const haystack = block.toLowerCase();
    const score = terms.reduce((total, term) => total + (haystack.includes(term) ? 1 : 0), 0);
    return { block, index, score };
  });

  const ranked = [...scored].sort((a, b) => b.score - a.score || a.index - b.index);
  const picked: typeof scored = [];
  let used = 0;

  for (const item of ranked) {
    const cost = item.block.length + 2;
    if (used + cost > limit) continue;
    picked.push(item);
    used += cost;
    if (used >= limit - 140) break;
  }

  if (!picked.length) return text.slice(0, limit);
  picked.sort((a, b) => a.index - b.index);
  return picked.map((item) => item.block).join('\n\n').slice(0, limit);
}

// ---------------------------------------------------------------------------
// Short-lived reply cache (cache-clock pattern)
// ---------------------------------------------------------------------------

export interface CachedReply {
  reply: string;
  sources: KnowledgeSource[];
  provider: string;
  model: string;
}

interface CacheEntry extends CachedReply {
  at: number;
}

const REPLY_TTL_MS = 5 * 60 * 1000;
const REPLY_CACHE_MAX = 120;
const replyCache = new Map<string, CacheEntry>();

export function replyCacheKey(sessionKey: string, message: string, languageCode: string): string {
  return `${sessionKey}|${languageCode}|${collapse(message).toLowerCase()}`;
}

export function readReplyCache(key: string): CachedReply | null {
  const entry = replyCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > REPLY_TTL_MS) {
    replyCache.delete(key);
    return null;
  }
  return { reply: entry.reply, sources: entry.sources, provider: entry.provider, model: entry.model };
}

export function writeReplyCache(key: string, value: CachedReply): void {
  if (replyCache.size >= REPLY_CACHE_MAX) {
    const oldest = replyCache.keys().next().value;
    if (oldest) replyCache.delete(oldest);
  }
  replyCache.set(key, { ...value, at: Date.now() });
}

export function clearReplyCache(): void {
  replyCache.clear();
}
