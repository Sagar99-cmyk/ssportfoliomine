import { ensureAiTables } from '../../database/aiMigrations';
import { query } from '../../database/connection';
import { runJarvisLangGraph } from './langgraphWorkflow';
import { chatbotFeedbackService } from '../../src/services/chatbotFeedbackService';

export interface EvaluationRunResult {
  id: string;
  totalCases: number;
  passedCases: number;
  avgScore: number;
  avgLatencyMs: number;
  cases: Array<{
    question: string;
    expectedKeywords: string[];
    replyPreview: string;
    score: number;
    passed: boolean;
    latencyMs: number;
    provider: string;
  }>;
  createdAt: string;
}

export interface TrainingDatasetVersion {
  id: string;
  versionTag: string;
  exampleCount: number;
  format: 'llama-factory-messages';
  jsonl: string;
  createdAt: string;
}

const evaluationHistory: EvaluationRunResult[] = [];
const datasetVersions: TrainingDatasetVersion[] = [];

const BENCHMARK_CASES = [
  {
    question: 'What projects has Sagar built?',
    expectedKeywords: ['sales', 'power bi', 'pg rental'],
  },
  {
    question: 'What technical skills does Sagar have?',
    expectedKeywords: ['python', 'mysql', 'power bi'],
  },
  {
    question: 'How can I contact Sagar?',
    expectedKeywords: ['sirroshan999@gmail.com', '7892570634'],
  },
];

export async function runPortfolioEvaluation(): Promise<EvaluationRunResult> {
  const cases: EvaluationRunResult['cases'] = [];

  for (const item of BENCHMARK_CASES) {
    const start = Date.now();
    try {
      const out = await runJarvisLangGraph({
        sessionKey: `eval_${Date.now()}`,
        message: item.question,
        intent: 'portfolio',
        systemPrompt: 'You are JARVIS. Answer concisely and accurately using verified portfolio data.',
        historyTurns: [],
        maxTokens: 160,
        temperature: 0.2,
      });
      const latencyMs = Math.max(1, Date.now() - start);
      const lower = (out.reply || '').toLowerCase();
      const hits = item.expectedKeywords.filter((kw) => lower.includes(kw)).length;
      const score = Number((hits / item.expectedKeywords.length).toFixed(2));
      cases.push({
        question: item.question,
        expectedKeywords: item.expectedKeywords,
        replyPreview: (out.reply || '').slice(0, 180),
        score,
        passed: score >= 0.34,
        latencyMs,
        provider: out.providerName || 'unknown',
      });
    } catch {
      cases.push({
        question: item.question,
        expectedKeywords: item.expectedKeywords,
        replyPreview: 'Evaluation failed to reach model',
        score: 0,
        passed: false,
        latencyMs: Date.now() - start,
        provider: 'error',
      });
    }
  }

  const totalCases = cases.length;
  const passedCases = cases.filter((c) => c.passed).length;
  const avgScore = Number((cases.reduce((s, c) => s + c.score, 0) / Math.max(1, totalCases)).toFixed(4));
  const avgLatencyMs = Math.round(cases.reduce((s, c) => s + c.latencyMs, 0) / Math.max(1, totalCases));

  const run: EvaluationRunResult = {
    id: `eval_${Date.now()}`,
    totalCases,
    passedCases,
    avgScore,
    avgLatencyMs,
    cases,
    createdAt: new Date().toISOString(),
  };

  evaluationHistory.unshift(run);
  if (evaluationHistory.length > 30) evaluationHistory.pop();

  try {
    const mig = await ensureAiTables();
    if (mig.ok) {
      await query(
        `INSERT INTO ai_evaluations (id, total_cases, passed_cases, avg_score, avg_latency_ms, details_json)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [run.id, run.totalCases, run.passedCases, run.avgScore, run.avgLatencyMs, JSON.stringify(run.cases)]
      );
    }
  } catch {
    // non-fatal
  }

  return run;
}

export function listEvaluations(): EvaluationRunResult[] {
  return evaluationHistory;
}

/**
 * Generates a LLaMA-Factory compatible JSONL dataset ONLY from verified
 * baseline examples and admin-approved feedback (never unverified user feedback).
 */
export async function createTrainingDatasetVersion(versionTag?: string): Promise<TrainingDatasetVersion> {
  const baseline = [
    {
      question: 'What projects has Sagar developed?',
      answer:
        'Sagar has built a Sales Performance & Customer Analytics Dashboard ($2.4M revenue across 50,000+ transactions using Power BI, DAX, MySQL, and Excel) and a PG Rental Management System using React, TypeScript, and Supabase PostgreSQL.',
    },
    {
      question: 'Which technologies does Sagar use?',
      answer:
        'Sagar specializes in Power BI, MySQL, Python (Pandas & NumPy), Advanced Excel, Tableau, React, TypeScript, and PostgreSQL/Supabase.',
    },
  ];

  const approved = chatbotFeedbackService.getApprovedKnowledge().map((k) => ({
    question: k.question,
    answer: k.answer,
  }));

  const combined = [...baseline, ...approved];
  const jsonl = combined
    .map((ex) =>
      JSON.stringify({
        messages: [
          { role: 'user', content: ex.question },
          { role: 'assistant', content: ex.answer },
        ],
      })
    )
    .join('\n');

  const dataset: TrainingDatasetVersion = {
    id: `ds_${Date.now()}`,
    versionTag: versionTag || `v${datasetVersions.length + 1}.0.0`,
    exampleCount: combined.length,
    format: 'llama-factory-messages',
    jsonl,
    createdAt: new Date().toISOString(),
  };

  datasetVersions.unshift(dataset);
  if (datasetVersions.length > 20) datasetVersions.pop();

  try {
    const mig = await ensureAiTables();
    if (mig.ok) {
      await query(
        `INSERT INTO ai_training_datasets (id, version_tag, example_count, format)
         VALUES (?, ?, ?, ?)`,
        [dataset.id, dataset.versionTag, dataset.exampleCount, dataset.format]
      );
    }
  } catch {
    // non-fatal
  }

  return dataset;
}

export function listTrainingDatasets(): TrainingDatasetVersion[] {
  return datasetVersions;
}
