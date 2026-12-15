import crypto from 'crypto';
import { Document, TextNode } from '@llamaindex/core/schema';
import { ensureAiTables } from '../../database/aiMigrations';
import { query } from '../../database/connection';
import * as profileService from '../../database/services/profileService';
import * as projectService from '../../database/services/projectService';
import * as skillService from '../../database/services/skillService';
import { FALLBACK_PROFILE, FALLBACK_PROJECTS, FALLBACK_SKILLS } from '../../database/fallbackData';
import { contentSyncService } from '../../src/services/contentSyncService';

export interface KnowledgeChunkRecord {
  id: string;
  documentId: string;
  title: string;
  entityType: string;
  chunkIndex: number;
  content: string;
  version: number;
  embedding: number[];
}

export interface KnowledgeSyncStatus {
  engine: 'llamaindex-core';
  lastSyncAt: string | null;
  documentCount: number;
  chunkCount: number;
  vectorBackend: 'supabase-pgvector' | 'in-memory';
  mysqlMigrated: boolean;
  syncing: boolean;
  lastError?: string;
}

const memoryChunks = new Map<string, KnowledgeChunkRecord>();
const documentVersions = new Map<string, { hash: string; version: number }>();
let lastSyncAt: string | null = null;
let lastError: string | undefined;
let mysqlMigrated = false;
let syncing = false;

function hashText(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);
}

function splitIntoChunks(text: string, maxChars = 550, overlap = 80): string[] {
  const clean = text.replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const chunks: string[] = [];
  let start = 0;
  while (start < clean.length) {
    const end = Math.min(clean.length, start + maxChars);
    chunks.push(clean.slice(start, end).trim());
    if (end >= clean.length) break;
    start = Math.max(start + 1, end - overlap);
  }
  return chunks;
}

async function generateEmbedding(text: string): Promise<number[]> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.EMBEDDING_MODEL || 'text-embedding-004';
  if (apiKey) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:embedContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: `models/${model}`,
            content: { parts: [{ text: text.slice(0, 2000) }] },
          }),
        }
      );
      if (res.ok) {
        const json = await res.json();
        const values = json?.embedding?.values;
        if (Array.isArray(values) && values.length > 0) return values;
      }
    } catch {
      // fall back to deterministic lightweight vector
    }
  }

  // Deterministic 64-dim fallback vector for offline/local keyword + cosine matching
  const vec = new Array<number>(64).fill(0);
  const words = text.toLowerCase().split(/\W+/).filter(Boolean);
  for (const w of words) {
    let h = 0;
    for (let i = 0; i < w.length; i++) h = (h * 31 + w.charCodeAt(i)) >>> 0;
    vec[h % 64] += 1;
  }
  const norm = Math.hypot(...vec) || 1;
  return vec.map((v) => v / norm);
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / ((Math.sqrt(na) * Math.sqrt(nb)) || 1);
}

