import MemoryClient from 'mem0ai';
import { ensureAiTables } from '../../database/aiMigrations';
import { query } from '../../database/connection';

export interface VisitorMemoryRecord {
  id: string;
  userId: string;
  memoryType: 'preference' | 'context' | 'interest';
  source: string;
  content: string;
  consentGranted: boolean;
  expiresAt: string | null;
  createdAt: string;
}

const memoryStore = new Map<string, VisitorMemoryRecord>();
const userConsent = new Map<string, boolean>();
let mem0Client: MemoryClient | null = null;

function getMem0Client(): MemoryClient | null {
  const apiKey = process.env.MEM0_API_KEY?.trim();
  if (!apiKey || process.env.AI_MEMORY_ENABLED === 'false') return null;
  if (!mem0Client) {
    mem0Client = new MemoryClient({ apiKey });
  }
  return mem0Client;
}

export function setMemoryConsent(userId: string, granted: boolean): void {
  userConsent.set(userId, granted);
  if (!granted) {
    void clearUserMemories(userId);
  }
}

export function hasMemoryConsent(userId: string): boolean {
  if (process.env.AI_MEMORY_ENABLED === 'false') return false;
  return userConsent.get(userId) ?? true;
}

export async function addVisitorMemory(input: {
  userId: string;
  content: string;
  memoryType?: 'preference' | 'context' | 'interest';
  source?: string;
  ttlHours?: number;
}): Promise<VisitorMemoryRecord | null> {
  const userId = String(input.userId || '').trim();
  const content = String(input.content || '').trim();
  if (!userId || !content || !hasMemoryConsent(userId)) return null;

  const id = `mem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date();
  const ttlHours = input.ttlHours ?? 24 * 7; // default 7-day expiration
  const expiresAt = ttlHours > 0 ? new Date(now.getTime() + ttlHours * 3600 * 1000).toISOString() : null;

  const record: VisitorMemoryRecord = {
    id,
    userId,
    memoryType: input.memoryType || 'preference',
    source: input.source || 'conversation',
    content,
    consentGranted: true,
    expiresAt,
    createdAt: now.toISOString(),
  };

  memoryStore.set(id, record);

  const client = getMem0Client();
  if (client) {
    try {
      await client.add([{ role: 'user', content }], {
        user_id: userId,
        metadata: { memory_type: record.memoryType, source: record.source },
      });
    } catch {
      // non-fatal: local/MySQL store still preserves memory
    }
  }

  try {
    const mig = await ensureAiTables();
    if (mig.ok) {
      await query(
        `INSERT INTO ai_memories (id, user_id, memory_type, source, content, consent_granted, expires_at)
         VALUES (?, ?, ?, ?, ?, TRUE, ?)`,
        [record.id, record.userId, record.memoryType, record.source, record.content, expiresAt ? new Date(expiresAt) : null]
      );
    }
  } catch {
    // non-fatal
  }

  return record;
}

export async function searchVisitorMemories(
  userId: string,
  queryText: string,
  limit = 5
): Promise<VisitorMemoryRecord[]> {
  if (!userId || !hasMemoryConsent(userId)) return [];
  const nowMs = Date.now();
  const qWords = queryText.toLowerCase().split(/\W+/).filter((w) => w.length > 2);

  // Strict user isolation + expiration check
  const localMatches = Array.from(memoryStore.values())
    .filter((m) => m.userId === userId)
    .filter((m) => !m.expiresAt || new Date(m.expiresAt).getTime() > nowMs)
    .filter((m) => {
      if (qWords.length === 0) return true;
      const lower = m.content.toLowerCase();
      return qWords.some((w) => lower.includes(w));
    })
    .slice(0, limit);

  if (localMatches.length > 0) return localMatches;

  const client = getMem0Client();
  if (client) {
    try {
      const res: any = await client.search(queryText, { filters: { user_id: userId }, top_k: limit });
      const items = Array.isArray(res) ? res : res?.results || [];
      return items.slice(0, limit).map((item: any, idx: number) => ({
        id: String(item.id || `mem0_${idx}`),
        userId,
        memoryType: 'preference',
        source: 'mem0-cloud',
        content: String(item.memory || item.content || ''),
        consentGranted: true,
        expiresAt: null,
        createdAt: String(item.created_at || new Date().toISOString()),
      }));
    } catch {
      // ignore
    }
  }

  return [];
}

export async function listMemories(userId?: string): Promise<VisitorMemoryRecord[]> {
  const nowMs = Date.now();
  const all = Array.from(memoryStore.values()).filter(
    (m) => (!userId || m.userId === userId) && (!m.expiresAt || new Date(m.expiresAt).getTime() > nowMs)
  );
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function deleteMemory(id: string): Promise<boolean> {
  const existed = memoryStore.delete(id);
  try {
    const mig = await ensureAiTables();
    if (mig.ok) {
      await query(`DELETE FROM ai_memories WHERE id = ?`, [id]);
    }
  } catch {
    // non-fatal
  }
  return existed;
}

export async function clearUserMemories(userId: string): Promise<number> {
  let removed = 0;
  for (const [id, m] of memoryStore.entries()) {
    if (m.userId === userId) {
      memoryStore.delete(id);
      removed += 1;
    }
  }
  try {
    const mig = await ensureAiTables();
    if (mig.ok) {
      await query(`DELETE FROM ai_memories WHERE user_id = ?`, [userId]);
    }
  } catch {
    // non-fatal
  }
  return removed;
}
