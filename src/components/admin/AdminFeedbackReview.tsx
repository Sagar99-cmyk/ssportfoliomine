import React, { useEffect, useState } from 'react';
import { Check, X, ThumbsUp, ThumbsDown, RefreshCw, Sparkles } from 'lucide-react';
import type { ChatbotFeedbackItem, ApprovedKnowledgeEntry } from '../../services/chatbotFeedbackService';

export const AdminFeedbackReview: React.FC = () => {
  const [feedback, setFeedback] = useState<ChatbotFeedbackItem[]>([]);
  const [knowledge, setKnowledge] = useState<ApprovedKnowledgeEntry[]>([]);
  const [editedAnswers, setEditedAnswers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/chatbot/feedback');
      if (res.ok) {
        const data = await res.json();
        setFeedback(data.feedback || []);
        setKnowledge(data.approvedKnowledge || []);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleApprove = async (id: string) => {
    const editedAnswer = editedAnswers[id];
    const res = await fetch(`/api/admin/chatbot/feedback/${id}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ editedAnswer }),
    });
    if (res.ok) await loadData();
  };

  const handleReject = async (id: string) => {
    const res = await fetch(`/api/admin/chatbot/feedback/${id}/reject`, {
      method: 'POST',
    });
    if (res.ok) await loadData();
  };

  const pending = feedback.filter((f) => f.status === 'pending');

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-bold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-cyan-400" />
            Self-Learning Feedback Queue
          </h3>
          <p className="text-xs text-slate-400">
            Review visitor ratings and corrections before publishing to the live chatbot knowledge base
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="px-3 py-1.5 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Pending Queue */}
      <div className="space-y-3">
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Pending Review ({pending.length})
        </div>
        {pending.length === 0 ? (
          <div className="p-4 rounded-xl border border-white/10 bg-white/5 text-xs text-slate-400">
            No pending visitor feedback right now.
          </div>
        ) : (
          pending.map((item) => (
            <div key={item.id} className="p-4 rounded-xl border border-white/10 bg-white/5 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-white">Q: {item.userQuestion}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold flex items-center gap-1 ${
                    item.rating === 'helpful'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {item.rating === 'helpful' ? <ThumbsUp className="w-3 h-3" /> : <ThumbsDown className="w-3 h-3" />}
                  {item.rating}
                </span>
              </div>
              <div className="text-xs text-slate-300 bg-black/20 p-2.5 rounded-lg">
                <span className="text-slate-400">Bot Reply: </span>
                {item.botReply}
              </div>
              {item.correctionText && (
                <div className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/20 p-2.5 rounded-lg">
                  <span className="font-semibold">Visitor Suggestion: </span>
                  {item.correctionText}
                </div>
              )}
              <textarea
                rows={2}
                value={editedAnswers[item.id] ?? item.correctionText ?? item.botReply}
                onChange={(e) => setEditedAnswers((prev) => ({ ...prev, [item.id]: e.target.value }))}
                placeholder="Edit approved answer before publishing..."
                className="w-full rounded-lg bg-black/30 border border-white/10 p-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => handleReject(item.id)}
                  className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" /> Reject
                </button>
                <button
                  type="button"
                  onClick={() => handleApprove(item.id)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" /> Approve &amp; Sync
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Approved Knowledge Base */}
      <div className="space-y-2">
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Approved Knowledge ({knowledge.length})
        </div>
        {knowledge.length > 0 && (
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {knowledge.map((kb) => (
              <div key={kb.id} className="p-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5 text-xs space-y-1">
                <div className="font-semibold text-emerald-300">Q: {kb.question}</div>
                <div className="text-slate-300">A: {kb.answer}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