async function upsertSupabaseVector(chunk: KnowledgeChunkRecord): Promise<boolean> {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !key) return false;

  try {
    // Only upsert 1536-dim vectors to pgvector column when dimensions match; otherwise store Q&A metadata
    const payload: Record<string, unknown> = {
      id: chunk.id,
      question: `${chunk.title} (${chunk.entityType})`,
      answer: chunk.content,
      approved_at: new Date().toISOString(),
    };
    if (chunk.embedding.length === 1536) {
      payload.embedding = chunk.embedding;
    }

    const res = await fetch(`${url}/rest/v1/chatbot_knowledge`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: key,
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function collectPortfolioDocuments(): Promise<Array<{ id: string; entityType: string; title: string; text: string }>> {
  const docs: Array<{ id: string; entityType: string; title: string; text: string }> = [];

  let profile: any = FALLBACK_PROFILE;
  let projects: any[] = FALLBACK_PROJECTS;
  let skills: any[] = FALLBACK_SKILLS;

  try {
    const p = await profileService.getProfile();
    if (p) profile = p;
  } catch {}
  try {
    const pr = await projectService.getAllProjects();
    if (Array.isArray(pr) && pr.length) projects = pr;
  } catch {}
  try {
    const sk = await skillService.getAllSkills();
    if (Array.isArray(sk) && sk.length) skills = sk;
  } catch {}

  docs.push({
    id: 'doc_profile_main',
    entityType: 'profile',
    title: `${profile.full_name || 'Sagar Singh'} Profile`,
    text: [
      `Name: ${profile.full_name || 'Sagar Singh'}`,
      `Headline: ${profile.headline || ''}`,
      `Location: ${profile.location || ''}`,
      `Intro: ${profile.intro || ''}`,
      `Bio: ${profile.bio || ''}`,
      `Email: ${profile.email || ''} | Phone: ${profile.phone || ''}`,
    ].join('\n'),
  });

  for (const proj of projects) {
    const id = `doc_project_${proj.id || hashText(proj.title || 'project')}`;
    docs.push({
      id,
      entityType: 'project',
      title: proj.title || 'Project',
      text: [
        `Project: ${proj.title}`,
        `Category: ${proj.category || ''}`,
        `Summary: ${proj.short_desc || proj.description || ''}`,
        `Technologies: ${Array.isArray(proj.technologies) ? proj.technologies.join(', ') : proj.technologies || ''}`,
      ].join('\n'),
    });
  }

  if (skills.length > 0) {
    docs.push({
      id: 'doc_skills_all',
      entityType: 'skill',
      title: 'Technical Skills',
      text: skills
        .map((s) => `${s.name} (${s.category || 'General'}${s.proficiency_level ? `, ${s.proficiency_level}` : ''})`)
        .join('\n'),
    });
  }

  return docs;
}

/**
 * Incrementally indexes changed portfolio documents using LlamaIndex schemas,
 * stores versioned chunks in MySQL, and syncs vectors to Supabase pgvector.
 */
export async function syncPortfolioKnowledge(force = false): Promise<{
  indexedDocuments: number;
  indexedChunks: number;
  skippedUnchanged: number;
  status: KnowledgeSyncStatus;
}> {
  if (syncing) {
    return { indexedDocuments: 0, indexedChunks: 0, skippedUnchanged: 0, status: getKnowledgeStatus() };
  }
  syncing = true;
  lastError = undefined;

  try {
    const mig = await ensureAiTables();
    mysqlMigrated = mig.ok;

    const rawDocs = await collectPortfolioDocuments();
    let indexedDocuments = 0;
    let indexedChunks = 0;
    let skippedUnchanged = 0;

    for (const item of rawDocs) {
      const contentHash = hashText(item.text);
      const prev = documentVersions.get(item.id);
      if (!force && prev && prev.hash === contentHash) {
        skippedUnchanged += 1;
        continue;
      }

      const nextVersion = (prev?.version || 0) + 1;
      documentVersions.set(item.id, { hash: contentHash, version: nextVersion });

      // Build LlamaIndex Document & TextNode chunks
      const llamaDoc = new Document({ text: item.text, id_: item.id, metadata: { title: item.title, entityType: item.entityType, version: nextVersion } });
      const parts = splitIntoChunks(llamaDoc.text);

      if (mysqlMigrated) {
        try {
          await query(
            `INSERT INTO ai_knowledge_documents (id, entity_type, entity_id, title, content_hash, version, status)
             VALUES (?, ?, ?, ?, ?, ?, 'indexed')
             ON DUPLICATE KEY UPDATE title = VALUES(title), content_hash = VALUES(content_hash), version = VALUES(version), status = 'indexed'`,
            [item.id, item.entityType, item.id, item.title, contentHash, nextVersion]
          );
          await query(`UPDATE ai_knowledge_chunks SET superseded = TRUE WHERE document_id = ?`, [item.id]);
        } catch {
          // continue in-memory even if MySQL write fails
        }
      }

      // Remove superseded chunks in memory for this document
      for (const [k, v] of memoryChunks.entries()) {
        if (v.documentId === item.id) memoryChunks.delete(k);
      }

      for (let i = 0; i < parts.length; i++) {
        const node = new TextNode({
          id_: `${item.id}_v${nextVersion}_c${i}`,
          text: parts[i],
          metadata: { documentId: item.id, title: item.title, chunkIndex: i, version: nextVersion },
        });
        const embedding = await generateEmbedding(node.text);
        const record: KnowledgeChunkRecord = {
          id: node.id_,
          documentId: item.id,
          title: item.title,
          entityType: item.entityType,
          chunkIndex: i,
          content: node.text,
          version: nextVersion,
          embedding,
        };
        memoryChunks.set(record.id, record);
        const syncedVec = await upsertSupabaseVector(record);

        if (mysqlMigrated) {
          try {
            await query(
              `INSERT INTO ai_knowledge_chunks (id, document_id, chunk_index, content, version, superseded, synced_to_vector)
               VALUES (?, ?, ?, ?, ?, FALSE, ?)
               ON DUPLICATE KEY UPDATE content = VALUES(content), superseded = FALSE, synced_to_vector = VALUES(synced_to_vector)`,
              [record.id, item.id, i, record.content, nextVersion, syncedVec]
            );
          } catch {
            // non-fatal
          }
        }
        indexedChunks += 1;
      }

      indexedDocuments += 1;
    }

    lastSyncAt = new Date().toISOString();
    contentSyncService.enqueueChange('system', 'publish', `rag_v${Date.now()}`);

    return {
      indexedDocuments,
      indexedChunks,
      skippedUnchanged,
      status: getKnowledgeStatus(),
    };
  } catch (err: any) {
    lastError = err?.message || 'Knowledge sync failed';
    throw err;
  } finally {
    syncing = false;
  }
}

export async function searchPortfolioKnowledge(queryText: string, topK = 4): Promise<Array<{
  id: string;
  title: string;
  entityType: string;
  content: string;
  score: number;
  version: number;
}>> {
  if (memoryChunks.size === 0) {
    await syncPortfolioKnowledge(false);
  }

  const qVec = await generateEmbedding(queryText);
  const qWords = queryText.toLowerCase().split(/\W+/).filter((w) => w.length > 2);

  const scored = Array.from(memoryChunks.values()).map((chunk) => {
    const vecScore = cosineSimilarity(qVec, chunk.embedding);
    const lower = chunk.content.toLowerCase();
    const kwHits = qWords.reduce((acc, w) => acc + (lower.includes(w) ? 1 : 0), 0);
    const kwBoost = qWords.length ? (kwHits / qWords.length) * 0.35 : 0;
    return {
      id: chunk.id,
      title: chunk.title,
      entityType: chunk.entityType,
      content: chunk.content,
      score: Number((vecScore + kwBoost).toFixed(4)),
      version: chunk.version,
    };
  });

  return scored.sort((a, b) => b.score - a.score).slice(0, topK);
}

export function getKnowledgeStatus(): KnowledgeSyncStatus {
  const hasSupabase = Boolean(
    (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL) &&
      (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)
  );
  return {
    engine: 'llamaindex-core',
    lastSyncAt,
    documentCount: documentVersions.size,
    chunkCount: memoryChunks.size,
    vectorBackend: hasSupabase ? 'supabase-pgvector' : 'in-memory',
    mysqlMigrated,
    syncing,
    lastError,
  };
}
