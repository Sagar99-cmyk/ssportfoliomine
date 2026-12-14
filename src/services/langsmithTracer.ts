export interface LangSmithTraceRecord {
  id: string;
  sessionKey: string;
  userQuery: string;
  replyPreview: string;
  provider: string;
  model: string;
  intent: string;
  latencyMs: number;
  inputTokensEst: number;
  outputTokensEst: number;
  langsmithSynced: boolean;
  createdAt: string;
}

const LANGSMITH_ENDPOINT = (process.env.LANGCHAIN_ENDPOINT || 'https://api.smith.langchain.com').replace(/\/$/, '');
const LANGSMITH_PROJECT = process.env.LANGCHAIN_PROJECT || 'sagar-portfolio-jarvis';

const recentTraces: LangSmithTraceRecord[] = [];

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil((text || '').length / 4));
}

export function getLangSmithSnapshot() {
  const apiKeyConfigured = Boolean(process.env.LANGCHAIN_API_KEY || process.env.LANGSMITH_API_KEY);
  const totalRuns = recentTraces.length;
  const avgLatencyMs =
    totalRuns > 0 ? Math.round(recentTraces.reduce((sum, t) => sum + t.latencyMs, 0) / totalRuns) : 0;
  const totalTokensEst = recentTraces.reduce((sum, t) => sum + t.inputTokensEst + t.outputTokensEst, 0);

  return {
    enabled: apiKeyConfigured && process.env.LANGCHAIN_TRACING_V2 !== 'false',
    project: LANGSMITH_PROJECT,
    totalRuns,
    avgLatencyMs,
    totalTokensEst,
    traces: recentTraces.slice(0, 40),
  };
}

export async function recordLangSmithTrace(params: {
  sessionKey: string;
  userQuery: string;
  reply: string;
  provider: string;
  model: string;
  intent: string;
  startedAtMs: number;
}): Promise<LangSmithTraceRecord> {
  const latencyMs = Math.max(1, Date.now() - params.startedAtMs);
  const runId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const inputTokensEst = estimateTokens(params.userQuery);
  const outputTokensEst = estimateTokens(params.reply);
  const apiKey = process.env.LANGCHAIN_API_KEY || process.env.LANGSMITH_API_KEY || '';
  const tracingEnabled = Boolean(apiKey) && process.env.LANGCHAIN_TRACING_V2 !== 'false';

  let langsmithSynced = false;
  if (tracingEnabled) {
    try {
      const startTime = new Date(params.startedAtMs).toISOString();
      const endTime = new Date().toISOString();
      const res = await fetch(`${LANGSMITH_ENDPOINT}/runs`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
        },
        body: JSON.stringify({
          id: runId,
          name: 'jarvis_portfolio_chat',
          run_type: 'llm',
          session_name: LANGSMITH_PROJECT,
          start_time: startTime,
          end_time: endTime,
          inputs: {
            question: params.userQuery,
            sessionKey: params.sessionKey,
          },
          outputs: {
            reply: params.reply,
          },
          extra: {
            metadata: {
              provider: params.provider,
              model: params.model,
              intent: params.intent,
              latencyMs,
              inputTokensEst,
              outputTokensEst,
            },
          },
        }),
      });
      langsmithSynced = res.ok;
    } catch {
      langsmithSynced = false;
    }
  }

  const record: LangSmithTraceRecord = {
    id: runId,
    sessionKey: params.sessionKey,
    userQuery: params.userQuery,
    replyPreview: params.reply.slice(0, 180),
    provider: params.provider,
    model: params.model,
    intent: params.intent,
    latencyMs,
    inputTokensEst,
    outputTokensEst,
    langsmithSynced,
    createdAt: new Date().toISOString(),
  };

  recentTraces.unshift(record);
  if (recentTraces.length > 100) recentTraces.pop();
  return record;
}
