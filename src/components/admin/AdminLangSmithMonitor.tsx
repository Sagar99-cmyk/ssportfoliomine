import React, { useEffect, useState } from 'react';
import { Activity, Clock, Cpu, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import type { LangSmithTraceRecord } from '../../services/langsmithTracer';

interface LangSmithSnapshot {
  enabled: boolean;
  project: string;
  totalRuns: number;
  avgLatencyMs: number;
  totalTokensEst: number;
  traces: LangSmithTraceRecord[];
}

export const AdminLangSmithMonitor: React.FC = () => {
  const [data, setData] = useState<LangSmithSnapshot | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchTraces = async () => {
    try {
      const res = await fetch('/api/admin/langsmith/traces');
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchTraces();
    const id = setInterval(fetchTraces, 4000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-cyan-400" />
            LangSmith Live LLMOps Monitor
          </h3>
          <p className="text-xs text-slate-400">
            Real-time visitor query tracing, latency, token usage &amp; hallucination audit ({data?.project || 'sagar-portfolio-jarvis'})
          </p>
        </div>
        <button
          type="button"
          onClick={() => void fetchTraces()}
          className="px-3 py-1.5 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl border border-white/10 bg-white/5 space-y-1">
          <div className="text-[11px] text-slate-400">LangSmith Sync</div>
          <div className={`text-sm font-semibold flex items-center gap-1.5 ${data?.enabled ? 'text-emerald-400' : 'text-amber-300'}`}>
            {data?.enabled ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
            {data?.enabled ? 'ACTIVE' : 'KEY MISSING'}
          </div>
        </div>
        <div className="p-3.5 rounded-xl border border-white/10 bg-white/5 space-y-1">
          <div className="text-[11px] text-slate-400">Traced Runs</div>
          <div className="text-lg font-bold text-white">{data?.totalRuns ?? 0}</div>
        </div>
        <div className="p-3.5 rounded-xl border border-white/10 bg-white/5 space-y-1">
          <div className="text-[11px] text-slate-400 flex items-center gap-1">
            <Clock className="w-3 h-3 text-cyan-400" /> Avg Latency
          </div>
          <div className="text-lg font-bold text-white">{data?.avgLatencyMs ?? 0} ms</div>
        </div>
        <div className="p-3.5 rounded-xl border border-white/10 bg-white/5 space-y-1">
          <div className="text-[11px] text-slate-400 flex items-center gap-1">
            <Cpu className="w-3 h-3 text-violet-400" /> Est. Tokens
          </div>
          <div className="text-lg font-bold text-white">{data?.totalTokensEst ?? 0}</div>
        </div>
      </div>

      {/* Live Trace Feed */}
      <div className="p-4 rounded-xl border border-white/10 bg-white/5 space-y-2.5">
        <div className="text-xs font-semibold text-white">Recent Visitor Traces (Auto-refreshing every 4s)</div>
        {!data?.traces?.length ? (
          <p className="text-xs text-slate-400">No chat traces recorded yet. Ask JARVIS a question on the portfolio to see live traces.</p>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {data.traces.map((t) => (
              <div key={t.id} className="p-3 rounded-lg bg-black/25 border border-white/5 text-xs space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-white">Q: {t.userQuery}</span>
                  <span className="text-[10px] font-mono text-cyan-300">
                    {t.provider} · {t.model} · {t.latencyMs}ms · ~{t.inputTokensEst + t.outputTokensEst} tok
                  </span>
                </div>
                <div className="text-slate-300 line-clamp-2">A: {t.replyPreview}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
