import { needsResearch } from './research';

export type VisitorIntent = 'portfolio' | 'smalltalk' | 'general' | 'live';

export interface KnowledgeSource {
  title: string;
  url: string;
  snippet: string;
}

interface CacheEntry {
  at: number;
  sources: KnowledgeSource[];
}

const CACHE_TTL_MS = 30 * 60 * 1000;
const CACHE_LIMIT = 200;
const cache = new Map<string, CacheEntry>();

const USER_AGENT =
  'JarvisPortfolioAssistant/1.0 (portfolio assistant; contact: sirroshan999@gmail.com)';

const PORTFOLIO_PATTERNS = [
  /\bsagar\b/i,
  /\bsingh\b/i,
  /\bportfolio\b/i,
  /\bresume\b|\bcv\b/i,
  /\bhire\b|\bhiring\b|\brecruit\w*\b|\binternship\b|\bavailable\b|\bavailability\b/i,
  /\b(your|his|her)\s+(profile|project|projects|skill|skills|education|achievement|achievements|experience|contact|background|bio|work|job|study|college|degree|stack)\b/i,
  /\babout\s+(you|sagar|him)\b/i,
  /\bpower\s*bi\b|\bdata\s*analytics\b/i,
];

const LIVE_PATTERNS =
  /\b(latest|breaking|current|currently|right now|today|tonight|yesterday|this week|this month|news|headlines|price|prices|stock|weather|forecast|score|scores|match|election|who won|release date|released|launch(?:ed)?|update(?:d)?|20(?:2[5-9]|3\d))\b/i;

const SMALLTALK_PATTERNS = [
  /^\s*(hi|hey|hello|yo|namaste|namaskar|good\s+(morning|afternoon|evening|night))\b/i,
  /^\s*(thanks|thank you|thx|ok|okay|cool|nice|great|awesome|perfect)\b/i,
  /^\s*(bye|goodbye|see you|later|good night)\b/i,
  /\bhow are you\b|\bhow'?s it going\b|\bwhat'?s up\b/i,
  /\bwho are you\b|\bwhat are you\b|\byour name\b|\bare you (?:a )?(?:bot|robot|human|ai)\b/i,
  /\bwhat can you do\b|\bhow can you help\b|\bwhat do you know\b/i,
  /\btell me a joke\b|\bmake me laugh\b/i,
  /\bgood (?:job|work)\b|\bwell done\b/i,
];

const QUESTION_PATTERNS =
  /^\s*(what|why|how|who|when|where|which|define|explain|describe|meaning|difference|compare|tell me about|is|are|can|does|do)\b/i;

export function classifyVisitorIntent(message: string): VisitorIntent {
  const text = String(message || '').trim();
  if (!text) return 'smalltalk';

  if (PORTFOLIO_PATTERNS.some((pattern) => pattern.test(text))) return 'portfolio';
  if (LIVE_PATTERNS.test(text) || needsResearch(text)) return 'live';
  if (SMALLTALK_PATTERNS.some((pattern) => pattern.test(text))) return 'smalltalk';
  if (QUESTION_PATTERNS.test(text) || text.endsWith('?')) return 'general';
  return 'general';
}

const FILLER_WORDS = new Set([
  'what', 'who', 'when', 'where', 'why', 'how', 'which', 'is', 'are', 'was', 'were', 'the', 'a', 'an',
  'of', 'in', 'on', 'for', 'to', 'do', 'does', 'did', 'can', 'could', 'would', 'should', 'please',
  'tell', 'me', 'about', 'explain', 'define', 'describe', 'meaning', 'difference', 'between', 'and',
  'give', 'some', 'any', 'information', 'info', 'your', 'you', 'i', 'we', 'there', 'it', 'that', 'this',
]);

function condenseQuery(message: string): string {
  const words = String(message || '')
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const kept = words.filter((word) => !FILLER_WORDS.has(word.toLowerCase()));
  const condensed = (kept.length ? kept : words).slice(0, 9).join(' ').trim();
  return condensed.slice(0, 160);
}

function languageHost(languageCode: string): string {
  const code = String(languageCode || '').toLowerCase();
  const supported: Record<string, string> = {
    'hi-in': 'hi',
    'bn-in': 'bn',
    'ta-in': 'ta',
    'te-in': 'te',
    'kn-in': 'kn',
    'gu-in': 'gu',
    'mr-in': 'mr',
    'pa-in': 'pa',
    'ml-in': 'ml',
    'od-in': 'or',
  };
  return supported[code] || 'en';
}

function stripHtml(input: string): string {
  return String(input || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function remember(key: string, sources: KnowledgeSource[]): void {
  if (cache.size >= CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, { at: Date.now(), sources });
}

/**
 * Free, key-less Wikipedia lookup using the Wikimedia REST API.
 * Returns an empty array instead of throwing so a failed lookup never blocks a reply.
 */
export async function lookupWikipedia(message: string, languageCode = 'en-IN'): Promise<KnowledgeSource[]> {
  const query = condenseQuery(message);
  if (!query) return [];

  const host = languageHost(languageCode);
  const cacheKey = `${host}:${query.toLowerCase()}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.sources;

  try {
    const searchUrl = `https://${host}.wikipedia.org/w/rest.php/v1/search/page?q=${encodeURIComponent(
      query
    )}&limit=3`;
    const searchRes = await fetch(searchUrl, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(9000),
    });
    if (!searchRes.ok) return [];
    const data: any = await searchRes.json();
    const pages: any[] = Array.isArray(data?.pages) ? data.pages : [];

    const sources: KnowledgeSource[] = [];
    for (const page of pages.slice(0, 2)) {
      const title = stripHtml(page?.title || page?.key || '');
      if (!title) continue;
      const url = `https://${host}.wikipedia.org/wiki/${encodeURIComponent(String(page.key || title).replace(/ /g, '_'))}`;
      let snippet = stripHtml(page?.description || page?.excerpt || '');

      // Fetch the plain-text summary for the strongest match so the model gets
      // real evidence rather than a search fragment.
      if (!sources.length) {
        try {
          const summaryRes = await fetch(
            `https://${host}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(String(page.key || title))}`,
            {
              headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
              signal: AbortSignal.timeout(9000),
            }
          );
          if (summaryRes.ok) {
            const summary: any = await summaryRes.json();
            const extract = stripHtml(summary?.extract || '');
            if (extract) snippet = extract.slice(0, 1200);
          }
        } catch {
          // Keep the search snippet.
        }
      }

      if (!snippet) continue;
      sources.push({ title, url, snippet });
    }

    remember(cacheKey, sources);
    return sources;
  } catch {
    return [];
  }
}

export function buildKnowledgeEvidence(sources: KnowledgeSource[]): string {
  if (!sources.length) return '';
  return sources
    .map((source, index) => `[${index + 1}] ${source.title}\nURL: ${source.url}\n${source.snippet.slice(0, 1400)}`)
    .join('\n\n');
}

export const JARVIS_IDENTITY = `You are JARVIS, the voice-first AI concierge embedded in Sagar Singh's data analytics portfolio.
You speak naturally, warmly and concisely. You are helpful, honest and never pretend to be human.
You can hold a normal conversation, explain general concepts and look up world facts, while representing Sagar's work truthfully.`;
