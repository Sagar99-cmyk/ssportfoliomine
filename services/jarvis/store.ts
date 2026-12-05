import crypto from 'crypto';
import { query } from '../../database/connection';
import type { KnowledgeSource } from '../ai/knowledge';

export type JarvisRole = 'user' | 'assistant' | 'admin' | 'system';

export interface JarvisStoredMessage {
  id: number;
  sessionKey: string;
  role: JarvisRole;
  content: string;
  sources: KnowledgeSource[];
  provider: string | null;
  model: string | null;
  createdAt: string;
}

export interface JarvisSessionSummary {
  sessionKey: string;
  visitorLabel: string;
  languageCode: string;
  messageCount: number;
  adminUnread: number;
  lastMessageAt: string | null;
  preview: string;
  mode: string;
}

export interface SessionMeta {
  languageCode?: string;
  userAgent?: string;
  ip?: string;
}

const SESSION_KEY_PATTERN = /^[A-Za-z0-9_-]{12,96}$/;

export function isValidSessionKey(value: unknown): value is string {
  return typeof value === 'string' && SESSION_KEY_PATTERN.test(value);
}

export function createSessionKey(): string {
  return `visitor-${crypto.randomBytes(12).toString('hex')}`;
}

function hashIp(ip?: string): string | null {
  if (!ip) return null;
  return crypto.createHash('sha256').update(`${ip}:jarvis`).digest('hex');
}

function labelForSession(sessionKey: string): string {
  const suffix = sessionKey.replace(/[^A-Za-z0-9]/g, '').slice(-4).toUpperCase();
  return `Visitor ${suffix || '0000'}`;
}

function toIso(value: any): string {
  if (!value) return new Date().toISOString();
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
}

