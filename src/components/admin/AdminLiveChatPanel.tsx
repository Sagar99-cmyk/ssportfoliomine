import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Headphones, Loader2, MessageSquare, RefreshCw, Send, ShieldCheck, X } from 'lucide-react';
import { api } from '../../services/api';

interface AdminLiveChatPanelProps {
  isDark?: boolean;
  onClose: () => void;
}

interface LiveSession {
  sessionKey: string;
  visitorLabel: string;
  languageCode: string;
  messageCount: number;
  adminUnread: number;
  lastMessageAt: string | null;
  preview: string;
  mode: string;
}

interface LiveMessage {
  id: number;
  sessionKey: string;
  role: 'user' | 'assistant' | 'admin' | 'system';
  content: string;
  sources?: { title: string; url: string }[];
  createdAt: string;
}

function timeAgo(iso: string | null): string {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diff)) return '';
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

export const AdminLiveChatPanel: React.FC<AdminLiveChatPanelProps> = ({ isDark = true, onClose }) => {
  const base = api.getApiBaseUrl();
  const token = api.getAuthToken();

  const [sessions, setSessions] = useState<LiveSession[]>([]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [messages, setMessages] = useState<LiveMessage[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [reply, setReply] = useState('');
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedRef = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    selectedRef.current = selectedKey;
  }, [selectedKey]);

  const authHeaders = useMemo(
    () => ({
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    }),
    [token]
  );

  const loadSessions = useCallback(async () => {
    if (!token) {
      setError('Administrator token missing. Sign in again.');
      setLoadingSessions(false);
      return;
    }
    try {
      const res = await fetch(`${base}/admin/jarvis/sessions`, { headers: authHeaders });
      const json = await res.json();
      if (!res.ok || json?.success === false) throw new Error(json?.error || 'Could not load sessions.');
      const list: LiveSession[] = Array.isArray(json?.data?.sessions) ? json.data.sessions : [];
      setSessions(list);
      setError(null);
      setSelectedKey((current) => {
        if (current && list.some((session) => session.sessionKey === current)) return current;
        return list[0]?.sessionKey ?? null;
      });
    } catch (err: any) {
      setError(err?.message || 'Could not load live sessions.');
    } finally {
      setLoadingSessions(false);
    }
  }, [authHeaders, base, token]);

  const loadMessages = useCallback(
    async (sessionKey: string) => {
      if (!token) return;
      setLoadingMessages(true);
      try {
        const res = await fetch(`${base}/admin/jarvis/sessions/${encodeURIComponent(sessionKey)}/messages`, {
          headers: authHeaders,
        });
        const json = await res.json();
        if (!res.ok || json?.success === false) throw new Error(json?.error || 'Could not load transcript.');
        setMessages(Array.isArray(json?.data?.messages) ? json.data.messages : []);
        setSessions((prev) =>
          prev.map((session) => (session.sessionKey === sessionKey ? { ...session, adminUnread: 0 } : session))
        );
      } catch (err: any) {
        setError(err?.message || 'Could not load transcript.');
      } finally {
        setLoadingMessages(false);
      }
    },
    [authHeaders, base, token]
  );

  useEffect(() => {
    void loadSessions();
    const timer = window.setInterval(() => void loadSessions(), 20_000);
    return () => window.clearInterval(timer);
  }, [loadSessions]);

  useEffect(() => {
    if (selectedKey) void loadMessages(selectedKey);
    else setMessages([]);
  }, [loadMessages, selectedKey]);

  // Real-time admin bridge. EventSource cannot set headers, so the token is
  // passed as a query parameter and verified server-side.
  useEffect(() => {
    if (!token) return;
    let source: EventSource | null = null;
    try {
      source = new EventSource(`${base}/admin/jarvis/stream?token=${encodeURIComponent(token)}`);
      source.onopen = () => setConnected(true);
      source.onerror = () => setConnected(false);
      source.addEventListener('message', (event) => {
        try {
          const payload = JSON.parse((event as MessageEvent).data);
          const message: LiveMessage | undefined = payload?.message;
          if (!message?.sessionKey) return;
          setSessions((prev) => {
            const existing = prev.find((session) => session.sessionKey === message.sessionKey);
            const nextSession: LiveSession = {
              sessionKey: message.sessionKey,
              visitorLabel: existing?.visitorLabel || `Visitor ${message.sessionKey.slice(-4).toUpperCase()}`,
              languageCode: existing?.languageCode || 'en-IN',
              messageCount: (existing?.messageCount || 0) + 1,
              adminUnread:
                message.role === 'user' && selectedRef.current !== message.sessionKey
                  ? (existing?.adminUnread || 0) + 1
                  : existing?.adminUnread || 0,
              lastMessageAt: message.createdAt,
              preview: message.content.slice(0, 180),
              mode: existing?.mode || 'ai',
            };
            const rest = prev.filter((session) => session.sessionKey !== message.sessionKey);
            return [nextSession, ...rest];
          });
          if (selectedRef.current === message.sessionKey) {
            setMessages((prev) =>
              prev.some((item) => item.id === message.id && item.role === message.role) ? prev : [...prev, message]
            );
          }
        } catch {
          // Ignore malformed frames.
        }
      });
      source.addEventListener('session-updated', () => {
        void loadSessions();
        if (selectedRef.current) void loadMessages(selectedRef.current);
      });
    } catch {
      setConnected(false);
    }
    return () => {
      source?.close();
    };
  }, [base, loadMessages, loadSessions, token]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, loadingMessages]);

  const sendReply = useCallback(async () => {
    const text = reply.trim();
    if (!text || !selectedKey || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`${base}/admin/jarvis/sessions/${encodeURIComponent(selectedKey)}/reply`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ text }),
      });
      const json = await res.json();
      if (!res.ok || json?.success === false) throw new Error(json?.error || 'Could not deliver reply.');
      const message: LiveMessage | undefined = json?.data?.message;
      if (message) setMessages((prev) => [...prev, message]);
      setReply('');
    } catch (err: any) {
      setError(err?.message || 'Could not deliver reply.');
    } finally {
      setSending(false);
    }
  }, [authHeaders, base, reply, selectedKey, sending]);

  const totalUnread = sessions.reduce((sum, session) => sum + (session.adminUnread || 0), 0);
  const selected = sessions.find((session) => session.sessionKey === selectedKey) || null;

  const shell = isDark
    ? 'border-cyan-400/20 bg-slate-950/95 text-slate-100'
    : 'border-slate-300/70 bg-white/95 text-slate-800';
  const subtle = isDark ? 'text-slate-400' : 'text-slate-500';
  const panelBg = isDark ? 'bg-slate-900/60' : 'bg-slate-100/70';

  return (
    <div className={`absolute inset-0 z-50 flex flex-col rounded-3xl border backdrop-blur-2xl overflow-hidden ${shell}`}>
      <div className={`flex items-center justify-between gap-2 px-3.5 py-2.5 border-b ${isDark ? 'border-white/10' : 'border-slate-200'}`}>
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-emerald-400 to-cyan-500 flex items-center justify-center shrink-0">
            <Headphones className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold flex items-center gap-2">
              Live visitors
              {totalUnread > 0 && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-400/30">
                  {totalUnread}
                </span>
              )}
            </h3>
            <p className={`text-[10px] truncate ${subtle}`}>
              {connected ? 'Real-time bridge connected' : 'Polling (stream offline)'} · replies are sanitized server-side
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void loadSessions()}
            className={`w-8 h-8 rounded-lg border flex items-center justify-center ${isDark ? 'border-white/10 bg-white/5 text-slate-300' : 'border-slate-200 bg-white text-slate-600'}`}
            title="Refresh sessions"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className={`w-8 h-8 rounded-lg border flex items-center justify-center ${isDark ? 'border-white/10 bg-white/5 text-slate-300' : 'border-slate-200 bg-white text-slate-600'}`}
            title="Close live visitors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {error && (
        <div className="mx-3 mt-2 rounded-lg border border-rose-400/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-300">
          {error}
        </div>
      )}

      <div className="flex-1 flex min-h-0">
        {/* Session list */}
        <div className={`w-[38%] min-w-[128px] border-r overflow-y-auto ${isDark ? 'border-white/10' : 'border-slate-200'}`}>
          {loadingSessions ? (
            <div className={`p-3 text-[11px] flex items-center gap-2 ${subtle}`}>
              <Loader2 className="w-3 h-3 animate-spin" /> Loading…
            </div>
          ) : sessions.length === 0 ? (
            <div className={`p-3 text-[11px] ${subtle}`}>No visitor conversations yet.</div>
          ) : (
            sessions.map((session) => (
              <button
                key={session.sessionKey}
                type="button"
                onClick={() => setSelectedKey(session.sessionKey)}
                className={`w-full text-left px-2.5 py-2 border-b transition-colors ${
                  selectedKey === session.sessionKey
                    ? isDark
                      ? 'bg-cyan-500/10 border-cyan-400/20'
                      : 'bg-cyan-50 border-cyan-200'
                    : isDark
                      ? 'border-white/5 hover:bg-white/5'
                      : 'border-slate-100 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold truncate">{session.visitorLabel}</span>
                  {session.adminUnread > 0 && (
                    <span className="text-[9px] px-1 rounded-full bg-rose-500/20 text-rose-300 border border-rose-400/30">
                      {session.adminUnread}
                    </span>
                  )}
                </div>
                <p className={`text-[10px] truncate ${subtle}`}>{session.preview || 'No messages'}</p>
                <p className="text-[9px] font-mono text-slate-500">{timeAgo(session.lastMessageAt)}</p>
              </button>
            ))
          )}
        </div>

        {/* Transcript */}
        <div className="flex-1 flex flex-col min-w-0">
          <div className={`px-3 py-1.5 border-b flex items-center gap-2 text-[10px] ${isDark ? 'border-white/10' : 'border-slate-200'} ${subtle}`}>
            <MessageSquare className="w-3 h-3" />
            <span className="truncate">{selected ? `${selected.visitorLabel} · ${selected.languageCode}` : 'Select a conversation'}</span>
          </div>

          <div ref={scrollRef} className={`flex-1 overflow-y-auto px-3 py-3 space-y-2 ${panelBg}`}>
            {loadingMessages ? (
              <div className={`text-[11px] flex items-center gap-2 ${subtle}`}>
                <Loader2 className="w-3 h-3 animate-spin" /> Loading transcript…
              </div>
            ) : messages.length === 0 ? (
              <div className={`text-[11px] ${subtle}`}>Select a visitor session to read the conversation.</div>
            ) : (
              messages.map((message) => {
                const isVisitor = message.role === 'user';
                const isHuman = message.role === 'admin';
                return (
                  <div key={`${message.id}-${message.role}`} className={`flex ${isVisitor ? 'justify-start' : 'justify-end'}`}>
                    <div
                      className={`max-w-[88%] rounded-xl px-2.5 py-2 text-[11px] leading-relaxed whitespace-pre-wrap break-words border ${
                        isVisitor
                          ? isDark
                            ? 'bg-white/[0.04] border-white/10 text-slate-200'
                            : 'bg-white border-slate-200 text-slate-700'
                          : isHuman
                            ? 'bg-amber-400/10 border-amber-300/30 text-amber-100'
                            : isDark
                              ? 'bg-cyan-500/10 border-cyan-400/25 text-cyan-50'
                              : 'bg-cyan-50 border-cyan-200 text-cyan-900'
                      }`}
                    >
                      <p className="text-[9px] font-mono uppercase tracking-wider opacity-60 mb-0.5">
                        {isVisitor ? 'Visitor' : isHuman ? 'You (admin)' : 'JARVIS'}
                      </p>
                      {message.content}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className={`p-2 border-t space-y-1.5 ${isDark ? 'border-white/10' : 'border-slate-200'}`}>
            <div className={`flex items-center gap-1.5 text-[9px] ${subtle}`}>
              <ShieldCheck className="w-3 h-3 text-emerald-400" />
              API keys, credentials and internal config are stripped before delivery.
            </div>
            <div className="flex items-end gap-1.5">
              <textarea
                value={reply}
                onChange={(event) => setReply(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    void sendReply();
                  }
                }}
                rows={2}
                placeholder={selectedKey ? 'Reply as Sagar…' : 'Select a session first'}
                disabled={!selectedKey}
                className={`flex-1 resize-none rounded-lg px-2.5 py-1.5 text-[11px] border focus:outline-none ${
                  isDark
                    ? 'bg-[#060b14] border-white/10 text-slate-100 placeholder:text-slate-500 focus:border-cyan-400/40'
                    : 'bg-white border-slate-200 text-slate-800 placeholder:text-slate-400 focus:border-cyan-400'
                }`}
              />
              <button
                type="button"
                onClick={() => void sendReply()}
                disabled={!selectedKey || !reply.trim() || sending}
                className="w-9 h-9 rounded-lg bg-gradient-to-tr from-emerald-500 to-cyan-500 text-white flex items-center justify-center disabled:opacity-40"
                title="Send reply to visitor"
              >
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminLiveChatPanel;
