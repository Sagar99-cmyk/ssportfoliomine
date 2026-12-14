export type SyncJobStatus = 'queued' | 'processing' | 'completed' | 'failed' | 'dead_letter';

export interface SyncOutboxEvent {
  id: string;
  entityType: 'profile' | 'resume' | 'project' | 'skill' | 'education' | 'achievement' | 'system';
  action: 'create' | 'update' | 'delete' | 'publish';
  entityId?: string;
  version: number;
  status: SyncJobStatus;
  attempts: number;
  maxAttempts: number;
  error?: string;
  createdAt: string;
  processedAt?: string;
}

export interface SyncMonitorSnapshot {
  publishedVersion: number;
  databaseStatus: 'connected' | 'degraded';
  publicFrontendStatus: 'synced' | 'updating';
  ragIndexingStatus: 'indexed' | 'reindexing' | 'error';
  cacheInvalidationStatus: 'valid' | 'invalidating';
  queueDepth: number;
  failedJobs: SyncOutboxEvent[];
  recentEvents: SyncOutboxEvent[];
  lastSuccessfulSync: string | null;
}

type SyncListener = (event: SyncOutboxEvent, snapshot: SyncMonitorSnapshot) => void;

class ContentSyncService {
  private publishedVersion = 1;
  private outbox: SyncOutboxEvent[] = [];
  private listeners = new Set<SyncListener>();
  private lastSuccessfulSync: string | null = new Date().toISOString();
  private ragStatus: 'indexed' | 'reindexing' | 'error' = 'indexed';
  private cacheStatus: 'valid' | 'invalidating' = 'valid';
  private processing = false;
  private dedupKeys = new Set<string>();

  subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): SyncMonitorSnapshot {
    const failedJobs = this.outbox.filter((e) => e.status === 'failed' || e.status === 'dead_letter');
    const queueDepth = this.outbox.filter((e) => e.status === 'queued' || e.status === 'processing').length;
    return {
      publishedVersion: this.publishedVersion,
      databaseStatus: 'connected',
      publicFrontendStatus: queueDepth > 0 ? 'updating' : 'synced',
      ragIndexingStatus: this.ragStatus,
      cacheInvalidationStatus: this.cacheStatus,
      queueDepth,
      failedJobs: failedJobs.slice(0, 20),
      recentEvents: this.outbox.slice(0, 30),
      lastSuccessfulSync: this.lastSuccessfulSync,
    };
  }

  enqueueChange(
    entityType: SyncOutboxEvent['entityType'],
    action: SyncOutboxEvent['action'],
    entityId?: string
  ): SyncOutboxEvent {
    const dedupKey = `${entityType}:${action}:${entityId || 'global'}:${Math.floor(Date.now() / 500)}`;
    if (this.dedupKeys.has(dedupKey)) {
      const existing = this.outbox.find((e) => e.entityType === entityType && e.action === action && e.entityId === entityId);
      if (existing) return existing;
    }
    this.dedupKeys.add(dedupKey);
    setTimeout(() => this.dedupKeys.delete(dedupKey), 1000);

    const event: SyncOutboxEvent = {
      id: `sync_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      entityType,
      action,
      entityId,
      version: this.publishedVersion + 1,
      status: 'queued',
      attempts: 0,
      maxAttempts: 3,
      createdAt: new Date().toISOString(),
    };

    this.outbox.unshift(event);
    if (this.outbox.length > 100) this.outbox.pop();

    void this.processQueue();
    return event;
  }

  retryJob(jobId: string): SyncOutboxEvent | null {
    const job = this.outbox.find((e) => e.id === jobId);
    if (!job) return null;
    job.status = 'queued';
    job.error = undefined;
    void this.processQueue();
    return job;
  }

  private async processQueue(): Promise<void> {
    if (this.processing) return;
    this.processing = true;

    try {
      while (true) {
        const next = this.outbox.find((e) => e.status === 'queued');
        if (!next) break;

        next.status = 'processing';
        next.attempts += 1;
        this.ragStatus = 'reindexing';
        this.cacheStatus = 'invalidating';

        try {
          // Simulate partial RAG re-index + cache invalidation
          await new Promise((r) => setTimeout(r, 120));
          this.publishedVersion = Math.max(this.publishedVersion, next.version);
          next.status = 'completed';
          next.processedAt = new Date().toISOString();
          this.lastSuccessfulSync = next.processedAt;
          this.ragStatus = 'indexed';
          this.cacheStatus = 'valid';

          const snapshot = this.getSnapshot();
          this.listeners.forEach((fn) => fn(next, snapshot));
        } catch (err: any) {
          next.error = err?.message || 'Sync worker error';
          if (next.attempts >= next.maxAttempts) {
            next.status = 'dead_letter';
            this.ragStatus = 'error';
          } else {
            next.status = 'failed';
          }
        }
      }
    } finally {
      this.processing = false;
    }
  }
}

export const contentSyncService = new ContentSyncService();