function parseSources(value: any): KnowledgeSource[] {
  if (!value) return [];
  if (Array.isArray(value)) return value.filter((item) => item && item.title && item.url);
  try {
    const parsed = JSON.parse(String(value));
    return Array.isArray(parsed) ? parsed.filter((item) => item && item.title && item.url) : [];
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// In-memory fallback keeps the live chat usable when MySQL is unreachable.
// It is intentionally bounded: production reads/writes go to MySQL.
// ---------------------------------------------------------------------------
const memoryMessages = new Map<string, JarvisStoredMessage[]>();
const memoryMeta = new Map<string, { meta: SessionMeta; unread: number; lastAt: string }>();
let memoryMessageId = 0;

function memoryAppend(message: Omit<JarvisStoredMessage, 'id' | 'createdAt'>): JarvisStoredMessage {
  const stored: JarvisStoredMessage = {
    ...message,
    id: ++memoryMessageId,
    createdAt: new Date().toISOString(),
  };
  const list = memoryMessages.get(message.sessionKey) || [];
  list.push(stored);
  if (list.length > 200) list.splice(0, list.length - 200);
  memoryMessages.set(message.sessionKey, list);
  return stored;
}

export async function ensureJarvisSession(sessionKey: string, meta: SessionMeta = {}): Promise<void> {
  if (!isValidSessionKey(sessionKey)) throw new Error('Invalid session key.');
  const userAgent = (meta.userAgent || '').slice(0, 380) || null;
  const ipHash = hashIp(meta.ip);
  const languageCode = (meta.languageCode || 'en-IN').slice(0, 16);

  try {
    await query(
      `INSERT INTO jarvis_sessions (session_key, visitor_label, ip_hash, user_agent, language_code, last_message_at)
       VALUES (?,?,?,?,?, NOW())
       ON DUPLICATE KEY UPDATE
         user_agent = VALUES(user_agent),
         language_code = VALUES(language_code),
         updated_at = CURRENT_TIMESTAMP`,
      [sessionKey, labelForSession(sessionKey), ipHash, userAgent, languageCode]
    );
  } catch {
    const entry = memoryMeta.get(sessionKey) || {
      meta: { languageCode, userAgent: userAgent || undefined },
      unread: 0,
      lastAt: new Date().toISOString(),
    };
    entry.meta = { ...entry.meta, languageCode, userAgent: userAgent || undefined };
    memoryMeta.set(sessionKey, entry);
  }
}

export async function appendJarvisMessage(input: {
  sessionKey: string;
  role: JarvisRole;
  content: string;
  sources?: KnowledgeSource[];
  provider?: string | null;
  model?: string | null;
  meta?: Record<string, unknown>;
}): Promise<JarvisStoredMessage> {
  const content = String(input.content || '').slice(0, 12000);
  const sources = Array.isArray(input.sources) ? input.sources : [];

  try {
    const result: any = await query(
      `INSERT INTO jarvis_messages (session_key, role, content, sources, provider, model, meta)
       VALUES (?,?,?,?,?,?,?)`,
      [
        input.sessionKey,
        input.role,
        content,
        sources.length ? JSON.stringify(sources) : null,
        input.provider || null,
        input.model || null,
        input.meta ? JSON.stringify(input.meta) : null,
      ]
    );

    if (input.role === 'user') {
      await query(
        `UPDATE jarvis_sessions
         SET message_count = message_count + 1,
             admin_unread = admin_unread + 1,
             last_message_at = NOW()
         WHERE session_key = ?`,
        [input.sessionKey]
      );
    } else {
      await query(
        `UPDATE jarvis_sessions
         SET message_count = message_count + 1,
             last_message_at = NOW()
         WHERE session_key = ?`,
        [input.sessionKey]
      );
    }

    return {
      id: Number(result?.insertId) || ++memoryMessageId,
      sessionKey: input.sessionKey,
      role: input.role,
      content,
      sources,
      provider: input.provider || null,
      model: input.model || null,
      createdAt: new Date().toISOString(),
    };
  } catch {
    return memoryAppend({
      sessionKey: input.sessionKey,
      role: input.role,
      content,
      sources,
      provider: input.provider || null,
      model: input.model || null,
    });
  }
}

export async function getJarvisHistory(sessionKey: string, limit = 12): Promise<JarvisStoredMessage[]> {
  try {
    const rows: any = await query(
      `SELECT id, session_key, role, content, sources, provider, model, created_at
       FROM jarvis_messages
       WHERE session_key = ? AND role IN ('user','assistant','admin')
       ORDER BY id DESC
       LIMIT ?`,
      [sessionKey, Math.max(1, Math.min(limit, 40))]
    );
    return (rows || [])
      .map((row: any) => ({
        id: Number(row.id),
        sessionKey: row.session_key,
        role: row.role as JarvisRole,
        content: String(row.content || ''),
        sources: parseSources(row.sources),
        provider: row.provider || null,
        model: row.model || null,
        createdAt: toIso(row.created_at),
      }))
      .reverse();
  } catch {
    return (memoryMessages.get(sessionKey) || []).slice(-limit);
  }
}

export async function listJarvisSessions(limit = 40): Promise<JarvisSessionSummary[]> {
  try {
    const rows: any = await query(
      `SELECT s.session_key, s.visitor_label, s.language_code, s.message_count, s.admin_unread,
              s.last_message_at, s.mode,
              (SELECT m.content FROM jarvis_messages m
                WHERE m.session_key = s.session_key
                ORDER BY m.id DESC LIMIT 1) AS preview
       FROM jarvis_sessions s
       ORDER BY COALESCE(s.last_message_at, s.created_at) DESC
       LIMIT ?`,
      [Math.max(1, Math.min(limit, 100))]
    );
    return (rows || []).map((row: any) => ({
      sessionKey: row.session_key,
      visitorLabel: row.visitor_label,
      languageCode: row.language_code,
      messageCount: Number(row.message_count) || 0,
      adminUnread: Number(row.admin_unread) || 0,
      lastMessageAt: row.last_message_at ? toIso(row.last_message_at) : null,
      preview: String(row.preview || '').slice(0, 180),
      mode: row.mode || 'ai',
    }));
  } catch {
    return [...memoryMeta.entries()]
      .map(([sessionKey, entry]) => {
        const messages = memoryMessages.get(sessionKey) || [];
        const last = messages[messages.length - 1];
        return {
          sessionKey,
          visitorLabel: labelForSession(sessionKey),
          languageCode: entry.meta.languageCode || 'en-IN',
          messageCount: messages.length,
          adminUnread: entry.unread,
          lastMessageAt: last?.createdAt || entry.lastAt,
          preview: (last?.content || '').slice(0, 180),
          mode: 'ai',
        };
      })
      .sort((a, b) => String(b.lastMessageAt).localeCompare(String(a.lastMessageAt)))
      .slice(0, limit);
  }
}

export async function getJarvisSessionMessages(sessionKey: string, limit = 200): Promise<JarvisStoredMessage[]> {
  try {
    const rows: any = await query(
      `SELECT id, session_key, role, content, sources, provider, model, created_at
       FROM jarvis_messages
       WHERE session_key = ?
       ORDER BY id ASC
       LIMIT ?`,
      [sessionKey, Math.max(1, Math.min(limit, 400))]
    );
    return (rows || []).map((row: any) => ({
      id: Number(row.id),
      sessionKey: row.session_key,
      role: row.role as JarvisRole,
      content: String(row.content || ''),
      sources: parseSources(row.sources),
      provider: row.provider || null,
      model: row.model || null,
      createdAt: toIso(row.created_at),
    }));
  } catch {
    return memoryMessages.get(sessionKey) || [];
  }
}

export async function markJarvisSessionRead(sessionKey: string): Promise<void> {
  try {
    await query('UPDATE jarvis_sessions SET admin_unread = 0 WHERE session_key = ?', [sessionKey]);
  } catch {
    const entry = memoryMeta.get(sessionKey);
    if (entry) entry.unread = 0;
  }
}

export async function countUnreadJarvisMessages(): Promise<number> {
  try {
    const rows: any = await query('SELECT COALESCE(SUM(admin_unread),0) AS total FROM jarvis_sessions');
    return Number(rows?.[0]?.total) || 0;
  } catch {
    let total = 0;
    for (const entry of memoryMeta.values()) total += entry.unread;
    return total;
  }
}
