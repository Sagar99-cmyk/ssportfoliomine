import { query } from './connection';

let migrated = false;

/**
 * Non-destructive Phase 2+ AI tables migration.
 * Uses CREATE TABLE IF NOT EXISTS so existing portfolio data is never altered.
 */
export async function ensureAiTables(): Promise<{ ok: boolean; error?: string }> {
  if (migrated) return { ok: true };
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS ai_knowledge_documents (
        id VARCHAR(128) PRIMARY KEY,
        entity_type VARCHAR(64) NOT NULL,
        entity_id VARCHAR(128) NULL,
        title VARCHAR(255) NOT NULL,
        content_hash VARCHAR(64) NOT NULL,
        version INT NOT NULL DEFAULT 1,
        status VARCHAR(32) NOT NULL DEFAULT 'indexed',
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS ai_knowledge_chunks (
        id VARCHAR(160) PRIMARY KEY,
        document_id VARCHAR(128) NOT NULL,
        chunk_index INT NOT NULL,
        content TEXT NOT NULL,
        version INT NOT NULL DEFAULT 1,
        superseded BOOLEAN NOT NULL DEFAULT FALSE,
        synced_to_vector BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_doc_version (document_id, version, superseded)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS ai_sync_outbox (
        id VARCHAR(128) PRIMARY KEY,
        entity_type VARCHAR(64) NOT NULL,
        action VARCHAR(32) NOT NULL,
        entity_id VARCHAR(128) NULL,
        version INT NOT NULL DEFAULT 1,
        status VARCHAR(32) NOT NULL DEFAULT 'queued',
        attempts INT NOT NULL DEFAULT 0,
        last_error TEXT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        processed_at TIMESTAMP NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS ai_memories (
        id VARCHAR(128) PRIMARY KEY,
        user_id VARCHAR(128) NOT NULL,
        memory_type VARCHAR(64) NOT NULL DEFAULT 'preference',
        source VARCHAR(64) NOT NULL DEFAULT 'conversation',
        content TEXT NOT NULL,
        consent_granted BOOLEAN NOT NULL DEFAULT TRUE,
        expires_at TIMESTAMP NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_user_expires (user_id, expires_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    migrated = true;
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'MySQL AI table migration skipped' };
  }
}
