import fs from 'fs';
import path from 'path';
import { checkDatabaseConnection } from './connection';

export type DbProvider = 'mysql' | 'supabase' | 'sqlite';

export interface DbProviderStatus {
  provider: DbProvider;
  available: boolean;
  latencyMs?: number;
  detail: string;
}

export interface DbFailoverSnapshot {
  activeProvider: DbProvider;
  priorityOrder: DbProvider[];
  providers: DbProviderStatus[];
  checkedAt: string;
}

const SQLITE_PATH = path.resolve(process.cwd(), 'data', 'portfolio.sqlite');

async function checkMysql(): Promise<DbProviderStatus> {
  const start = Date.now();
  try {
    const res = await checkDatabaseConnection();
    return {
      provider: 'mysql',
      available: res.connected,
      latencyMs: Date.now() - start,
      detail: res.connected ? `Connected (${res.database} ${res.version || ''})`.trim() : res.error || 'Disconnected',
    };
  } catch (err: any) {
    return { provider: 'mysql', available: false, latencyMs: Date.now() - start, detail: err?.message || 'Unavailable' };
  }
}

async function checkSupabase(): Promise<DbProviderStatus> {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
  const key =
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    '';
  if (!url || !key) {
    return { provider: 'supabase', available: false, detail: 'Missing SUPABASE_URL or key' };
  }
  const start = Date.now();
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    const headers: Record<string, string> = { apikey: key };
    if (!key.startsWith('sb_')) {
      headers.Authorization = `Bearer ${key}`;
    }
    const res = await fetch(`${url}/rest/v1/profile?select=id&limit=1`, {
      headers,
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    return {
      provider: 'supabase',
      available: res.ok,
      latencyMs: Date.now() - start,
      detail: res.ok ? 'Connected (Supabase REST/PostgreSQL)' : `HTTP ${res.status}`,
    };
  } catch (err: any) {
    return { provider: 'supabase', available: false, latencyMs: Date.now() - start, detail: err?.message || 'Unreachable' };
  }
}

function checkSqlite(): DbProviderStatus {
  const start = Date.now();
  try {
    const dir = path.dirname(SQLITE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(SQLITE_PATH)) fs.writeFileSync(SQLITE_PATH, '');
    return {
      provider: 'sqlite',
      available: true,
      latencyMs: Date.now() - start,
      detail: `Local SQLite ready (${path.basename(SQLITE_PATH)})`,
    };
  } catch (err: any) {
    return { provider: 'sqlite', available: false, detail: err?.message || 'Filesystem error' };
  }
}

let cachedSnapshot: DbFailoverSnapshot | null = null;
let cacheExpiresAt = 0;

/**
 * Evaluates MySQL -> Supabase -> SQLite in order and returns the first healthy provider.
 */
export async function getDbFailoverSnapshot(forceRefresh = false): Promise<DbFailoverSnapshot> {
  if (!forceRefresh && cachedSnapshot && Date.now() < cacheExpiresAt) {
    return cachedSnapshot;
  }

  const [mysqlStatus, supabaseStatus] = await Promise.all([checkMysql(), checkSupabase()]);
  const sqliteStatus = checkSqlite();
  const providers = [mysqlStatus, supabaseStatus, sqliteStatus];
  const active = providers.find((p) => p.available)?.provider || 'sqlite';

  cachedSnapshot = {
    activeProvider: active,
    priorityOrder: ['mysql', 'supabase', 'sqlite'],
    providers,
    checkedAt: new Date().toISOString(),
  };
  cacheExpiresAt = Date.now() + 20_000;
  return cachedSnapshot;
}

/**
 * Executes an operation against the primary provider and automatically fails over
 * to the next available backend if the primary throws a connection error.
 */
export async function executeWithDbFailover<T>(handlers: {
  mysql?: () => Promise<T>;
  supabase?: () => Promise<T>;
  sqlite: () => Promise<T>;
}): Promise<{ provider: DbProvider; data: T }> {
  const snapshot = await getDbFailoverSnapshot();
  const order: DbProvider[] = [
    snapshot.activeProvider,
    ...snapshot.priorityOrder.filter((p) => p !== snapshot.activeProvider),
  ];

  let lastError: unknown = null;
  for (const provider of order) {
    const fn = handlers[provider];
    if (!fn) continue;
    try {
      const data = await fn();
      return { provider, data };
    } catch (err) {
      lastError = err;
      cachedSnapshot = null; // invalidate cache on failure
    }
  }
  throw lastError || new Error('All database providers failed');
}
