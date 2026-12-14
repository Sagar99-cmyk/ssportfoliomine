import React, { useEffect, useState } from 'react';
import { RefreshCw, CheckCircle2, AlertTriangle, Database, Globe, Cpu, Layers, Clock } from 'lucide-react';
import type { SyncMonitorSnapshot } from '../../services/contentSyncService';

export const AdminSyncMonitor: React.FC = () => {
  const [snapshot, setSnapshot] = useState<SyncMonitorSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const fetchStatus = async () => {
    try {
      const res = await fetch('/api/sync/status');
      if (res.ok) {
        const data = await res.json();
        setSnapshot(data);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchStatus();
    const id = setInterval(fetchStatus, 5000);
    return () => clearInterval(id);
  }, []);

  const triggerSync = async () => {
    setSyncing(true);
    try {
      await fetch('/api/sync/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entityType: 'system', action: 'publish' }),
      });
      await fetchStatus();
    } finally {
      setSyncing(false);
    }
  };

  const retryJob = async (jobId: string) => {
    await fetch(`/api/sync/retry/${jobId}`, { method: 'POST' });
    await fetchStatus();
  };

  if (loading && !snapshot) {
    return (
      <div className="p-6 rounded-2xl border border-white/10 bg-white/5 text-sm text-slate-400">
        Loading synchronization monitor...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-bold text-white">Content Synchronization Monitor</h3>
          <p className="text-xs text-slate-400">
            Real-time outbox, RAG indexing, cache invalidation &amp; visitor client sync
          </p>
        </div>
        <button
          type="button"
          onClick={triggerSync}
          disabled={syncing}
          className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? 'Syncing...' : 'Publish & Sync Now'}
        </button>
      </div>

      {/* Status Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="p-3.5 rounded-xl border border-white/10 bg-white/5 space-y-1">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-cyan-400" /> Published Version
          </div>
          <div className="text-lg font-bold text-white">v{snapshot?.publishedVersion ?? 1}</div>
        </div>
        <div className="p-3.5 rounded-xl border border-white/10 bg-white/5 space-y-1">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5 text-emerald-400" /> Database
          </div>
          <div className="text-sm font-semibold text-emerald-400 uppercase">{snapshot?.databaseStatus ?? 'connected'}</div>
        </div>
        <div className="p-3.5 rounded-xl border border-white/10 bg-white/5 space-y-1">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-emerald-400" /> Public Frontend
          </div>
          <div className="text-sm font-semibold text-emerald-400 uppercase">{snapshot?.publicFrontendStatus ?? 'synced'}</div>
        </div>
        <div className="p-3.5 rounded-xl border border-white/10 bg-white/5 space-y-1">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-violet-400" /> RAG Indexing
          </div>
          <div className="text-sm font-semibold text-violet-300 uppercase">{snapshot?.ragIndexingStatus ?? 'indexed'}</div>
        </div>
        <div className="p-3.5 rounded-xl border border-white/10 bg-white/5 space-y-1">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-amber-400" /> Queue / Cache
          </div>
          <div className="text-sm font-semibold text-white">
            {snapshot?.queueDepth ?? 0} queued • {snapshot?.cacheInvalidationStatus ?? 'valid'}
          </div>
        </div>
      </div>

      {/* Failed Jobs */}
      {snapshot && snapshot.failedJobs.length > 0 && (
        <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 space-y-2">
          <div className="text-xs font-semibold text-rose-300 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" /> Failed / Dead-Letter Jobs ({snapshot.failedJobs.length})
          </div>
          {snapshot.failedJobs.map((job) => (
            <div key={job.id} className="flex items-center justify-between text-xs text-rose-200 bg-black/20 px-3 py-2 rounded-lg">
              <span>
                {job.entityType} ({job.action}) — {job.error || 'Unknown error'}
              </span>
              <button
                type="button"
                onClick={() => retryJob(job.id)}
                className="px-2.5 py-1 rounded bg-rose-500 hover:bg-rose-400 text-white font-semibold cursor-pointer"
              >
                Retry
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Event History */}
      <div className="p-4 rounded-xl border border-white/10 bg-white/5 space-y-3">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span className="font-semibold text-white">Recent Synchronization Events</span>
          <span>
            Last sync: {snapshot?.lastSuccessfulSync ? new Date(snapshot.lastSuccessfulSync).toLocaleTimeString() : 'Never'}
          </span>
        </div>
        {snapshot && snapshot.recentEvents.length > 0 ? (
          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {snapshot.recentEvents.map((ev) => (
              <div key={ev.id} className="flex items-center justify-between text-xs px-3 py-2 rounded-lg bg-black/20 border border-white/5">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-white font-medium">
                    v{ev.version} • {ev.entityType} ({ev.action})
                  </span>
                </div>
                <span className="text-[11px] font-mono text-slate-400">{ev.status}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500">No synchronization events recorded yet.</p>
        )}
      </div>
    </div>
  );
};
