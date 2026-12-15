import React, { useEffect, useState } from 'react';
import {
  Database,
  RefreshCw,
  Brain,
  Trash2,
  Play,
  FileJson,
  Activity,
  Sparkles,
  Search,
} from 'lucide-react';
import { AdminSyncMonitor } from './AdminSyncMonitor';
import { AdminFeedbackReview } from './AdminFeedbackReview';
import { AdminLangSmithMonitor } from './AdminLangSmithMonitor';

type SubTab = 'knowledge' | 'memory' | 'feedback' | 'evals' | 'traces';

export const AdminAiManagement: React.FC = () => {
  const [tab, setTab] = useState<SubTab>('knowledge');
  const [knowledgeStatus, setKnowledgeStatus] = useState<any>(null);
  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [memories, setMemories] = useState<any[]>([]);
  const [evaluations, setEvaluations] = useState<any[]>([]);
  const [datasets, setDatasets] = useState<any[]>([]);
  const [modelsInfo, setModelsInfo] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const loadKnowledge = async () => {
    const res = await fetch('/api/ai/knowledge/status');
    if (res.ok) setKnowledgeStatus(await res.json());
  };

  const loadMemories = async () => {
    const res = await fetch('/api/admin/ai/memories');
    if (res.ok) {
      const json = await res.json();
      setMemories(json.memories || []);
    }
  };

  const loadEvalsAndDatasets = async () => {
    const [eRes, dRes, mRes] = await Promise.all([
      fetch('/api/admin/ai/evaluations'),
      fetch('/api/admin/ai/training/datasets'),
      fetch('/api/admin/ai/models'),
    ]);
    if (eRes.ok) setEvaluations((await eRes.json()).evaluations || []);
    if (dRes.ok) setDatasets((await dRes.json()).datasets || []);
    if (mRes.ok) setModelsInfo(await mRes.json());
  };

  useEffect(() => {
    void loadKnowledge();
    void loadMemories();
    void loadEvalsAndDatasets();
  }, []);

  const triggerKnowledgeSync = async () => {
    setBusy(true);
    try {
      await fetch('/api/ai/knowledge/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force: true }),
      });
      await loadKnowledge();
    } finally {
      setBusy(false);
    }
  };

  const runKnowledgeSearch = async () => {
    if (!searchQ.trim()) return;
    const res = await fetch(`/api/ai/knowledge/search?q=${encodeURIComponent(searchQ.trim())}&topK=4`);
    if (res.ok) setSearchResults((await res.json()).results || []);
  };

  const handleDeleteMemory = async (id: string) => {
    await fetch(`/api/admin/ai/memories/${id}`, { method: 'DELETE' });
    await loadMemories();
  };

  const handleRunEval = async () => {
    setBusy(true);
    try {
      await fetch('/api/admin/ai/evaluations/run', { method: 'POST' });
      await loadEvalsAndDatasets();
    } finally {
      setBusy(false);
    }
  };

  const handleCreateDataset = async () => {
    setBusy(true);
    try {
      await fetch('/api/admin/ai/training/datasets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      await loadEvalsAndDatasets();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-cyan-400" />
            AI Management Center
          </h2>
          <p className="text-xs text-slate-400">
            LlamaIndex RAG · Mem0 Memory · LangGraph Orchestration · Feedback · Evaluations · LLaMA-Factory Datasets
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'knowledge', label: 'Knowledge & Sync' },
              { id: 'memory', label: `Memory (${memories.length})` },
              { id: 'feedback', label: 'Feedback' },
              { id: 'evals', label: 'Evals & Datasets' },
              { id: 'traces', label: 'Traces & Models' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                tab === t.id
                  ? 'bg-cyan-600 border-cyan-500 text-white'
                  : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'knowledge' && (
        <div className="space-y-6">
          <div className="p-4 rounded-2xl border border-white/10 bg-white/5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 text-xs">
              <div className="font-semibold text-white flex items-center gap-1.5">
                <Database className="w-4 h-4 text-cyan-400" />
                LlamaIndex Knowledge Base ({knowledgeStatus?.vectorBackend || 'in-memory'})
              </div>
              <div className="text-slate-400">
                {knowledgeStatus?.documentCount ?? 0} documents · {knowledgeStatus?.chunkCount ?? 0} chunks · Last sync:{' '}
                {knowledgeStatus?.lastSyncAt ? new Date(knowledgeStatus.lastSyncAt).toLocaleTimeString() : 'Not synced yet'}
              </div>
            </div>
            <button
              type="button"
              onClick={triggerKnowledgeSync}
              disabled={busy}
              className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              Re-index Portfolio
            </button>
          </div>

          <div className="p-4 rounded-2xl border border-white/10 bg-white/5 space-y-3">
            <div className="text-xs font-semibold text-white">Test Vector Knowledge Search</div>
            <div className="flex gap-2">
              <input
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search indexed knowledge (e.g., Power BI, Python, PG Rental)..."
                className="flex-1 rounded-xl bg-black/30 border border-white/10 px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              />
              <button
                type="button"
                onClick={runKnowledgeSearch}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" /> Search
              </button>
            </div>
            {searchResults.length > 0 && (
              <div className="space-y-2">
                {searchResults.map((r) => (
                  <div key={r.id} className="p-3 rounded-xl bg-black/25 border border-white/5 text-xs space-y-1">
                    <div className="flex justify-between font-semibold text-cyan-300">
                      <span>{r.title}</span>
                      <span>score: {r.score}</span>
                    </div>
                    <div className="text-slate-300 whitespace-pre-wrap">{r.content}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <AdminSyncMonitor />
        </div>
      )}

      {tab === 'memory' && (
        <div className="p-4 rounded-2xl border border-white/10 bg-white/5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-sm font-bold text-white flex items-center gap-2">
              <Brain className="w-4 h-4 text-violet-400" />
              Mem0 Isolated Visitor Memories ({memories.length})
            </div>
            <button
              type="button"
              onClick={loadMemories}
              className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs cursor-pointer"
            >
              Refresh
            </button>
          </div>
          {memories.length === 0 ? (
            <p className="text-xs text-slate-400">No active visitor memories recorded yet.</p>
          ) : (
            <div className="space-y-2">
              {memories.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-3 p-3 rounded-xl bg-black/25 border border-white/5 text-xs">
                  <div>
                    <div className="font-semibold text-white">{m.content}</div>
                    <div className="text-[11px] text-slate-400">
                      user: {m.userId} · type: {m.memoryType} · expires: {m.expiresAt ? new Date(m.expiresAt).toLocaleDateString() : 'never'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteMemory(m.id)}
                    className="p-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 cursor-pointer"
                    title="Delete memory"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'feedback' && <AdminFeedbackReview />}

      {tab === 'evals' && (
        <div className="space-y-6">
          <div className="p-4 rounded-2xl border border-white/10 bg-white/5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-400" />
                Model Quality Evaluations ({evaluations.length})
              </div>
              <button
                type="button"
                onClick={handleRunEval}
                disabled={busy}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" /> Run Benchmark
              </button>
            </div>
            {evaluations.map((ev) => (
              <div key={ev.id} className="p-3 rounded-xl bg-black/25 border border-white/5 text-xs space-y-1">
                <div className="flex justify-between font-semibold text-white">
                  <span>
                    Passed {ev.passedCases}/{ev.totalCases} · Avg Score: {ev.avgScore}
                  </span>
                  <span className="text-cyan-300">{ev.avgLatencyMs} ms avg</span>
                </div>
              </div>
            ))}
          </div>

          <div className="p-4 rounded-2xl border border-white/10 bg-white/5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-white flex items-center gap-2">
                <FileJson className="w-4 h-4 text-amber-400" />
                LLaMA-Factory Training Datasets ({datasets.length})
              </div>
              <button
                type="button"
                onClick={handleCreateDataset}
                disabled={busy}
                className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Export Dataset Version
              </button>
            </div>
            {datasets.map((ds) => (
              <div key={ds.id} className="p-3 rounded-xl bg-black/25 border border-white/5 text-xs space-y-2">
                <div className="flex justify-between font-semibold text-amber-200">
                  <span>{ds.versionTag} ({ds.format})</span>
                  <span>{ds.exampleCount} verified examples</span>
                </div>
                <pre className="p-2 rounded bg-black/40 text-[10px] text-slate-300 overflow-x-auto max-h-32">{ds.jsonl}</pre>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'traces' && (
        <div className="space-y-6">
          {modelsInfo && (
            <div className="p-4 rounded-2xl border border-white/10 bg-white/5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <div className="text-slate-400">Primary Provider</div>
                <div className="font-semibold text-white uppercase">{modelsInfo.primaryProvider}</div>
              </div>
              <div>
                <div className="text-slate-400">Fallback Provider</div>
                <div className="font-semibold text-white uppercase">{modelsInfo.fallbackProvider}</div>
              </div>
              <div>
                <div className="text-slate-400">RAG / Memory</div>
                <div className="font-semibold text-emerald-400">
                  {modelsInfo.ragEnabled ? 'RAG ON' : 'RAG OFF'} · {modelsInfo.memoryEnabled ? 'MEM ON' : 'MEM OFF'}
                </div>
              </div>
              <div>
                <div className="text-slate-400">RAGFlow</div>
                <div className="font-semibold text-slate-300">Optional (External)</div>
              </div>
            </div>
          )}
          <AdminLangSmithMonitor />
        </div>
      )}
    </div>
  );
};
