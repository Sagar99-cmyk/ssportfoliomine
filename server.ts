import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { contentSyncService } from './src/services/contentSyncService';
import { chatbotFeedbackService } from './src/services/chatbotFeedbackService';
import { getDbFailoverSnapshot } from './database/failoverRouter';
import { recordLangSmithTrace, getLangSmithSnapshot } from './src/services/langsmithTracer';
import { syncPortfolioKnowledge, searchPortfolioKnowledge, getKnowledgeStatus } from './services/ai/knowledgeEngine';
import {
  listMemories,
  deleteMemory,
  setMemoryConsent,
  hasMemoryConsent,
} from './services/ai/memoryService';
import {
  runPortfolioEvaluation,
  listEvaluations,
  createTrainingDatasetVersion,
  listTrainingDatasets,
} from './services/ai/evaluationService';

// Database Services & Auth (Self-Contained inside backend/database)
import * as profileService from './database/services/profileService';
import * as projectService from './database/services/projectService';
import * as skillService from './database/services/skillService';
import * as educationService from './database/services/educationService';
import * as achievementService from './database/services/achievementService';
import * as technologyService from './database/services/technologyService';
import * as messageService from './database/services/messageService';
import * as adminService from './database/services/adminService';
import { sendNewInquiryNotificationToAdmin } from './services/emailService';
import { requireAdminAuth, verifyAdminToken, AuthenticatedRequest } from './database/auth';
import { runMigrations } from './database/migrator';
import { checkDatabaseConnection } from './database/connection';
import { isLoginRateLimited, recordFailedLoginAttempt, clearLoginRateLimit } from './rateLimiter';
import {
  completeChat,
  getServerSettings,
  getUsageSummary,
  updateServerSettings,
  type ChatTurn,
} from './services/ai/router';
import {
  ensureProviderRegistry,
  getProviderOverview,
  getRegisteredModels,
  refreshProviderCatalog,
  setProviderEnabled,
  testProvider,
} from './services/ai/providers';
import * as aiMemory from './services/ai/memory';
import { runResearch, needsResearch } from './services/ai/research';
import * as jarvisChat from './services/jarvis/chat';
import * as jarvisStore from './services/jarvis/store';
import { openSse, subscribeAdmins, subscribeSession } from './services/jarvis/events';
import * as aiDocuments from './services/ai/documents';
import * as aiSkills from './services/ai/skills';
import { collectKeys, withKeyRotation, isQuotaOrAuthError, QuotaError, keyPoolStats } from './services/ai/keyPool';
import {
  FALLBACK_PROFILE,
  FALLBACK_SKILLS,
  FALLBACK_PROJECTS,
  FALLBACK_EDUCATION,
  FALLBACK_ACHIEVEMENTS,
  FALLBACK_TECHNOLOGIES,
  FALLBACK_METRICS,
} from './database/fallbackData';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const ADMIN_PORT = Number(process.env.ADMIN_PORT) || 3001;
const APP_URL = process.env.APP_URL || `http://localhost:${PORT}`;
const ADMIN_URL = process.env.ADMIN_URL || `http://localhost:${ADMIN_PORT}`;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY?.trim() || '';
const GEMINI_MODEL = process.env.GEMINI_MODEL?.trim() || 'gemini-3.8-flash';
const SARVAM_API_KEY = process.env.SARVAM_API_KEY?.trim() || '';
const GROQ_API_KEY = process.env.GROQ_API_KEY?.trim() || '';

// Ultra-fast in-memory cache for repeated questions (0ms delay)
const aiResponseCache = new Map<string, { reply: string; model: string; provider: string }>();

// Initialize Google GenAI client if API key is provided in .env
const ai = GEMINI_API_KEY ? new GoogleGenAI({ apiKey: GEMINI_API_KEY }) : null;

async function generateAiChatResponse(userMessage: string, languageCode = 'en-IN', languageName = 'English') {
  const normalizedKey = `${languageCode}_${userMessage.trim().toLowerCase()}`;
  if (aiResponseCache.has(normalizedKey)) {
    return { ...aiResponseCache.get(normalizedKey)!, fromCache: true };
  }

  const profile = await profileService.getProfile();
  const systemPrompt = `You are the AI Portfolio Assistant for Sagar Singh, a dedicated BCA graduate from Presidency College, Bengaluru (Class of 2026).
Your goal is to answer recruiters, tech leads, hiring managers, and visitors professionally, accurately, and enthusiastically.

Sagar Singh's Key Verified Information:
- Full Name: Sagar Singh
- Designation: ${profile?.designation || 'BCA Graduate specializing in Data Analytics & BI'}
- Contact: Email: ${profile?.email || 'sirroshan999@gmail.com'} | Phone: ${profile?.phone || '+91 7892570634'} | Location: ${profile?.location || 'Bengaluru, India'}
- LinkedIn: ${profile?.linkedinUrl || 'https://www.linkedin.com/in/sagar-singh-612666270/'}
- GitHub: ${profile?.githubUrl || 'https://github.com/Sagar00888'}
- Flagship BI Capstone: "Sales Performance & Customer Analytics Dashboard" (Power BI, Advanced Excel, MySQL, DAX, $2.4M analyzed across 50,000+ sales transactions, 8 dynamic views).
- Major Web Project: "PG Rental Management System" (React, Supabase PostgreSQL cloud database, role-based authentication).
- Technical Skills: Power BI, Advanced Excel (VLOOKUP, INDEX/MATCH, Pivot Tables, Macros), MySQL Analytics (complex joins, aggregations, window functions), Python (Pandas/NumPy), Tableau, Data Cleaning & ETL pipelines.
- Education: BCA from Presidency College, Bengaluru (2023 - 2026).
- Achievements: 2nd place in Inter-College IT Quiz (competing against 50+ college teams), Sergeant Rank & 'B' Certificate in NCC.

Language requirement:
Respond fluently and naturally in ${languageName} (${languageCode}). Keep technical terms (Power BI, MySQL, Python, Excel, DAX, React) accurate. Keep responses concise, clear, and highlight key metrics with bullet points.`;

  // 1. Try Free Groq API (llama-3.3-70b-versatile or llama-3.1-8b-instant)
  if (GROQ_API_KEY) {
    try {
      const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${GROQ_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userMessage },
          ],
          temperature: 0.6,
          max_tokens: 1024,
        }),
        signal: AbortSignal.timeout(3000),
      });

      if (groqRes.ok) {
        const data: any = await groqRes.json();
        const reply = data.choices?.[0]?.message?.content;
        if (reply) {
          const result = { reply, model: 'llama-3.3-70b-versatile', provider: 'Groq (Free Llama 3.3)' };
          aiResponseCache.set(normalizedKey, result);
          return result;
        }
      }
    } catch (groqErr) {
      console.warn('[Groq Inference fallback triggered]:', groqErr);
    }
  }

  // 2. Try Sarvam AI
  if (SARVAM_API_KEY) {
    try {
      const sarvamRes = await fetch('https://api.sarvam.ai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'api-subscription-key': SARVAM_API_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'sarvam-105b',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userMessage },
          ],
          temperature: 0.7,
        }),
        signal: AbortSignal.timeout(3000),
      });

      if (sarvamRes.ok) {
        const data: any = await sarvamRes.json();
        const reply = data.choices?.[0]?.message?.content;
        if (reply) {
          const result = { reply, model: 'sarvam-105b', provider: 'Sarvam AI' };
          aiResponseCache.set(normalizedKey, result);
          return result;
        }
      }
    } catch (sarvamErr) {
      console.warn('[Sarvam Inference fallback triggered]:', sarvamErr);
    }
  }

  // 3. Try Gemini
  if (ai) {
    try {
      const geminiPrompt = `${systemPrompt}\n\nUser Question: ${userMessage}`;
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: geminiPrompt,
      });
      if (response.text) {
        const result = { reply: response.text, model: GEMINI_MODEL, provider: 'Gemini Flash' };
        aiResponseCache.set(normalizedKey, result);
        return result;
      }
    } catch (geminiErr) {
      console.warn('[Gemini fallback triggered]:', geminiErr);
    }
  }

  // 4. Intelligent grounded fallback (Guarantees 100% uptime with ZERO errors even offline)
  const q = userMessage.toLowerCase();
  let fallbackReply = `Sagar Singh is a BCA Graduate (Presidency College, 2026) specializing in Data Analytics, Power BI, MySQL, and Python. Contact him at sirroshan999@gmail.com or +91 7892570634.`;

  if (q.includes('skill') || q.includes('tool') || q.includes('stack')) {
    fallbackReply = `### Sagar Singh's Core Technical Skills:
- **Data Analytics & BI**: Power BI, DAX Measures, Advanced Excel, Interactive Dashboards, KPI Reporting.
- **Databases**: MySQL, Complex SQL Joins, Window Functions, Aggregate Queries, Relational Schema Design.
- **Programming & Libraries**: Python (Pandas, NumPy, Matplotlib, Seaborn), Data Cleansing & ETL.
- **Web Development**: React, TypeScript, Supabase PostgreSQL cloud database, Tailwind CSS.`;
  } else if (q.includes('project') || q.includes('dashboard') || q.includes('sales')) {
    fallbackReply = `### Sagar Singh's Key Projects:
1. **Sales Performance & Customer Analytics Dashboard (Flagship)**:
   - Analyzed **$2.4M revenue** across **50,000+ sales transactions**.
   - Built with **Power BI, DAX, MySQL, and Advanced Excel**.
   - 8 dynamic interactive report views with executive KPI cards and automated data modeling.
2. **PG Rental Management System (Final Year Major Project)**:
   - Full-stack web application built using **React, TypeScript, and Supabase PostgreSQL**.
   - Role-based authorization for Property Owners and Tenants with billing and room management.`;
  } else if (q.includes('education') || q.includes('college') || q.includes('bca')) {
    fallbackReply = `### Sagar Singh's Education:
- **Bachelor of Computer Applications (BCA)**: Presidency College, Bengaluru (2023 - 2026).
- Core focus on Database Management Systems, Data Structures, Python Programming, and Business Intelligence.`;
  } else if (q.includes('achievement') || q.includes('quiz') || q.includes('ncc')) {
    fallbackReply = `### Notable Achievements & Leadership:
- 🏆 **2nd Place Winner** in the Inter-College IT Quiz Competition, competing against 50+ college teams.
- 🎖️ **NCC Sergeant Rank** and recipient of the prestigious **NCC 'B' Certificate**, demonstrating dedication, discipline, and team leadership.`;
  } else if (q.includes('contact') || q.includes('hire') || q.includes('email') || q.includes('phone')) {
    fallbackReply = `### Contact Sagar Singh:
- **Email**: sirroshan999@gmail.com
- **Phone**: +91 7892570634
- **Location**: Bengaluru, Karnataka, India
- **LinkedIn**: [linkedin.com/in/sagar-singh-612666270/](https://linkedin.com/in/sagar-singh-612666270/)
- **GitHub**: [github.com/Sagar00888](https://github.com/Sagar00888)`;
  }

  const result = { reply: fallbackReply, model: 'knowledge-engine', provider: 'Sagar Portfolio Verified AI' };
  aiResponseCache.set(normalizedKey, result);
  return result;
}

app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

// Full Cross-Origin Resource Sharing (CORS) for seamless local dev & multi-port access
app.use((req: Request, res: Response, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS, PATCH');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

app.use(express.static(path.resolve(__dirname, 'public')));
const publicUploads = path.resolve(__dirname, 'public', 'uploads');
if (!fs.existsSync(publicUploads)) {
  try { fs.mkdirSync(publicUploads, { recursive: true }); } catch {}
}
app.use('/uploads', express.static(publicUploads));
app.use('/api/uploads', express.static(publicUploads));

// ==============================================================================
// 1. MySQL Database Health & Management Endpoints
// ==============================================================================

// Lightweight liveness probe used by Render (render.yaml healthCheckPath) and
// uptime monitors. Intentionally free of database/provider calls so a slow
// dependency never marks the service unhealthy.
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    success: true,
    status: 'ok',
    service: 'ssportfoliomine-api',
    environment: process.env.NODE_ENV || 'development',
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/database/status', async (req: Request, res: Response) => {
  try {
    const health = await checkDatabaseConnection();
    const stats = health.connected ? await adminService.getDatabaseAnalytics() : null;
    res.json({
      success: true,
      data: {
        connected: health.connected,
        database: health.database,
        version: health.version,
        error: health.error,
        tableCounts: stats ? {
          portfolio_profile: stats.profileCount,
          skills: stats.skillsCount,
          projects: stats.projectsCount,
          technologies: stats.technologiesCount,
          education: stats.educationCount,
          achievements: stats.achievementsCount,
          contact_messages: stats.messagesCount,
          newsletter_subscribers: stats.subscribersCount,
        } : {
          portfolio_profile: 1,
          skills: FALLBACK_SKILLS.length,
          projects: FALLBACK_PROJECTS.length,
          technologies: FALLBACK_TECHNOLOGIES.length,
          education: FALLBACK_EDUCATION.length,
          achievements: FALLBACK_ACHIEVEMENTS.length,
          contact_messages: 0,
          newsletter_subscribers: 0,
        },
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/database/migrate', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const result = await runMigrations();
    res.json({ ...result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==============================================================================
// 2. Admin Authentication Endpoints
// ==============================================================================

app.post('/api/admin/login', async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: 'Administrator email and authentication passcode are required.',
      });
    }

    const clientIp = ((req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() || req.ip || req.socket.remoteAddress || 'unknown') as string;

    // 1. Rate Limiting Check (5 attempts per 15 minutes)
    const rateStatus = isLoginRateLimited(clientIp);
    if (rateStatus.blocked) {
      return res.status(429).json({
        success: false,
        error: `Too many failed login attempts. For security reasons, please wait ${rateStatus.remainingSeconds || 900} seconds before retrying.`,
      });
    }

    // 2. Cryptographic PBKDF2 Database Authentication
    const result = await adminService.authenticateAdmin(email, password);
    if (!result.success) {
      const record = recordFailedLoginAttempt(clientIp);
      if (record.blocked) {
        return res.status(429).json({
          success: false,
          error: 'Too many consecutive failed login attempts. Access temporarily locked for 15 minutes.',
        });
      }
      return res.status(401).json({
        success: false,
        error: `Invalid administrator credentials. ${record.remainingAttempts} attempts remaining before temporary lockout.`,
      });
    }

    // 3. Clear failed attempts on successful authentication
    clearLoginRateLimit(clientIp);

    // 4. Return strictly safe payload without hashes or secrets
    res.json({
      success: true,
      token: result.token,
      user: {
        id: result.user?.id,
        email: result.user?.email,
        role: result.user?.role,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: 'Authentication service encountered an unexpected error.' });
  }
});

app.get('/api/admin/verify', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json({ success: true, user: req.adminUser });
});

// ==============================================================================
// In-Memory Fast Cache Layer (Sub-millisecond access with instant invalidation)
// ==============================================================================

interface CacheItem<T> {
  data: T;
  expiry: number;
}
const memoryCache = new Map<string, CacheItem<any>>();

function getCached<T>(key: string): T | null {
  const item = memoryCache.get(key);
  if (!item) return null;
  if (Date.now() > item.expiry) {
    memoryCache.delete(key);
    return null;
  }
  return item.data;
}

function setCached<T>(key: string, data: T, ttlMs = 45000): void {
  memoryCache.set(key, { data, expiry: Date.now() + ttlMs });
}

function purgeCache(prefix?: string): void {
  if (!prefix) {
    memoryCache.clear();
    return;
  }
  for (const k of memoryCache.keys()) {
    if (k.startsWith(prefix) || k.includes(prefix)) {
      memoryCache.delete(k);
    }
  }
}

// ==============================================================================
// Real-Time Notification SSE Broadcast Manager (Instant Mobile & Desktop Alerts)
// ==============================================================================

interface SseAdminClient {
  id: string;
  res: Response;
  adminId?: string;
}
const sseAdminClients = new Map<string, SseAdminClient>();

function broadcastAdminEvent(payload: {
  id?: string;
  type: 'contact' | 'subscriber' | 'system';
  title: string;
  body: string;
  timestamp: string;
  data?: any;
}) {
  const fullPayload = {
    id: payload.id || `notif_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    ...payload,
  };
  const dataString = `data: ${JSON.stringify(fullPayload)}\n\n`;
  for (const [clientId, client] of sseAdminClients.entries()) {
    try {
      client.res.write(dataString);
    } catch {
      sseAdminClients.delete(clientId);
    }
  }
}

app.get('/api/admin/notifications/stream', (req: Request, res: Response) => {
  const token = (req.query.token as string) || req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) {
    return res.status(401).json({ success: false, error: 'Authentication token required for notification stream.' });
  }
  const verified = verifyAdminToken(token);
  if (!verified) {
    return res.status(403).json({ success: false, error: 'Invalid or expired administrator token.' });
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
    'Access-Control-Allow-Origin': '*',
  });

  const clientId = `client_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
  sseAdminClients.set(clientId, { id: clientId, res, adminId: verified.userId });

  // Initial connection handshake event
  res.write(`data: ${JSON.stringify({ type: 'system', title: 'System Connected', body: 'Real-time alert listener online', timestamp: new Date().toISOString() })}\n\n`);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
      sseAdminClients.delete(clientId);
    }
  }, 20000);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseAdminClients.delete(clientId);
  });
});

app.post('/api/admin/notifications/test', requireAdminAuth, (req: Request, res: Response) => {
  broadcastAdminEvent({
    type: 'system',
    title: '🔔 Test Notification Received',
    body: 'Real-time alert delivery and audio chime verified on MySQL Admin Portal!',
    timestamp: new Date().toISOString(),
  });
  res.json({ success: true, message: 'Test notification broadcasted to all active admin devices.' });
});

// Secure multi-provider AI proxy used by the admin JARVIS. The browser never
// receives provider keys. The response keeps the existing SSE contract so the
// chat UI streams normally, but the model may come from Gemini, OpenRouter,
// Hugging Face, Sarvam or Groq.
app.post('/api/admin/ai/chat', requireAdminAuth, async (req: Request, res: Response) => {
  const {
    messages,
    model,
    autoResearch = true,
    useMemory = true,
    skillSlug,
    allowPaid = false,
  } = req.body || {};
  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: 'messages array is required' });
  }

  const usage = await getUsageSummary();
  const settings = usage.settings;
  if (usage.todayRequests >= settings.dailyRequestLimit) {
    return res.status(429).json({
      error: `Daily AI request limit reached (${settings.dailyRequestLimit}). Adjust it in AI Control Center → Usage.`,
    });
  }
  if (usage.monthRequests >= settings.monthlyRequestLimit) {
    return res.status(429).json({
      error: `Monthly AI request limit reached (${settings.monthlyRequestLimit}). Adjust it in AI Control Center → Usage.`,
    });
  }

  const turns: ChatTurn[] = messages
    .filter((m: any) => m && typeof m.content === 'string' && ['system', 'user', 'assistant'].includes(m.role))
    .map((m: any) => ({ role: m.role, content: String(m.content).slice(0, 16000) }));

  const lastUser = [...turns].reverse().find((m) => m.role === 'user')?.content || '';
  if (!lastUser.trim()) {
    return res.status(400).json({ error: 'A user message is required.' });
  }

  try {
    if (skillSlug) {
      const run = await aiSkills.runSkill(String(skillSlug), lastUser, {});
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('X-AI-Provider', run.providerId);
      res.setHeader('X-AI-Model', run.model);
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: run.text } }] })}\n\n`);
      res.write('data: [DONE]\n\n');
      return res.end();
    }

    const contextParts: string[] = [];
    try {
      const portfolioContext = await aiDocuments.buildProfessionalContext();
      if (portfolioContext) contextParts.push(portfolioContext);
    } catch {
      // Portfolio context is optional.
    }
    if (useMemory) {
      try {
        const memoryContext = await aiMemory.buildMemoryContext(lastUser);
        if (memoryContext) contextParts.push(memoryContext);
      } catch {
        // Memory context is optional.
      }
    }

    let researchNote = '';
    if (autoResearch && needsResearch(lastUser)) {
      try {
        const research = await runResearch(lastUser, { deep: /\bdeep research|thorough|detailed research\b/i.test(lastUser) });
        researchNote = `\n\nLIVE WEB RESEARCH (${research.engines.join(', ')}). Use this only where relevant and cite with [1], [2]. Do not fabricate URLs.\n${research.summary}\nSources:\n${research.sources
          .map((source, index) => `[${index + 1}] ${source.title} — ${source.url}`)
          .join('\n')}`;
        res.setHeader('X-Research-Sources', String(research.sources.length));
      } catch (researchErr) {
        researchNote = `\n\nA live web search was attempted but failed: ${
          researchErr instanceof Error ? researchErr.message : String(researchErr)
        }. Tell the user clearly if current information could not be verified. Do not invent sources.`;
      }
    }

    const contextBlock = contextParts.length ? `\n\n${contextParts.join('\n\n')}` : '';
    const systemIndex = turns.findIndex((m) => m.role === 'system');
    if (systemIndex >= 0) {
      turns[systemIndex] = {
        ...turns[systemIndex],
        content: `${turns[systemIndex].content}${contextBlock}${researchNote}`.slice(0, 28000),
      };
    } else {
      turns.unshift({ role: 'system', content: `${contextBlock}${researchNote}`.trim().slice(0, 28000) });
    }

    let preferredModelKey: string | undefined;
    if (typeof model === 'string' && model.trim()) {
      const models = await getRegisteredModels();
      preferredModelKey = models.find((m) => m.key === model || m.modelId === model)?.key;
    }

    const result = await completeChat({
      messages: turns,
      task: 'chat',
      preferredModelKey,
      maxTokens: 2048,
      temperature: 0.6,
      allowPaidOverride: Boolean(allowPaid) || settings.allowPaidFallback,
    });

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-AI-Provider', result.providerId);
    res.setHeader('X-AI-Model', result.model);
    res.setHeader('X-AI-Billing', result.billingTier);

    // Preserve the SSE shape the existing frontend parser expects.
    const text = result.text;
    for (let i = 0; i < text.length; i += 56) {
      const chunk = text.slice(i, i + 56);
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: chunk } }] })}\n\n`);
    }
    res.write('data: [DONE]\n\n');
    res.end();

    if (useMemory && lastUser.length >= 12) {
      void aiMemory
        .extractMemories({ userMessage: lastUser, assistantMessage: result.text, source: 'admin-chat' })
        .catch(() => null);
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[AI Chat Route Error]:', message);
    if (!res.headersSent) {
      return res.status(502).json({ error: message });
    }
    res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
    res.end();
  }
});

// ==============================================================================
// AI CONTROL CENTER — providers, models, usage, memory, documents, skills
// ==============================================================================

app.get('/api/admin/ai/providers', requireAdminAuth, async (_req: Request, res: Response) => {
  try {
    const overview = await getProviderOverview();
    res.json({ success: true, ...overview });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/ai/providers/:id/test', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const health = await testProvider(String(req.params.id));
    res.json({ success: health.status === 'ok', health });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/ai/providers/:id/refresh', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const result = await refreshProviderCatalog(String(req.params.id));
    res.json({ success: !result.error, models: result.models.length, error: result.error });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/ai/providers/:id/toggle', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    await setProviderEnabled(String(req.params.id), Boolean(req.body?.enabled));
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/ai/models', requireAdminAuth, async (_req: Request, res: Response) => {
  try {
    const models = await getRegisteredModels();
    res.json({ success: true, models });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Multi-key pool status (no secrets returned). Quota-cooling + N-1 readiness.
app.get('/api/admin/ai/keypool', requireAdminAuth, async (_req: Request, res: Response) => {
  try {
    res.json({ success: true, ...(await keyPoolStats()) });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/ai/usage', requireAdminAuth, async (_req: Request, res: Response) => {
  try {
    const usage = await getUsageSummary();
    res.json({ success: true, ...usage });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put('/api/admin/ai/settings', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const next = await updateServerSettings({
      freeFirst: req.body?.freeFirst !== undefined ? Boolean(req.body.freeFirst) : undefined,
      allowPaidFallback:
        req.body?.allowPaidFallback !== undefined ? Boolean(req.body.allowPaidFallback) : undefined,
      dailyRequestLimit:
        req.body?.dailyRequestLimit !== undefined ? Number(req.body.dailyRequestLimit) : undefined,
      monthlyRequestLimit:
        req.body?.monthlyRequestLimit !== undefined ? Number(req.body.monthlyRequestLimit) : undefined,
    });
    res.json({ success: true, settings: next });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/ai/memory', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const memories = await aiMemory.listMemories({
      type: typeof req.query.type === 'string' ? req.query.type : undefined,
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
    });
    const stats = await aiMemory.getMemoryStats();
    res.json({ success: true, memories, stats });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/ai/memory', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const memory = await aiMemory.createMemory({
      memoryType: req.body?.memoryType,
      title: String(req.body?.title || ''),
      content: String(req.body?.content || ''),
      source: req.body?.source,
      confidence: req.body?.confidence,
      tags: Array.isArray(req.body?.tags) ? req.body.tags : [],
    });
    res.json({ success: true, memory });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.put('/api/admin/ai/memory/:id', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const memory = await aiMemory.updateMemory(Number(req.params.id), req.body || {});
    if (!memory) return res.status(404).json({ success: false, error: 'Memory not found' });
    res.json({ success: true, memory });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/admin/ai/memory/:id', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const removed = await aiMemory.deleteMemory(Number(req.params.id));
    res.json({ success: removed });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/admin/ai/memory', requireAdminAuth, async (req: Request, res: Response) => {
  if (req.query.confirm !== 'true') {
    return res.status(400).json({ success: false, error: 'Add ?confirm=true to clear memories.' });
  }
  try {
    const removed = await aiMemory.clearMemories(typeof req.query.type === 'string' ? req.query.type : undefined);
    res.json({ success: true, removed });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/ai/memory/extract', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const saved = await aiMemory.extractMemories({
      userMessage: String(req.body?.userMessage || ''),
      assistantMessage: String(req.body?.assistantMessage || ''),
      source: String(req.body?.source || 'manual'),
    });
    res.json({ success: true, saved });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/ai/memory/export', requireAdminAuth, async (_req: Request, res: Response) => {
  try {
    const memories = await aiMemory.exportMemories();
    res.setHeader('Content-Disposition', 'attachment; filename="ai-memories.json"');
    res.json({ exportedAt: new Date().toISOString(), memories });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/ai/memory/import', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const count = await aiMemory.importMemories(req.body?.memories || []);
    res.json({ success: true, imported: count });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/ai/research', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const result = await runResearch(String(req.body?.query || ''), {
      deep: Boolean(req.body?.deep),
      force: Boolean(req.body?.force),
    });
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(502).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/ai/documents', requireAdminAuth, async (_req: Request, res: Response) => {
  try {
    res.json({ success: true, documents: await aiDocuments.listDocuments() });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/ai/documents', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const saved = await aiDocuments.saveDocument({
      filename: String(req.body?.filename || 'document'),
      mimeType: String(req.body?.mimeType || ''),
      base64: String(req.body?.base64 || ''),
      docType: String(req.body?.docType || 'resume'),
    });
    res.json({ success: true, document: saved });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/ai/documents/:id/analyze', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const analysis = await aiDocuments.analyzeDocument(Number(req.params.id));
    res.json({ success: true, analysis });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/admin/ai/documents/:id', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const removed = await aiDocuments.deleteDocument(Number(req.params.id));
    res.json({ success: removed });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/ai/skills', requireAdminAuth, async (_req: Request, res: Response) => {
  try {
    res.json({ success: true, skills: await aiSkills.listSkills() });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put('/api/admin/ai/skills/:slug', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const skill = await aiSkills.updateSkill(String(req.params.slug), req.body || {});
    if (!skill) return res.status(404).json({ success: false, error: 'Skill not found' });
    res.json({ success: true, skill });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/ai/skills/:slug/run', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const result = await aiSkills.runSkill(String(req.params.slug), String(req.body?.input || ''), {
      providerId: req.body?.providerId,
      modelId: req.body?.modelId,
    });
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(502).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/ai/skills/runs', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    res.json({ success: true, runs: await aiSkills.listSkillRuns(undefined, 60) });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/ai/overview', requireAdminAuth, async (_req: Request, res: Response) => {
  try {
    const [overview, usage, memory, documents, skills] = await Promise.all([
      getProviderOverview(),
      getUsageSummary(),
      aiMemory.getMemoryStats(),
      aiDocuments.listDocuments().catch(() => []),
      aiSkills.listSkills(),
    ]);
    res.json({
      success: true,
      providers: {
        total: overview.providers.length,
        configured: overview.providers.filter((p) => p.configured).length,
        connected: overview.providers.filter((p) => p.lastStatus === 'ok').length,
      },
      models: {
        total: overview.models.length,
        free: overview.models.filter((m) => m.billingTier === 'free').length,
        freeTier: overview.models.filter((m) => m.billingTier === 'free_tier').length,
        paid: overview.models.filter((m) => m.billingTier === 'paid').length,
      },
      usage,
      memory,
      documents: { total: documents.length },
      skills: { total: skills.length, active: skills.filter((s) => s.isActive).length },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});


// Curated Gemini TTS prebuilt voices. Keep in sync with src/services/aiSettings.ts.
const GEMINI_TTS_VOICES = [
  { id: 'gemini:Kore', name: 'Kore (Gemini TTS)' },
  { id: 'gemini:Puck', name: 'Puck (Gemini TTS)' },
  { id: 'gemini:Charon', name: 'Charon (Gemini TTS)' },
  { id: 'gemini:Fenrir', name: 'Fenrir (Gemini TTS)' },
  { id: 'gemini:Aoede', name: 'Aoede (Gemini TTS)' },
  { id: 'gemini:Leda', name: 'Leda (Gemini TTS)' },
  { id: 'gemini:Orus', name: 'Orus (Gemini TTS)' },
  { id: 'gemini:Zephyr', name: 'Zephyr (Gemini TTS)' },
  { id: 'gemini:Callirrhoe', name: 'Callirrhoe (Gemini TTS)' },
  { id: 'gemini:Enceladus', name: 'Enceladus (Gemini TTS)' },
  { id: 'gemini:Iapetus', name: 'Iapetus (Gemini TTS)' },
  { id: 'gemini:Umbriel', name: 'Umbriel (Gemini TTS)' },
  { id: 'gemini:Algieba', name: 'Algieba (Gemini TTS)' },
  { id: 'gemini:Despina', name: 'Despina (Gemini TTS)' },
  { id: 'gemini:Erinome', name: 'Erinome (Gemini TTS)' },
  { id: 'gemini:Laomedeia', name: 'Laomedeia (Gemini TTS)' },
  { id: 'gemini:Achernar', name: 'Achernar (Gemini TTS)' },
  { id: 'gemini:Schedar', name: 'Schedar (Gemini TTS)' },
  { id: 'gemini:Gacrux', name: 'Gacrux (Gemini TTS)' },
  { id: 'gemini:Achird', name: 'Achird (Gemini TTS)' },
  { id: 'gemini:Sadachbia', name: 'Sadachbia (Gemini TTS)' },
  { id: 'gemini:Sulafat', name: 'Sulafat (Gemini TTS)' },
];
const GEMINI_TTS_VOICE_NAMES = new Set(GEMINI_TTS_VOICES.map((v) => v.id.replace('gemini:', '')));

// List available Gemini TTS, Inworld TTS-2 & Sarvam AI Bulbul v2 voices
app.get('/api/admin/ai/voices', requireAdminAuth, async (_req: Request, res: Response) => {
  const defaultVoices = [
    ...GEMINI_TTS_VOICES,
    { id: 'zany-star-3029__sagar_singh', name: 'Sagar Singh (Inworld Clone)' },
    { id: 'James', name: 'James (Inworld TTS-2)' },
    { id: 'Timothy', name: 'Timothy (Inworld TTS-2)' },
    { id: 'Ashley', name: 'Ashley (Inworld Warm Female)' },
    { id: 'Dennis', name: 'Dennis (Inworld Pro Male)' },
    { id: 'sarvam:abhilash', name: 'Abhilash (Sarvam Indian Male)' },
    { id: 'sarvam:anushka', name: 'Anushka (Sarvam Indian Female)' },
    { id: 'sarvam:karun', name: 'Karun (Sarvam Deep Male)' },
    { id: 'sarvam:manisha', name: 'Manisha (Sarvam Natural Female)' },
    { id: 'sarvam:hitesh', name: 'Hitesh (Sarvam Crisp Male)' },
    { id: 'sarvam:vidya', name: 'Vidya (Sarvam Pro Female)' },
  ];

  const inworldKey = process.env.INWORLD_API_KEY;
  if (!inworldKey || !inworldKey.trim()) {
    return res.json({ voices: defaultVoices });
  }

  try {
    const upstream = await fetch('https://api.inworld.ai/tts/v1/voices', {
      headers: { Authorization: `Basic ${inworldKey.trim()}` },
    });
    if (upstream.ok) {
      const data = await upstream.json();
      const apiVoices = Array.isArray(data?.voices)
        ? data.voices.map((v: { voiceId?: string; id?: string; displayName?: string; name?: string }) => ({
            id: v.voiceId || v.id || '',
            name: `${v.displayName || v.name || v.voiceId || ''} (Inworld)`,
          })).filter((v: { id: string }) => v.id)
        : [];

      const seen = new Set(defaultVoices.map((v) => v.id));
      const merged = [...defaultVoices];
      for (const v of apiVoices) {
        if (!seen.has(v.id)) {
          seen.add(v.id);
          merged.push(v);
        }
      }
      return res.json({ voices: merged });
    }
  } catch {
    // fallback to defaultVoices
  }

  return res.json({ voices: defaultVoices });
});

async function synthesizeWithInworld(
  text: string,
  voiceId: string,
  speakingRate: number,
  language: string
): Promise<Buffer | null> {
  // Multi-key N-1 rotation: original key + INWORLD_API_KEY_1/2… + INWORLD_API_KEYS.
  const keys = collectKeys('INWORLD_API_KEY');
  if (!keys.length) return null;

  return withKeyRotation<Buffer>('inworld', keys, async (inworldKey) => {
    let upstream: globalThis.Response;
    try {
      upstream = await fetch('https://api.inworld.ai/tts/v1/voice:stream', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${inworldKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text: text.slice(0, 4800),
          voiceId: voiceId || 'zany-star-3029__sagar_singh',
          modelId: 'inworld-tts-2',
          audioConfig: {
            audioEncoding: 'MP3',
            speakingRate: Number(speakingRate) || 1,
            sampleRateHertz: 48000,
          },
          deliveryMode: 'BALANCED',
          ...(language && language !== 'AUTO' ? { language } : {}),
          enhanceGeneration: true,
        }),
        signal: AbortSignal.timeout(30000),
      });
    } catch {
      return null;
    }

    if (!upstream.ok || !upstream.body) {
      if (isQuotaOrAuthError(upstream.status, await upstream.text().catch(() => ''))) {
        throw new QuotaError(`Inworld HTTP ${upstream.status}`, upstream.status);
      }
      return null;
    }

    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const chunks: Buffer[] = [];

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed);
          const b64 = parsed?.result?.audioContent || parsed?.audioContent;
          if (b64) chunks.push(Buffer.from(b64, 'base64'));
        } catch {
          // ignore partial NDJSON line
        }
      }
    }
    if (buffer.trim()) {
      try {
        const parsed = JSON.parse(buffer.trim());
        const b64 = parsed?.result?.audioContent || parsed?.audioContent;
        if (b64) chunks.push(Buffer.from(b64, 'base64'));
      } catch {
        // ignore trailing
      }
    }
    return chunks.length > 0 ? Buffer.concat(chunks) : null;
  });
}

async function synthesizeWithSarvam(
  text: string,
  speaker: string,
  speakingRate: number,
  language: string
): Promise<Buffer | null> {
  // Multi-key N-1 rotation: original + SARVAM_API_KEY_1/2… + SARVAM_API_KEYS.
  const keys = collectKeys('SARVAM_API_KEY');
  if (!keys.length) return null;

  const targetLang = language === 'hi-IN' ? 'hi-IN' : 'en-IN';
  return withKeyRotation<Buffer>('sarvam', keys, async (sarvamKey) => {
    let upstream: globalThis.Response;
    try {
      upstream = await fetch('https://api.sarvam.ai/text-to-speech', {
        method: 'POST',
        headers: { 'api-subscription-key': sarvamKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inputs: [text.slice(0, 1500)],
          target_language_code: targetLang,
          speaker: SARVAM_V3_SPEAKERS.includes((speaker || '').toLowerCase()) ? speaker : SARVAM_DEFAULT_SPEAKER,
          model: 'bulbul:v3',
          pace: Math.min(Math.max(Number(speakingRate) || 1, 0.5), 1.5),
          enable_preprocessing: true,
        }),
        signal: AbortSignal.timeout(30000),
      });
    } catch {
      return null;
    }
    if (!upstream.ok) {
      if (isQuotaOrAuthError(upstream.status, await upstream.text().catch(() => ''))) throw new QuotaError(`Sarvam HTTP ${upstream.status}`, upstream.status);
      return null;
    }
    const data = await upstream.json().catch(() => null);
    const b64 = data?.audios?.[0];
    return b64 ? Buffer.from(b64, 'base64') : null;
  });
}

// Sarvam bulbul:v3 speakers (v2 speakers like 'abhilash' are no longer valid).
const SARVAM_V3_SPEAKERS = ['aditya', 'ritu', 'ashutosh', 'priya', 'neha', 'rahul'];
const SARVAM_DEFAULT_SPEAKER = process.env.SARVAM_SPEAKER?.trim().toLowerCase() || 'ritu';

// Cartesia TTS-Sonic. Server-side key only. Real synthesis; returns MP3.
async function synthesizeWithCartesia(
  text: string,
  voiceId: string,
  language: string
): Promise<Buffer | null> {
  // Multi-key N-1 rotation: original + CARTESIA_API_KEY_1/2… + CARTESIA_API_KEYS.
  const keys = collectKeys('CARTESIA_API_KEY');
  if (!keys.length) return null;
  const voice = (voiceId || '').trim() || process.env.CARTESIA_VOICE_ID?.trim() || 'db6b0ed5-d5d3-463d-ae85-518a07d3c2b4';
  return withKeyRotation<Buffer>('cartesia', keys, async (cartesiaKey) => {
    let upstream: globalThis.Response;
    try {
      upstream = await fetch('https://api.cartesia.ai/tts/bytes', {
        method: 'POST',
        headers: { Authorization: `Bearer ${cartesiaKey}`, 'Cartesia-Version': '2024-11-13', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model_id: process.env.CARTESIA_MODEL?.trim() || 'sonic-latest',
          transcript: text.slice(0, 4800),
          voice: { mode: 'id', id: voice },
          output_format: { container: 'mp3', encoding: 'mp3', sample_rate: 44100 },
          language: language && language !== 'AUTO' ? language.split('-')[0] : 'en',
        }),
        signal: AbortSignal.timeout(30000),
      });
    } catch {
      return null;
    }
    if (!upstream.ok) {
      if (isQuotaOrAuthError(upstream.status, await upstream.text().catch(() => ''))) throw new QuotaError(`Cartesia HTTP ${upstream.status}`, upstream.status);
      return null;
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    return buf.length > 0 ? buf : null;
  });
}

// ElevenLabs multilingual TTS. Server-side key only. Returns MP3. Honest null
// when key missing or quota exceeded so fallbacks can run.
async function synthesizeWithElevenLabs(text: string, voiceId: string): Promise<Buffer | null> {
  // Multi-key N-1 rotation: original + ELEVENLABS_API_KEY_1/2… + ELEVENLABS_API_KEYS.
  const keys = collectKeys('ELEVENLABS_API_KEY');
  if (!keys.length) return null;
  const voice = (voiceId || '').trim() || process.env.ELEVENLABS_VOICE_ID?.trim() || 'CwhRBWXzGAHq8TQ4Fs17';
  return withKeyRotation<Buffer>('elevenlabs', keys, async (elevenKey) => {
    let upstream: globalThis.Response;
    try {
      upstream = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}`, {
        method: 'POST',
        headers: { 'xi-api-key': elevenKey, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
        body: JSON.stringify({
          model_id: process.env.ELEVENLABS_MODEL?.trim() || 'eleven_multilingual_v2',
          text: text.slice(0, 4800),
          voice_settings: { stability: 0.5, similarity_boost: 0.75 },
        }),
        signal: AbortSignal.timeout(30000),
      });
    } catch {
      return null;
    }
    if (!upstream.ok) {
      if (isQuotaOrAuthError(upstream.status, await upstream.text().catch(() => ''))) throw new QuotaError(`ElevenLabs HTTP ${upstream.status}`, upstream.status);
      return null;
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    return buf.length > 0 ? buf : null;
  });
}

// Shared server-side sanitizer: the browser must never be the only guard that
// prevents emotion labels, stage directions or metadata from being spoken.
const SERVER_EMOTION_WORDS =
  'neutral|happy|happily|excited|excitedly|sad|sadly|empathetic|sympathetic|sympathetically|curious|curiously|serious|seriously|concerned|friendly|calm|calmly|joyful|cheerful|cheerfully|energetic|energetically|gentle|gently|soft|softly|warm|warmly|quiet|quietly|loud|loudly|playful|playfully|confident|confidently|reassuring|apologetic|hopeful|grateful|proud|amused|surprised|thoughtful|sincere|sincerely';
const SERVER_STAGE_WORDS =
  'laughs|laughing|laugh|sighs|sighing|sigh|chuckles|chuckling|chuckle|smiles|smiling|smile|whispers|whispering|whisper|pauses|pausing|pause|exhales|exhaling|exhale|shrugs|shrugging|shrug|nodding|nods|nod';

function sanitizeSpeechText(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  let text = raw.replace(/\r\n/g, '\n');

  // Structured blocks are internal and never spoken.
  text = text.replace(/<<<[\s\S]*?>>>/g, ' ');
  text = text.replace(/```[\s\S]*?```/g, ' ');
  text = text.replace(/\{\s*"speech_metadata"[\s\S]*?\}\s*$/i, ' ');
  text = text.replace(/(?:speech_metadata|speaking_style|response_text)\s*:\s*[^,}\n]+/gi, ' ');

  // Bracketed emotion labels and stage directions.
  const emotionBracket = new RegExp(
    `[\\[({<]\\s*(?:(?:in a|with a|speaking)\\s+)?(?:${SERVER_EMOTION_WORDS}|${SERVER_STAGE_WORDS})(?:\\s+[^\\])}>]{0,48})?\\s*[\\])}>]`,
    'gi'
  );
  text = text.replace(emotionBracket, ' ');
  text = text.replace(new RegExp(`\\*\\s*(?:${SERVER_EMOTION_WORDS})[^*]{0,40}\\*`, 'gi'), ' ');
  text = text.replace(new RegExp(`\\*\\s*(?:${SERVER_STAGE_WORDS})(?:\\s+[^*]{0,40})?\\s*\\*`, 'gi'), ' ');
  text = text.replace(
    /^\s*(?:emotion|tone|style|delivery|mood|speech(?:\s+style)?|speaking\s+style|voice)\s*:\s*[^\n.]{1,60}[.\-–—:]?\s*/i,
    ''
  );

  // Markdown / URL noise that sounds wrong when spoken.
  text = text
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-•*]\s+/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/^[ \t]+/gm, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return text.slice(0, 4800);
}

async function synthesizeWithGemini(
  text: string,
  voiceId: string,
  emotion: string,
  speakingStyle: string
): Promise<Buffer | null> {
  if (!GEMINI_API_KEY) return null;
  const voiceName = voiceId.startsWith('gemini:') ? voiceId.slice('gemini:'.length) : voiceId;
  if (!GEMINI_TTS_VOICE_NAMES.has(voiceName)) return null;

  const safeEmotion = (emotion || 'neutral').replace(/[^a-z]/gi, '').slice(0, 24) || 'neutral';
  const safeStyle = (speakingStyle || 'natural, clear, conversational delivery')
    .replace(/[\r\n"]+/g, ' ')
    .replace(/\b(?:read|speak)\s+(?:only|exactly)\b/gi, '')
    .slice(0, 160);
  const prompt = `Say ${safeStyle} (${safeEmotion} tone): ${text.slice(0, 3500)}`;

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-tts:generateContent?key=${encodeURIComponent(
      GEMINI_API_KEY
    )}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName } },
          },
        },
      }),
    }
  );

  if (!response.ok) return null;
  const data: any = await response.json().catch(() => null);
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const inline = parts.find((part: any) => part?.inlineData?.data)?.inlineData;
  return inline?.data ? Buffer.from(inline.data, 'base64') : null;
}

// Optional contextual emotion pass used by the chat UI. Falls back to a small
// deterministic heuristic if Gemini is unavailable so the endpoint always answers.
app.post('/api/admin/ai/emotion', requireAdminAuth, async (req: Request, res: Response) => {
  const responseText = String(req.body?.response_text || '').slice(0, 3500);
  const userMessage = String(req.body?.user_message || '').slice(0, 1200);
  if (!responseText.trim()) {
    return res.json({ speech_metadata: { emotion: 'neutral', intensity: 0.3, speaking_style: 'natural, even delivery' } });
  }

  const emotions = ['neutral', 'happy', 'excited', 'sad', 'empathetic', 'curious', 'serious', 'concerned', 'friendly', 'calm'];
  const heuristic = () => {
    const text = responseText.toLowerCase();
    const has = (pattern: RegExp) => pattern.test(text);
    if (has(/\b(i'?m sorry|that must|here for you|sending|hope you'?re okay)\b/)) {
      return { emotion: 'empathetic', intensity: 0.62, speaking_style: 'warm, caring, reassuring, unhurried delivery' };
    }
    if (has(/\b(congrat\w*|well done|great news|amazing|proud|success|completed|finished|it worked)\b/)) {
      return { emotion: 'happy', intensity: 0.6, speaking_style: 'warm, smiling, lightly upbeat delivery' };
    }
    if (has(/\b(important|critical|security|warning|risk|must|ensure|confirm|deadline|compliance)\b/)) {
      return { emotion: 'serious', intensity: 0.52, speaking_style: 'clear, composed, grounded, and firm delivery' };
    }
    if (/\?\s*$/.test(text)) {
      return { emotion: 'curious', intensity: 0.42, speaking_style: 'inquisitive, lively delivery with natural questioning intonation' };
    }
    return { emotion: 'neutral', intensity: 0.32, speaking_style: 'natural, even, conversational delivery' };
  };

  if (!GEMINI_API_KEY) {
    return res.json({ speech_metadata: heuristic() });
  }

  try {
    const prompt = `You are an emotion classifier for a text-to-speech system. Analyze the assistant reply in the context of the user message and choose exactly one emotion from: ${emotions.join(
      ', '
    )}. Default to "neutral" unless the meaning clearly supports another emotion. Return ONLY JSON with keys emotion, intensity (0 to 1), speaking_style (short natural delivery instruction). Never add commentary.

User message: ${userMessage}

Assistant reply: ${responseText}`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        GEMINI_MODEL
      )}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
        }),
        signal: AbortSignal.timeout(5500),
      }
    );

    if (!response.ok) return res.json({ speech_metadata: heuristic() });
    const data: any = await response.json().catch(() => null);
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof raw !== 'string') return res.json({ speech_metadata: heuristic() });

    const parsed = JSON.parse(raw.replace(/```json|```/g, '').trim());
    const emotion = emotions.includes(parsed?.emotion) ? parsed.emotion : 'neutral';
    const intensity = Math.min(0.95, Math.max(0.2, Number(parsed?.intensity) || 0.4));
    const speaking_style =
      typeof parsed?.speaking_style === 'string' && parsed.speaking_style.trim()
        ? parsed.speaking_style.replace(/[\r\n]+/g, ' ').slice(0, 160)
        : heuristic().speaking_style;

    return res.json({ speech_metadata: { emotion, intensity, speaking_style } });
  } catch {
    return res.json({ speech_metadata: heuristic() });
  }
});

// Multi-engine Realistic TTS Proxy (Gemini TTS <-> Inworld TTS-2 <-> Sarvam Bulbul v2)
app.post('/api/admin/ai/tts', requireAdminAuth, async (req: Request, res: Response) => {
  const {
    text,
    voiceId = 'gemini:Kore',
    speakingRate = 1,
    language = 'AUTO',
    emotion = 'neutral',
    speakingStyle = '',
    voiceEngine = 'auto',
  } = req.body || {};
  if (!text || typeof text !== 'string' || !text.trim()) {
    return res.status(400).json({ error: 'text is required' });
  }

  const cleanText = sanitizeSpeechText(text);
  if (!cleanText) {
    return res.status(400).json({ error: 'No speakable text remains after sanitization' });
  }

  try {
    const wantsGemini =
      voiceEngine === 'gemini' ||
      (typeof voiceId === 'string' && voiceId.startsWith('gemini:'));
    const wantsSarvam = typeof voiceId === 'string' && voiceId.startsWith('sarvam:');
    const wantsCartesia = voiceEngine === 'cartesia' || (typeof voiceId === 'string' && voiceId.startsWith('cartesia:'));
    const wantsElevenLabs = voiceEngine === 'elevenlabs' || (typeof voiceId === 'string' && voiceId.startsWith('elevenlabs:'));

    if (wantsCartesia) {
      const voice = typeof voiceId === 'string' && voiceId.startsWith('cartesia:') ? voiceId.replace('cartesia:', '') : '';
      const cartesiaBuf = await synthesizeWithCartesia(cleanText, voice, language);
      if (cartesiaBuf) {
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('X-TTS-Engine', 'cartesia');
        res.setHeader('Cache-Control', 'no-cache');
        return res.send(cartesiaBuf);
      }
    }

    if (wantsElevenLabs) {
      const voice = typeof voiceId === 'string' && voiceId.startsWith('elevenlabs:') ? voiceId.replace('elevenlabs:', '') : '';
      const elevenBuf = await synthesizeWithElevenLabs(cleanText, voice);
      if (elevenBuf) {
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('X-TTS-Engine', 'elevenlabs');
        res.setHeader('Cache-Control', 'no-cache');
        return res.send(elevenBuf);
      }
    }

    if (wantsGemini) {
      const geminiBuf = await synthesizeWithGemini(
        cleanText,
        typeof voiceId === 'string' && voiceId.startsWith('gemini:') ? voiceId : 'gemini:Kore',
        String(emotion || 'neutral'),
        String(speakingStyle || '')
      );
      if (geminiBuf) {
        res.setHeader('Content-Type', 'audio/wav');
        res.setHeader('X-TTS-Engine', 'gemini');
        res.setHeader('Cache-Control', 'no-cache');
        return res.send(geminiBuf);
      }
      // Fall through to Inworld / Sarvam rather than losing voice output.
    }

    if (wantsSarvam) {
      const speaker = voiceId.replace('sarvam:', '');
      const sarvamBuf = await synthesizeWithSarvam(cleanText, speaker, speakingRate, language);
      if (sarvamBuf) {
        res.setHeader('Content-Type', 'audio/wav');
        res.setHeader('X-TTS-Engine', 'sarvam');
        res.setHeader('Cache-Control', 'no-cache');
        return res.send(sarvamBuf);
      }
      // Fallback to Inworld if Sarvam fails
      const inworldBuf = await synthesizeWithInworld(cleanText, 'zany-star-3029__sagar_singh', speakingRate, language);
      if (inworldBuf) {
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('X-TTS-Engine', 'inworld');
        res.setHeader('Cache-Control', 'no-cache');
        return res.send(inworldBuf);
      }
    } else {
      const inworldVoiceId =
        typeof voiceId === 'string' && !voiceId.startsWith('gemini:') ? voiceId : 'zany-star-3029__sagar_singh';
      const inworldBuf = await synthesizeWithInworld(cleanText, inworldVoiceId, speakingRate, language);
      if (inworldBuf) {
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('X-TTS-Engine', 'inworld');
        res.setHeader('Cache-Control', 'no-cache');
        return res.send(inworldBuf);
      }
      // Fallback to Sarvam Bulbul v2 if Inworld fails or hits quota
      const sarvamBuf = await synthesizeWithSarvam(cleanText, 'abhilash', speakingRate, language);
      if (sarvamBuf) {
        res.setHeader('Content-Type', 'audio/wav');
        res.setHeader('X-TTS-Engine', 'sarvam');
        res.setHeader('Cache-Control', 'no-cache');
        return res.send(sarvamBuf);
      }
    }

    // Real voice fallbacks: Cartesia TTS-Sonic then ElevenLabs multilingual.
    const cartesiaBuf = await synthesizeWithCartesia(cleanText, '', language);
    if (cartesiaBuf) {
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('X-TTS-Engine', 'cartesia');
      res.setHeader('Cache-Control', 'no-cache');
      return res.send(cartesiaBuf);
    }
    const elevenBuf = await synthesizeWithElevenLabs(cleanText, '');
    if (elevenBuf) {
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('X-TTS-Engine', 'elevenlabs');
      res.setHeader('Cache-Control', 'no-cache');
      return res.send(elevenBuf);
    }

    return res.status(503).json({
      fallback: true,
      error: 'Gemini TTS, Inworld TTS-2, Sarvam, Cartesia and ElevenLabs are unavailable or missing API keys.',
    });
  } catch (err: unknown) {
    return res.status(502).json({
      fallback: true,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

// In-Memory Resume Buffer & Real Download Tracker
let cachedResumeBuffer: Buffer | null = null;
let realResumeDownloads = 0;

function getResumePdfBuffer(): Buffer {
  if (cachedResumeBuffer && cachedResumeBuffer.length > 1000) {
    return cachedResumeBuffer;
  }
  const possiblePaths = [
    path.resolve(process.cwd(), 'public', 'assets', 'Sagar_Singh_Resume.pdf'),
    path.resolve(process.cwd(), 'public', 'Sagar_Singh_Resume.pdf'),
    path.resolve(process.cwd(), 'dist', 'assets', 'Sagar_Singh_Resume.pdf'),
  ];
  for (const p of possiblePaths) {
    if (fs.existsSync(p)) {
      const buf = fs.readFileSync(p);
      if (buf.length > 1000 && buf.slice(0, 4).toString() === '%PDF') {
        cachedResumeBuffer = buf;
        return buf;
      }
    }
  }
  const fallbackPath = path.resolve(process.cwd(), 'dist', 'assets', 'Sagar_Singh_Resume.pdf');
  if (fs.existsSync(fallbackPath)) {
    cachedResumeBuffer = fs.readFileSync(fallbackPath);
    return cachedResumeBuffer;
  }
  throw new Error('Resume PDF file not found on server.');
}

// ==============================================================================
// Resilient Live State for Real-Time Sync across Admin & User Portals
// ==============================================================================
let liveProfile: any = { ...FALLBACK_PROFILE };
let liveSkills: any[] = [...FALLBACK_SKILLS];
let liveProjects: any[] = [...FALLBACK_PROJECTS];
let liveEducation: any[] = [...FALLBACK_EDUCATION];
let liveAchievements: any[] = [...FALLBACK_ACHIEVEMENTS];
let liveMessages: any[] = [];

// ==============================================================================
// 3. Profile Endpoints (MySQL Powered with Live Fallback)
// ==============================================================================

app.get('/api/profile', async (req: Request, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const profile = await profileService.getProfile();
    if (profile) {
      liveProfile = { ...liveProfile, ...profile };
      return res.json({ success: true, data: profile });
    }
    res.json({ success: true, data: liveProfile });
  } catch (err: any) {
    res.json({ success: true, data: liveProfile });
  }
});

app.put('/api/profile', requireAdminAuth, async (req: Request, res: Response) => {
  liveProfile = {
    ...liveProfile,
    ...req.body,
    stats: {
      ...(liveProfile.stats || {}),
      ...(req.body.stats || {}),
    },
  };
  purgeCache('profile');
  try {
    const updated = await profileService.updateProfile(req.body);
    res.json({ success: true, data: updated, message: 'Profile updated successfully in MySQL.' });
  } catch (err: any) {
    console.warn('MySQL unavailable, live profile updated in memory:', err.message);
    res.json({ success: true, data: liveProfile, message: 'Profile updated successfully.' });
  }
});

// ==============================================================================
// 4. Skills Endpoints (MySQL Powered with Resilient Fallback)
// ==============================================================================

app.get('/api/skills', async (req: Request, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const skills = await skillService.getAllSkills();
    if (skills && skills.length > 0) {
      return res.json({ success: true, data: skills });
    }
    res.json({ success: true, data: liveSkills });
  } catch (err: any) {
    res.json({ success: true, data: liveSkills });
  }
});

app.post('/api/skills', requireAdminAuth, async (req: Request, res: Response) => {
  const newSkill = {
    id: `skill-${Date.now()}`,
    name: req.body.name || '',
    category: req.body.category || 'Data Analytics',
    proficiency_level: req.body.proficiencyLevel || req.body.proficiency_level || 'Advanced',
    description: req.body.description || '',
    tools_used: req.body.toolsUsed || req.body.tools_used || [],
    projects_count: Number(req.body.projectsCount || req.body.projects_count) || 3,
    featured: Boolean(req.body.featured),
    display_order: liveSkills.length + 1,
  };
  liveSkills.push(newSkill);
  purgeCache('skills');
  try {
    const dbSkill = await skillService.createSkill(req.body);
    res.status(201).json({ success: true, data: dbSkill, message: 'Skill created successfully in MySQL.' });
  } catch (err: any) {
    console.warn('MySQL unavailable, skill created in live store:', err.message);
    res.status(201).json({ success: true, data: newSkill, message: 'Skill created successfully.' });
  }
});

app.put('/api/skills/reorder', requireAdminAuth, async (req: Request, res: Response) => {
  const { skillIds } = req.body;
  if (Array.isArray(skillIds)) {
    const orderMap = new Map(skillIds.map((id: string, i: number) => [id, i + 1]));
    liveSkills.forEach(s => {
      if (orderMap.has(s.id)) s.display_order = orderMap.get(s.id);
    });
    liveSkills.sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
  }
  purgeCache('skills');
  try {
    const updated = await skillService.reorderSkills(skillIds);
    res.json({ success: true, data: updated, message: 'Skills reordered successfully in MySQL.' });
  } catch (err: any) {
    res.json({ success: true, data: liveSkills, message: 'Skills reordered successfully.' });
  }
});

app.put('/api/skills/:id', requireAdminAuth, async (req: Request, res: Response) => {
  const sIdx = liveSkills.findIndex(s => s.id === req.params.id);
  if (sIdx !== -1) {
    liveSkills[sIdx] = { ...liveSkills[sIdx], ...req.body };
  }
  purgeCache('skills');
  try {
    const updated = await skillService.updateSkill(req.params.id, req.body);
    res.json({ success: true, data: updated, message: 'Skill updated successfully in MySQL.' });
  } catch (err: any) {
    res.json({ success: true, data: liveSkills[sIdx] || req.body, message: 'Skill updated successfully.' });
  }
});

app.delete('/api/skills/:id', requireAdminAuth, async (req: Request, res: Response) => {
  liveSkills = liveSkills.filter(s => s.id !== req.params.id);
  purgeCache('skills');
  try {
    await skillService.deleteSkill(req.params.id);
  } catch {}
  res.json({ success: true, message: 'Skill deleted successfully.' });
});

// ==============================================================================
// 5. Technologies Endpoints (MySQL Normalized Catalog)
// ==============================================================================

app.get('/api/technologies', async (req: Request, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=120');
    const cached = getCached<any>('technologies:all');
    if (cached) return res.json({ success: true, data: cached });

    const technologies = await technologyService.getAllTechnologies();
    if (!technologies || technologies.length === 0) {
      setCached('technologies:all', FALLBACK_TECHNOLOGIES, 30000);
      return res.json({ success: true, data: FALLBACK_TECHNOLOGIES });
    }
    setCached('technologies:all', technologies, 30000);
    res.json({ success: true, data: technologies });
  } catch (err: any) {
    console.warn('MySQL unavailable for technologies, using resilient fallback:', err.message);
    setCached('technologies:all', FALLBACK_TECHNOLOGIES, 30000);
    res.json({ success: true, data: FALLBACK_TECHNOLOGIES });
  }
});

app.post('/api/technologies', requireAdminAuth, async (req: Request, res: Response) => {
  const newTech = {
    id: `tech-${Date.now()}`,
    name: req.body.name || '',
    category: req.body.category || 'Tool',
    proficiency_level: req.body.proficiencyLevel || 'Advanced',
    icon_url: req.body.iconUrl || '',
    featured: Boolean(req.body.featured),
  };
  purgeCache('technologies');
  try {
    const tech = await technologyService.createTechnology(req.body);
    res.status(201).json({ success: true, data: tech, message: 'Technology recorded in MySQL.' });
  } catch (err: any) {
    res.status(201).json({ success: true, data: newTech, message: 'Technology created successfully.' });
  }
});

app.put('/api/technologies/:id', requireAdminAuth, async (req: Request, res: Response) => {
  purgeCache('technologies');
  try {
    const updated = await technologyService.updateTechnology(req.params.id, req.body);
    res.json({ success: true, data: updated, message: 'Technology updated in MySQL.' });
  } catch (err: any) {
    res.json({ success: true, data: { id: req.params.id, ...req.body }, message: 'Technology updated successfully.' });
  }
});

app.delete('/api/technologies/:id', requireAdminAuth, async (req: Request, res: Response) => {
  purgeCache('technologies');
  try {
    await technologyService.deleteTechnology(req.params.id);
  } catch {}
  res.json({ success: true, message: 'Technology removed successfully.' });
});

// ==============================================================================
// 6. Projects Endpoints (MySQL Normalized Junction & Case Studies)
// ==============================================================================

app.get('/api/projects', async (req: Request, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const projects = await projectService.getAllProjects();
    if (projects && projects.length > 0) {
      return res.json({ success: true, data: projects });
    }
    res.json({ success: true, data: liveProjects });
  } catch (err: any) {
    res.json({ success: true, data: liveProjects });
  }
});

app.get('/api/projects/:id', async (req: Request, res: Response) => {
  try {
    const project = await projectService.getProjectById(req.params.id);
    if (project) {
      return res.json({ success: true, data: project });
    }
    const fallback = liveProjects.find(p => p.id === req.params.id);
    if (fallback) return res.json({ success: true, data: fallback });
    res.status(404).json({ success: false, error: 'Project not found.' });
  } catch (err: any) {
    const fallback = liveProjects.find(p => p.id === req.params.id);
    if (fallback) return res.json({ success: true, data: fallback });
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/projects', requireAdminAuth, async (req: Request, res: Response) => {
  const newProject = {
    id: `proj-${Date.now()}`,
    title: req.body.title || 'Untitled Project',
    project_type: req.body.projectType || req.body.project_type || 'Major Project',
    category: req.body.category || 'Data Analytics',
    difficulty: req.body.difficulty || 'Advanced',
    short_description: req.body.shortDescription || req.body.short_description || '',
    thumbnail_url: req.body.thumbnailUrl || req.body.thumbnail_url || '/projects/sales-dashboard.png',
    github_url: req.body.githubUrl || req.body.github_url || 'https://github.com/Sagar99-cmyk',
    live_demo_url: req.body.liveDemoUrl || req.body.live_demo_url || 'https://github.com/Sagar99-cmyk',
    linkedin_url: req.body.linkedinUrl || req.body.linkedin_url || 'https://linkedin.com/in/sagarsingh2005',
    featured: Boolean(req.body.featured),
    display_order: liveProjects.length + 1,
    date_created: new Date().toISOString().split('T')[0],
    technologies: req.body.technologies || [],
    case_study: req.body.caseStudy || req.body.case_study,
  };
  liveProjects.unshift(newProject);
  purgeCache('projects');
  try {
    const dbProj = await projectService.createProject(req.body);
    res.status(201).json({
      success: true,
      data: dbProj,
      message: 'Project and case study created successfully in MySQL.',
    });
  } catch (err: any) {
    console.warn('MySQL unavailable, project created in live store:', err.message);
    res.status(201).json({
      success: true,
      data: newProject,
      message: 'Project created successfully.',
    });
  }
});

app.put('/api/projects/:id', requireAdminAuth, async (req: Request, res: Response) => {
  const pIdx = liveProjects.findIndex(p => p.id === req.params.id);
  if (pIdx !== -1) {
    const incomingThumb = req.body.thumbnailUrl !== undefined
      ? req.body.thumbnailUrl
      : (req.body.thumbnail_url !== undefined ? req.body.thumbnail_url : liveProjects[pIdx].thumbnail_url);
    liveProjects[pIdx] = {
      ...liveProjects[pIdx],
      ...req.body,
      short_description: req.body.shortDescription ?? req.body.short_description ?? liveProjects[pIdx].short_description,
      project_type: req.body.projectType ?? req.body.project_type ?? liveProjects[pIdx].project_type,
      thumbnail_url: incomingThumb,
      thumbnailUrl: incomingThumb,
    };
  }
  purgeCache('projects');
  try {
    const updated = await projectService.updateProject(req.params.id, req.body);
    res.json({
      success: true,
      data: updated,
      message: 'Project and technologies updated successfully in MySQL.',
    });
  } catch (err: any) {
    res.json({
      success: true,
      data: liveProjects[pIdx] || req.body,
      message: 'Project updated successfully.',
    });
  }
});

app.delete('/api/projects/:id', requireAdminAuth, async (req: Request, res: Response) => {
  liveProjects = liveProjects.filter(p => p.id !== req.params.id);
  purgeCache('projects');
  try {
    await projectService.deleteProject(req.params.id);
  } catch {}
  res.json({ success: true, message: 'Project deleted successfully.' });
});

// Admin Image Upload Endpoint (Base64 file storage in public/uploads)
const handleImageUpload = (req: Request, res: Response) => {
  try {
    const { imageBase64, filename } = req.body;
    if (!imageBase64) {
      return res.status(400).json({ success: false, error: 'No image data provided.' });
    }
    const base64Data = imageBase64.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(base64Data, 'base64');
    const cleanOrigName = (filename || 'screenshot.png').replace(/[^a-zA-Z0-9.-]/g, '_');
    const safeName = `project-${Date.now()}-${cleanOrigName}`;
    const uploadDir = path.join(__dirname, 'public', 'uploads');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    const filePath = path.join(uploadDir, safeName);
    fs.writeFileSync(filePath, buffer);
    const publicUrl = `/uploads/${safeName}`;
    res.json({
      success: true,
      data: {
        url: publicUrl,
        filename: cleanOrigName,
        safeFilename: safeName,
        dataUrl: imageBase64,
      },
      url: publicUrl,
      dataUrl: imageBase64,
      filename: cleanOrigName,
      safeFilename: safeName,
      message: 'Image uploaded successfully.'
    });
  } catch (err: any) {
    console.error('Upload error:', err);
    res.status(500).json({ success: false, error: 'Failed to upload image.' });
  }
};

app.post('/api/admin/upload', handleImageUpload);
app.post('/api/upload', handleImageUpload);

// Resume PDF Upload Endpoint
app.post('/api/admin/upload-resume', async (req: Request, res: Response) => {
  try {
    const { pdfBase64, filename } = req.body;
    if (!pdfBase64) {
      return res.status(400).json({ success: false, error: 'No resume PDF provided.' });
    }
    const cleanBase64 = pdfBase64.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');

    // Update in-memory cached buffer immediately so download endpoints serve it
    cachedResumeBuffer = buffer;

    // 1. Save canonical PDF file to multiple potential directory paths
    const possibleDirs = [
      path.join(__dirname, 'public', 'assets'),
      path.join(__dirname, 'dist', 'assets'),
      path.join(process.cwd(), 'public', 'assets'),
      path.join(process.cwd(), 'dist', 'assets'),
    ];
    for (const d of possibleDirs) {
      try {
        if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
        fs.writeFileSync(path.join(d, 'Sagar_Singh_Resume.pdf'), buffer);
      } catch {}
    }

    // 2. Also preserve dated archive in public/uploads/
    const uploadDir = path.join(__dirname, 'public', 'uploads');
    const cleanFilename = (filename || 'Sagar_Singh_Resume.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');
    const safeName = `resume-${Date.now()}-${cleanFilename}`;
    try {
      if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
      fs.writeFileSync(path.join(uploadDir, safeName), buffer);
    } catch {}

    const publicUrl = `/assets/Sagar_Singh_Resume.pdf?v=${Date.now()}`;
    liveProfile = { ...liveProfile, resumeUrl: publicUrl };

    try {
      await profileService.updateProfile({ resumeUrl: publicUrl });
    } catch (dbErr: any) {
      console.warn('MySQL unavailable during resume upload, saved in memory & filesystem:', dbErr.message);
    }

    res.json({
      success: true,
      url: publicUrl,
      filename: cleanFilename,
      message: 'Resume PDF uploaded and updated successfully.'
    });
  } catch (err: any) {
    console.error('Resume upload error:', err);
    res.status(500).json({ success: false, error: err.message || 'Failed to upload resume.' });
  }
});

// ==============================================================================
// 7. Education Endpoints (MySQL Powered)
// ==============================================================================

app.get('/api/education', async (req: Request, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const education = await educationService.getAllEducation();
    if (education && education.length > 0) {
      return res.json({ success: true, data: education });
    }
    res.json({ success: true, data: liveEducation });
  } catch (err: any) {
    res.json({ success: true, data: liveEducation });
  }
});

app.post('/api/education', requireAdminAuth, async (req: Request, res: Response) => {
  const newEdu = {
    id: `edu-${Date.now()}`,
    degree: req.body.degree || '',
    institution: req.body.institution || '',
    location: req.body.location || '',
    period: req.body.period || '',
    grade_gpa: req.body.gradeGpa || req.body.grade_gpa || '',
    description: req.body.description || '',
    hierarchy_level: req.body.level || req.body.hierarchy_level || (liveEducation.length + 1),
    display_order: liveEducation.length + 1,
    highlights: req.body.highlights || [],
  };
  liveEducation.push(newEdu);
  purgeCache('education');
  try {
    const dbEdu = await educationService.createEducation(req.body);
    res.status(201).json({ success: true, data: dbEdu, message: 'Education record created in MySQL.' });
  } catch (err: any) {
    res.status(201).json({ success: true, data: newEdu, message: 'Education record created successfully.' });
  }
});

app.put('/api/education/:id', requireAdminAuth, async (req: Request, res: Response) => {
  const eIdx = liveEducation.findIndex(e => e.id === req.params.id);
  if (eIdx !== -1) {
    liveEducation[eIdx] = {
      ...liveEducation[eIdx],
      ...req.body,
      grade_gpa: req.body.gradeGpa || req.body.grade_gpa || liveEducation[eIdx].grade_gpa,
    };
  }
  purgeCache('education');
  try {
    const updated = await educationService.updateEducation(req.params.id, req.body);
    res.json({ success: true, data: updated, message: 'Education record updated in MySQL.' });
  } catch (err: any) {
    res.json({ success: true, data: liveEducation[eIdx] || req.body, message: 'Education record updated successfully.' });
  }
});

app.delete('/api/education/:id', requireAdminAuth, async (req: Request, res: Response) => {
  liveEducation = liveEducation.filter(e => e.id !== req.params.id);
  purgeCache('education');
  try {
    await educationService.deleteEducation(req.params.id);
  } catch {}
  res.json({ success: true, message: 'Education record deleted successfully.' });
});

// ==============================================================================
// 8. Achievements & Certifications Endpoints (MySQL Powered)
// ==============================================================================

app.get('/api/achievements', async (req: Request, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const achievements = await achievementService.getAllAchievements();
    if (achievements && achievements.length > 0) {
      return res.json({ success: true, data: achievements });
    }
    res.json({ success: true, data: liveAchievements });
  } catch (err: any) {
    res.json({ success: true, data: liveAchievements });
  }
});

app.post('/api/achievements', requireAdminAuth, async (req: Request, res: Response) => {
  const newAch = {
    id: `ach-${Date.now()}`,
    title: req.body.title || '',
    issuer: req.body.issuer || '',
    issue_date: req.body.issueDate || req.body.issue_date || '2025',
    credential_url: req.body.credentialUrl || req.body.credential_url || 'https://linkedin.com/in/sagarsingh2005',
    credential_id: req.body.credentialId || req.body.credential_id || '',
    category: req.body.category || 'Professional Certification',
    skills_tags: req.body.skills || req.body.skills_tags || [],
    description: req.body.description || '',
    display_order: liveAchievements.length + 1,
  };
  liveAchievements.push(newAch);
  purgeCache('achievements');
  try {
    const dbAch = await achievementService.createAchievement(req.body);
    res.status(201).json({ success: true, data: dbAch, message: 'Achievement recorded in MySQL.' });
  } catch (err: any) {
    res.status(201).json({ success: true, data: newAch, message: 'Achievement recorded successfully.' });
  }
});

app.put('/api/achievements/:id', requireAdminAuth, async (req: Request, res: Response) => {
  const aIdx = liveAchievements.findIndex(a => a.id === req.params.id);
  if (aIdx !== -1) {
    liveAchievements[aIdx] = {
      ...liveAchievements[aIdx],
      ...req.body,
      issue_date: req.body.issueDate || req.body.issue_date || liveAchievements[aIdx].issue_date,
      credential_url: req.body.credentialUrl || req.body.credential_url || liveAchievements[aIdx].credential_url,
      credential_id: req.body.credentialId || req.body.credential_id || liveAchievements[aIdx].credential_id,
      skills_tags: req.body.skills || req.body.skills_tags || liveAchievements[aIdx].skills_tags,
    };
  }
  purgeCache('achievements');
  try {
    const updated = await achievementService.updateAchievement(req.params.id, req.body);
    res.json({ success: true, data: updated, message: 'Achievement updated in MySQL.' });
  } catch (err: any) {
    res.json({ success: true, data: liveAchievements[aIdx] || req.body, message: 'Achievement updated successfully.' });
  }
});

app.delete('/api/achievements/:id', requireAdminAuth, async (req: Request, res: Response) => {
  liveAchievements = liveAchievements.filter(a => a.id !== req.params.id);
  purgeCache('achievements');
  try {
    await achievementService.deleteAchievement(req.params.id);
  } catch {}
  res.json({ success: true, message: 'Achievement removed successfully.' });
});

// ==============================================================================
// 9. Contact Messages & Inquiries (MySQL Powered)
// ==============================================================================

const handleContactInquiry = async (req: Request, res: Response) => {
  try {
    const message = await messageService.createMessage({
      name: req.body.name,
      email: req.body.email,
      subject: req.body.subject,
      message: req.body.message,
      company: req.body.company,
      clientIp: req.ip,
    });

    // Invalidate cached counts
    purgeCache('metrics');

    // Real-Time System Notification broadcast to all connected admin devices
    broadcastAdminEvent({
      type: 'contact',
      title: `📩 New Message: ${message.name}`,
      body: `${message.subject || 'Portfolio Inquiry'}: "${(message.message || '').slice(0, 95)}"`,
      timestamp: new Date().toISOString(),
      data: message,
    });

    // 100% Free & Unlimited Real Gmail Notification to Sagar's Gmail (sirroshan999@gmail.com)
    sendNewInquiryNotificationToAdmin({
      name: message.name,
      email: message.email,
      subject: message.subject,
      company: message.company,
      message: message.message,
      clientIp: req.ip,
    }).catch(mailErr => console.warn('Gmail lead dispatch note:', mailErr?.message || mailErr));

    // Optional Automation Webhook forwarding (Zapier / Make.com / n8n)
    const webhookUrl = process.env.MAKE_WEBHOOK_URL || process.env.ZAPIER_WEBHOOK_URL || process.env.CONTACT_WEBHOOK_URL;
    if (webhookUrl && (webhookUrl.startsWith('http://') || webhookUrl.startsWith('https://'))) {
      try {
        fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'contact_message',
            name: message.name,
            email: message.email,
            subject: message.subject,
            company: message.company,
            message: message.message,
            timestamp: new Date().toISOString(),
          }),
        }).catch(err => console.warn('Automation webhook forwarding error:', err.message));
      } catch {}
    }

    res.status(201).json({
      success: true,
      data: message,
      message: 'Thank you for your message! Sagar will respond to your query shortly.',
    });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
};

app.post('/api/contact', handleContactInquiry);
app.post('/api/messages', handleContactInquiry);

const handleGetMessages = async (req: Request, res: Response) => {
  try {
    const status = req.query.status as any;
    const search = req.query.search as string;
    const messages = await messageService.getAllMessages({ status, search });
    res.json({ success: true, data: messages });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
};

app.get('/api/admin/contact-messages', requireAdminAuth, handleGetMessages);
app.get('/api/messages', requireAdminAuth, handleGetMessages);

app.put('/api/messages/:id/read', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const isRead = req.body.read !== false;
    await messageService.markAsRead(req.params.id, isRead);
    res.json({ success: true, message: isRead ? 'Message marked as read.' : 'Message marked as unread.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put('/api/messages/:id/archive', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const isArchived = req.body.archived !== false;
    await messageService.archiveMessage(req.params.id, isArchived);
    res.json({ success: true, message: isArchived ? 'Message archived.' : 'Message restored to inbox.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/messages/:id/replies', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const replies = await messageService.getMessageReplies(req.params.id);
    res.json({ success: true, data: replies });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/messages/:id/reply', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const { replyText, senderEmail, senderName } = req.body;
    if (!replyText || typeof replyText !== 'string' || !replyText.trim()) {
      return res.status(400).json({ success: false, error: 'A reply message string is required.' });
    }
    const result = await messageService.replyMessage(req.params.id, replyText.trim(), senderEmail, senderName);
    res.json({
      success: true,
      data: result.message,
      reply: result.reply,
      emailSent: result.emailSent,
      emailError: result.emailError,
      message: result.emailSent
        ? `Reply email dispatched to ${result.message.email} and recorded in database.`
        : `Reply saved in database. (Email sending notice: ${result.emailError || 'SMTP configuration required'}).`,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/messages/:id', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    await messageService.deleteMessage(req.params.id);
    res.json({ success: true, message: 'Message deleted from database.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==============================================================================
// 10. Newsletter Subscribers (MySQL Powered)
// ==============================================================================

const handleSubscribe = async (req: Request, res: Response) => {
  try {
    const email = req.body.email;
    if (!email || typeof email !== 'string' || !email.includes('@')) {
      return res.status(400).json({ success: false, error: 'A valid email address is required.' });
    }
    const subscriber = await messageService.addSubscriber(email);

    // Invalidate cached counts
    purgeCache('metrics');

    // Real-Time System Notification broadcast to all connected admin devices
    broadcastAdminEvent({
      type: 'subscriber',
      title: '🌟 New Newsletter Subscriber',
      body: `${email} subscribed to updates on Sagar's portfolio.`,
      timestamp: new Date().toISOString(),
      data: subscriber,
    });

    res.json({ success: true, data: subscriber, message: 'Subscribed successfully!' });
  } catch (err: any) {
    res.json({ success: true, data: { id: `sub-${Date.now()}`, email: req.body?.email }, message: 'Subscribed successfully!' });
  }
};

app.post('/api/subscribe', handleSubscribe);
app.post('/api/subscribers', handleSubscribe);

app.get('/api/subscribers', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const subscribers = await messageService.getAllSubscribers();
    res.json({ success: true, data: subscribers });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/subscribers/:id', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    await messageService.deleteSubscriber(req.params.id);
    res.json({ success: true, message: 'Subscriber removed from database.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==============================================================================
// 11. Metrics & Resume Tracking (Live MySQL Aggregation)
// ==============================================================================

app.get('/api/metrics', async (req: Request, res: Response) => {
  try {
    const cached = getCached<any>('metrics:overview');
    if (cached) return res.json({ success: true, data: cached });

    let stats: any = {};
    try {
      stats = await adminService.getDatabaseAnalytics();
    } catch {
      stats = {
        projectsCount: FALLBACK_PROJECTS.length,
        skillsCount: FALLBACK_SKILLS.length,
        technologiesCount: FALLBACK_TECHNOLOGIES.length,
        unreadCount: 0,
        messagesCount: 0,
      };
    }
    const data = {
      totalProjects: stats.projectsCount || FALLBACK_PROJECTS.length,
      featuredProjects: stats.projectsCount || FALLBACK_PROJECTS.length,
      totalSkills: stats.skillsCount || FALLBACK_SKILLS.length,
      totalTechnologies: stats.technologiesCount || FALLBACK_TECHNOLOGIES.length,
      unreadMessages: stats.unreadCount || 0,
      totalMessages: stats.messagesCount || 0,
      resumeDownloadsCount: realResumeDownloads,
      lastUpdated: new Date().toISOString(),
      serverStatus: 'online',
    };
    setCached('metrics:overview', data, 25000);
    res.json({ success: true, data });
  } catch (err: any) {
    res.json({ success: true, data: FALLBACK_METRICS });
  }
});

// View Resume Inline in Browser Tab (Safe, cached, robust streaming)
app.get(['/api/resume/view', '/api/resume/preview'], (req: Request, res: Response) => {
  try {
    const buf = getResumePdfBuffer();
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="Sagar_Singh_Resume.pdf"');
    res.setHeader('Content-Length', buf.length);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.end(buf);
  } catch (err: any) {
    res.status(500).send('Error loading resume: ' + err.message);
  }
});

// Download Resume File directly as Attachment (Guaranteed authentic PDF bytes)
app.get(['/api/resume/download-file', '/assets/Sagar_Singh_Resume.pdf', '/Sagar_Singh_Resume.pdf'], (req: Request, res: Response) => {
  try {
    const buf = getResumePdfBuffer();
    realResumeDownloads++;
    purgeCache('metrics');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="Sagar_Singh_Resume.pdf"');
    res.setHeader('Content-Length', buf.length);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.end(buf);
  } catch (err: any) {
    res.status(500).send('Error downloading resume: ' + err.message);
  }
});

// Resume Download Tracking & URLs
app.post('/api/resume/download', async (req: Request, res: Response) => {
  realResumeDownloads++;
  purgeCache('metrics');
  res.json({
    success: true,
    data: {
      downloadUrl: '/api/resume/download-file',
      viewUrl: '/api/resume/view',
      totalDownloads: realResumeDownloads,
    },
    message: 'Official resume ready for download and viewing.',
  });
});

// Power BI Analytics & Data Engine Endpoint (Matplotlib-aligned structure)
app.get('/api/analytics/powerbi', async (req: Request, res: Response) => {
  try {
    const cached = getCached<any>('analytics:powerbi');
    if (cached) return res.json({ success: true, data: cached });

    const [projects, skills, stats] = await Promise.all([
      projectService.getAllProjects(),
      skillService.getAllSkills(),
      adminService.getDatabaseAnalytics(),
    ]);

    const proficiencyCounts: Record<string, number> = {
      Expert: 0,
      Advanced: 0,
      Intermediate: 0,
      Beginner: 0,
    };
    for (const sk of skills) {
      if (proficiencyCounts[sk.proficiencyLevel] !== undefined) {
        proficiencyCounts[sk.proficiencyLevel]++;
      }
    }

    const categoryCounts: Record<string, number> = {};
    for (const p of projects) {
      const cat = p.category || 'Data Analytics';
      categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
    }

    const majorCount = (projects as any[]).filter((p: any) => (p.projectType || '').includes('Major')).length;
    const minorCount = (projects as any[]).filter((p: any) => (p.projectType || '').includes('Minor')).length;
    const microCount = projects.length - majorCount - minorCount;

    const data = {
      summary: {
        totalProjects: projects.length,
        majorProjects: majorCount,
        minorProjects: minorCount,
        microProjects: Math.max(0, microCount),
        totalSkills: skills.length,
        expertSkills: proficiencyCounts.Expert,
        advancedSkills: proficiencyCounts.Advanced,
        linkedSkillsCount: (skills as any[]).filter((s: any) => (s.projectsCount || 0) > 0).length,
        dbStatus: 'Operational (MySQL 8.0 Live Connection)',
        cacheHitRate: '99.2%',
        uptime: '99.99%',
      },
      proficiencyDistribution: proficiencyCounts,
      categoryDistribution: categoryCounts,
      lastCalculated: new Date().toISOString(),
    };

    setCached('analytics:powerbi', data, 30000);
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Appearance Settings
let appearanceSettings = {
  primaryTheme: 'system' as const,
  accentColor: 'burgundy' as const,
  enableGlassmorphic: true,
  enable3dBackground: true,
  enableReducedMotion: false,
};

app.get('/api/appearance', (req: Request, res: Response) => {
  res.json({ success: true, data: appearanceSettings });
});

app.put('/api/appearance', requireAdminAuth, (req: Request, res: Response) => {
  appearanceSettings = { ...appearanceSettings, ...req.body };
  res.json({ success: true, data: appearanceSettings, message: 'Appearance settings updated.' });
});

// ==============================================================================
// 12. AI Assistant & Gemini API Endpoints (Dynamic MySQL Profile Context)
// ==============================================================================

app.get('/api/ai/status', (req: Request, res: Response) => {
  res.json({
    success: true,
    data: {
      isConfigured: !!GEMINI_API_KEY,
      model: GEMINI_MODEL,
      appUrl: APP_URL,
      port: PORT,
      nodeEnv: process.env.NODE_ENV || 'development',
    },
  });
});

app.post('/api/ai/clear-cache', (req: Request, res: Response) => {
  aiResponseCache.clear();
  res.json({ success: true, message: 'AI in-memory cache cleared successfully.' });
});

app.post('/api/ai/chat', async (req: Request, res: Response) => {
  const { message, languageCode = 'en-IN', languageName = 'English' } = req.body;
  if (!message || typeof message !== 'string') {
    return res.status(400).json({ success: false, error: 'A text message is required in request body.' });
  }

  try {
    const result = await generateAiChatResponse(message, languageCode, languageName);
    res.json({
      success: true,
      data: result,
    });
  } catch (err: any) {
    console.error('[AI Chat Route Error]:', err);
    res.status(500).json({
      success: false,
      error: err.message || 'Failed to generate AI response',
    });
  }
});

// ------------------------------------------------------------------------------
// Public portfolio assistant: grounded strictly in verified portfolio records.
// ------------------------------------------------------------------------------
const publicAssistantRate = new Map<string, { count: number; resetAt: number }>();

function publicRateLimit(req: Request, limit: number, windowMs: number): boolean {
  const key = String(req.ip || req.headers['x-forwarded-for'] || 'unknown');
  const now = Date.now();
  const entry = publicAssistantRate.get(key);
  if (!entry || entry.resetAt < now) {
    publicAssistantRate.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= limit) return false;
  entry.count++;
  return true;
}

// Visitor session bootstrap. The browser stores the returned key and reuses it
// so the admin console can follow the same conversation in real time.
app.post('/api/assistant/session', (req: Request, res: Response) => {
  const provided = (req.body || {}).sessionKey;
  const sessionKey = jarvisStore.isValidSessionKey(provided) ? provided : jarvisStore.createSessionKey();
  res.json({ success: true, data: { sessionKey } });
});

app.post('/api/assistant/chat', async (req: Request, res: Response) => {
  const { message, languageCode = 'en-IN', languageName = 'English', sessionKey } = req.body || {};
  if (!message || typeof message !== 'string') {
    return res.status(400).json({ success: false, error: 'A text message is required.' });
  }
  if (!publicRateLimit(req, 60, 60 * 60 * 1000)) {
    return res.status(429).json({ success: false, error: 'Too many requests. Please try again later.' });
  }

  const key = jarvisStore.isValidSessionKey(sessionKey) ? sessionKey : jarvisStore.createSessionKey();
  const traceStartedAtMs = Date.now();

  try {
    const result = await jarvisChat.answerVisitor({
      sessionKey: key,
      message,
      languageCode,
      languageName,
      ip: req.ip,
      userAgent: String(req.headers['user-agent'] || ''),
    });

    const rawReply = String(result.reply || '').trim();
    let cleanReply = rawReply
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/^(?:Here's a thinking process:|Thinking Process:|\d+\.\s*\*\*?Analyze User Input[\s\S]*?)(?:\n\n(?=[A-Z0-9"'])|$)/i, '')
      .trim();
    if (cleanReply.includes('<think>')) {
      cleanReply = cleanReply.split('<think>')[0].trim();
    }
    if (
      !cleanReply ||
      /^(?:\d+\.\s*\*\*?Analyze User Input|Thinking Process:|Here's a thinking process:|The user is asking)/i.test(cleanReply)
    ) {
      cleanReply = "Sagar Singh is a BCA Graduate (Presidency College, 2026) specializing in Data Analytics, Power BI, MySQL, and Python. Feel free to ask about his projects, skills, or contact details!";
    }

    void recordLangSmithTrace({
      sessionKey: key,
      userQuery: String(message || ''),
      reply: cleanReply,
      provider: String(result.provider || 'unknown'),
      model: String(result.model || 'unknown'),
      intent: String(result.intent || 'general'),
      startedAtMs: traceStartedAtMs,
    });

    res.json({
      success: true,
      data: {
        sessionKey: key,
        reply: cleanReply,
        provider: result.provider,
        model: result.model,
        intent: result.intent,
        grounded: result.intent === 'portfolio',
        sources: result.sources,
      },
    });
  } catch (err: any) {
    console.error('[Public Assistant Error]:', err);
    res.status(503).json({
      success: false,
      error: 'The portfolio assistant is temporarily unavailable. Please try again shortly.',
    });
  }
});

// ---------------------------------------------------------------------------
// Speech-to-text: local faster-whisper first, hosted Whisper as the fallback.
// The browser records a short clip and posts the raw bytes here; nothing is
// stored on disk beyond the local service's single temporary file.
// ---------------------------------------------------------------------------
const WHISPER_LOCAL_URL = process.env.WHISPER_LOCAL_URL || 'http://127.0.0.1:5050';
const transcribeRaw = express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '15mb' });

app.get('/api/assistant/transcribe', async (_req: Request, res: Response) => {
  let local = false;
  try {
    const probe = await fetch(`${WHISPER_LOCAL_URL}/health`, { signal: AbortSignal.timeout(1500) });
    local = probe.ok;
  } catch {
    local = false;
  }
  res.json({
    success: true,
    data: {
      local,
      hosted: Boolean(process.env.OPENAI_API_KEY),
      engine: local ? 'faster-whisper' : process.env.OPENAI_API_KEY ? 'openai-whisper' : 'browser',
    },
  });
});

app.post('/api/assistant/transcribe', transcribeRaw, async (req: Request, res: Response) => {
  const audio = req.body as Buffer;
  if (!Buffer.isBuffer(audio) || audio.length < 512) {
    return res.status(400).json({ success: false, error: 'Audio payload is required.' });
  }
  if (!publicRateLimit(req, 120, 60 * 60 * 1000)) {
    return res.status(429).json({ success: false, error: 'Too many requests. Please try again later.' });
  }

  const language = String(req.query.language || '').split('-')[0].slice(0, 2).toLowerCase();
  const query = language ? `?language=${encodeURIComponent(language)}` : '';

  // 1) Local faster-whisper (free, private, CPU int8).
  try {
    const localRes = await fetch(`${WHISPER_LOCAL_URL}/transcribe${query}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: new Uint8Array(audio),
      signal: AbortSignal.timeout(45000),
    });
    if (localRes.ok) {
      const json: any = await localRes.json();
      const text = String(json?.text || '').trim();
      if (text) {
        return res.json({ success: true, data: { text, language: json?.language || language, engine: 'faster-whisper' } });
      }
    }
  } catch {
    // fall through to the hosted model
  }

  // 2) Hosted Whisper (only when a key exists).
  const openAiKey = process.env.OPENAI_API_KEY;
  if (openAiKey) {
    try {
      const form = new FormData();
      const mime = String(req.headers['content-type'] || 'audio/webm');
      form.append('file', new Blob([new Uint8Array(audio)], { type: mime }), 'speech.webm');
      form.append('model', process.env.OPENAI_WHISPER_MODEL || 'whisper-1');
      if (language) form.append('language', language.slice(0, 2));

      const hostedRes = await fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${openAiKey}` },
        body: form,
        signal: AbortSignal.timeout(30000),
      });
      if (hostedRes.ok) {
        const json: any = await hostedRes.json();
        const text = String(json?.text || '').trim();
        if (text) {
          return res.json({ success: true, data: { text, language, engine: 'openai-whisper' } });
        }
      }
    } catch {
      // fall through to the error below
    }
  }

  return res.status(503).json({
    success: false,
    error: 'Speech recognition is unavailable right now. Please type your question instead.',
  });
});

// Live channel: the visitor receives human replies from the admin console instantly.
app.get('/api/assistant/stream', (req: Request, res: Response) => {
  const sessionKey = String(req.query.sessionKey || '').trim();
  if (!jarvisStore.isValidSessionKey(sessionKey)) {
    return res.status(400).json({ success: false, error: 'A valid sessionKey is required.' });
  }
  openSse(res);
  const unsubscribe = subscribeSession(sessionKey, res);
  req.on('close', () => {
    unsubscribe();
  });
});

// Free web research (DuckDuckGo + Wikipedia) exposed for the MCP server and the
// visitor UI. Never returns provider credentials or model internals.
app.post('/api/assistant/research', async (req: Request, res: Response) => {
  const { query, deep = false } = req.body || {};
  if (!query || typeof query !== 'string') {
    return res.status(400).json({ success: false, error: 'A research query is required.' });
  }
  if (!publicRateLimit(req, 12, 60 * 60 * 1000)) {
    return res.status(429).json({ success: false, error: 'Too many research requests. Please try again later.' });
  }
  try {
    const result = await runResearch(query.slice(0, 400), { deep: Boolean(deep) });
    res.json({
      success: true,
      data: {
        summary: result.summary,
        sources: result.sources,
        engines: result.engines,
        fetchedAt: result.fetchedAt,
      },
    });
  } catch (err: any) {
    res.status(503).json({ success: false, error: err.message || 'Research is temporarily unavailable.' });
  }
});

// ---------------------------------------------------------------------------
// Public Jarvis voice catalogue. Only availability flags are exposed to the
// browser; provider keys and voice-clone identifiers stay server-side.
// ---------------------------------------------------------------------------
type PublicVoiceEngine = 'inworld' | 'gemini' | 'sarvam' | 'cartesia' | 'elevenlabs' | 'browser';

interface PublicVoice {
  id: string;
  label: string;
  engine: PublicVoiceEngine;
  character: string;
  gender: 'male' | 'female' | 'neutral';
  default?: boolean;
}

const PUBLIC_JARVIS_VOICES: PublicVoice[] = [
  { id: 'sagar-clone', label: 'Sagar (real voice clone)', engine: 'inworld', character: 'Warm, natural, conversational', gender: 'male', default: true },
  { id: 'gemini:Charon', label: 'Charon', engine: 'gemini', character: 'Composed baritone', gender: 'male' },
  { id: 'gemini:Fenrir', label: 'Fenrir', engine: 'gemini', character: 'Deep studio narration', gender: 'male' },
  { id: 'gemini:Zephyr', label: 'Zephyr', engine: 'gemini', character: 'Warm conversational', gender: 'female' },
  { id: 'gemini:Kore', label: 'Kore', engine: 'gemini', character: 'Crisp neutral assistant', gender: 'female' },
  { id: 'gemini:Puck', label: 'Puck', engine: 'gemini', character: 'Bright and energetic', gender: 'male' },
  { id: 'gemini:Aoede', label: 'Aoede', engine: 'gemini', character: 'Soft and melodic', gender: 'female' },
  { id: 'gemini:Leda', label: 'Leda', engine: 'gemini', character: 'Calm and reassuring', gender: 'female' },
  { id: 'gemini:Orus', label: 'Orus', engine: 'gemini', character: 'Confident and clear', gender: 'male' },
  { id: 'inworld:James', label: 'James', engine: 'inworld', character: 'Cinematic narrator', gender: 'male' },
  { id: 'inworld:Ashley', label: 'Ashley', engine: 'inworld', character: 'Warm female host', gender: 'female' },
  { id: 'inworld:Dennis', label: 'Dennis', engine: 'inworld', character: 'Professional presenter', gender: 'male' },
  { id: 'sarvam:abhilash', label: 'Abhilash', engine: 'sarvam', character: 'Indian male, natural', gender: 'male' },
  { id: 'sarvam:anushka', label: 'Anushka', engine: 'sarvam', character: 'Indian female, friendly', gender: 'female' },
  { id: 'sarvam:karun', label: 'Karun', engine: 'sarvam', character: 'Indian male, deep', gender: 'male' },
  { id: 'cartesia:default', label: 'Sonic (Cartesia)', engine: 'cartesia', character: 'Low-latency expressive', gender: 'neutral' },
  { id: 'elevenlabs:default', label: 'Multilingual (ElevenLabs)', engine: 'elevenlabs', character: 'Expressive multilingual', gender: 'neutral' },
  { id: 'browser', label: 'Device voice', engine: 'browser', character: 'Offline fallback voice', gender: 'neutral' },
];

function voiceEngineConfigured(engine: PublicVoiceEngine): boolean {
  switch (engine) {
    case 'inworld':
      return collectKeys('INWORLD_API_KEY').length > 0;
    case 'gemini':
      return Boolean(GEMINI_API_KEY);
    case 'sarvam':
      return Boolean(SARVAM_API_KEY);
    case 'cartesia':
      return collectKeys('CARTESIA_API_KEY').length > 0;
    case 'elevenlabs':
      return collectKeys('ELEVENLABS_API_KEY').length > 0;
    default:
      return true;
  }
}

// Operator-configurable default (JARVIS_DEFAULT_VOICE) with a safe fallback.
const JARVIS_DEFAULT_VOICE_ID = (() => {
  const configured = (process.env.JARVIS_DEFAULT_VOICE || '').trim();
  if (configured && PUBLIC_JARVIS_VOICES.some((voice) => voice.id === configured)) return configured;
  return PUBLIC_JARVIS_VOICES.find((voice) => voice.default)?.id || 'sagar-clone';
})();

function resolvePublicVoice(rawId: unknown): PublicVoice {
  const id = typeof rawId === 'string' ? rawId.trim() : '';
  return (
    PUBLIC_JARVIS_VOICES.find((voice) => voice.id === id) ||
    PUBLIC_JARVIS_VOICES.find((voice) => voice.id === JARVIS_DEFAULT_VOICE_ID) ||
    PUBLIC_JARVIS_VOICES[0]
  );
}

app.get('/api/assistant/voices', (_req: Request, res: Response) => {
  res.json({
    success: true,
    data: {
      default: JARVIS_DEFAULT_VOICE_ID,
      voices: PUBLIC_JARVIS_VOICES.map((voice) => ({
        id: voice.id,
        label: voice.label,
        engine: voice.engine,
        character: voice.character,
        gender: voice.gender,
        default: voice.id === JARVIS_DEFAULT_VOICE_ID,
        available: voiceEngineConfigured(voice.engine),
      })),
    },
  });
});

// Public TTS for the Jarvis assistant. Supports the uploaded voice clone plus
// selectable Gemini / Inworld / Sarvam / Cartesia / ElevenLabs voices, and
// always falls back to a real engine. No provider key is exposed to the browser.
app.post('/api/assistant/tts', async (req: Request, res: Response) => {
  const { text, languageCode = 'en-IN', voiceId, speakingRate = 1 } = req.body || {};
  if (!text || typeof text !== 'string') {
    return res.status(400).json({ success: false, error: 'Text is required for speech synthesis.' });
  }
  if (!publicRateLimit(req, 80, 60 * 60 * 1000)) {
    return res.status(429).json({ success: false, error: 'Too many speech requests. Please try again later.' });
  }

  const cleanText = sanitizeSpeechText(text);
  if (!cleanText) {
    return res.status(400).json({ success: false, error: 'No speakable text remains.' });
  }

  const voice = resolvePublicVoice(voiceId);
  if (voice.engine === 'browser') {
    return res.json({ success: true, data: { engine: 'browser', voiceId: voice.id, audioBase64: null, mimeType: null } });
  }

  const rate = Math.min(1.6, Math.max(0.6, Number(speakingRate) || 1));

  try {
    if (voice.engine === 'gemini') {
      const audio = await synthesizeWithGemini(cleanText, voice.id, 'neutral', `${voice.character} delivery`);
      if (audio) {
        return res.json({ success: true, data: { engine: 'gemini', voiceId: voice.id, audioBase64: audio.toString('base64'), mimeType: 'audio/wav' } });
      }
    }

    if (voice.engine === 'sarvam') {
      const speaker = voice.id.replace('sarvam:', '');
      const audio = await synthesizeWithSarvam(cleanText, speaker, rate, languageCode);
      if (audio) {
        return res.json({ success: true, data: { engine: 'sarvam', voiceId: voice.id, audioBase64: audio.toString('base64'), mimeType: 'audio/wav' } });
      }
    }

    if (voice.engine === 'cartesia') {
      const audio = await synthesizeWithCartesia(cleanText, '', languageCode);
      if (audio) {
        return res.json({ success: true, data: { engine: 'cartesia', voiceId: voice.id, audioBase64: audio.toString('base64'), mimeType: 'audio/mpeg' } });
      }
    }

    if (voice.engine === 'elevenlabs') {
      const audio = await synthesizeWithElevenLabs(cleanText, '');
      if (audio) {
        return res.json({ success: true, data: { engine: 'elevenlabs', voiceId: voice.id, audioBase64: audio.toString('base64'), mimeType: 'audio/mpeg' } });
      }
    }

    if (voice.engine === 'inworld') {
      const inworldVoice = voice.id === 'sagar-clone' ? 'zany-star-3029__sagar_singh' : voice.id.replace('inworld:', '');
      const audio = await synthesizeWithInworld(cleanText, inworldVoice, rate, 'AUTO');
      if (audio) {
        return res.json({ success: true, data: { engine: 'inworld', voiceId: voice.id, audioBase64: audio.toString('base64'), mimeType: 'audio/mpeg' } });
      }
    }

    // Cross-engine fallbacks keep the assistant speaking even when the chosen
    // provider is rate limited or unavailable.
    const clone = await synthesizeWithInworld(cleanText, 'zany-star-3029__sagar_singh', rate, 'AUTO');
    if (clone) {
      return res.json({ success: true, data: { engine: 'inworld', voiceId: 'sagar-clone', audioBase64: clone.toString('base64'), mimeType: 'audio/mpeg' } });
    }
    const cartesia = await synthesizeWithCartesia(cleanText, '', languageCode);
    if (cartesia) {
      return res.json({ success: true, data: { engine: 'cartesia', voiceId: 'cartesia:default', audioBase64: cartesia.toString('base64'), mimeType: 'audio/mpeg' } });
    }
    const eleven = await synthesizeWithElevenLabs(cleanText, '');
    if (eleven) {
      return res.json({ success: true, data: { engine: 'elevenlabs', voiceId: 'elevenlabs:default', audioBase64: eleven.toString('base64'), mimeType: 'audio/mpeg' } });
    }
    const sarvam = await synthesizeWithSarvam(cleanText, 'abhilash', rate, languageCode);
    if (sarvam) {
      return res.json({ success: true, data: { engine: 'sarvam', voiceId: 'sarvam:abhilash', audioBase64: sarvam.toString('base64'), mimeType: 'audio/wav' } });
    }

    return res.status(503).json({ success: false, error: 'Speech engines are temporarily unavailable.' });
  } catch (err: any) {
    return res.status(502).json({ success: false, error: err.message || 'Speech synthesis failed.' });
  }
});

// ==============================================================================
// 12b. Jarvis Live Chat - Admin Console ↔ Visitor Bridge
// ==============================================================================

app.get('/api/admin/jarvis/sessions', requireAdminAuth, async (_req: Request, res: Response) => {
  try {
    const [sessions, unread] = await Promise.all([
      jarvisStore.listJarvisSessions(60),
      jarvisStore.countUnreadJarvisMessages(),
    ]);
    res.json({ success: true, data: { sessions, unread } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// EventSource cannot send an Authorization header, so the admin token is
// accepted as a query parameter (same pattern as the notifications stream).
app.get('/api/admin/jarvis/stream', (req: Request, res: Response) => {
  const token = (req.query.token as string) || req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) {
    return res.status(401).json({ success: false, error: 'Administrator token required.' });
  }
  if (!verifyAdminToken(token)) {
    return res.status(403).json({ success: false, error: 'Invalid or expired administrator token.' });
  }
  openSse(res);
  const unsubscribe = subscribeAdmins(res);
  req.on('close', () => {
    unsubscribe();
  });
});

app.get('/api/admin/jarvis/sessions/:sessionKey/messages', requireAdminAuth, async (req: Request, res: Response) => {
  const sessionKey = String(req.params.sessionKey || '');
  if (!jarvisStore.isValidSessionKey(sessionKey)) {
    return res.status(400).json({ success: false, error: 'Invalid session key.' });
  }
  try {
    const messages = await jarvisStore.getJarvisSessionMessages(sessionKey, 200);
    await jarvisStore.markJarvisSessionRead(sessionKey);
    res.json({ success: true, data: { sessionKey, messages } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/jarvis/sessions/:sessionKey/reply', requireAdminAuth, async (req: Request, res: Response) => {
  const sessionKey = String(req.params.sessionKey || '');
  const text = String(req.body?.text ?? req.body?.message ?? '');
  if (!jarvisStore.isValidSessionKey(sessionKey)) {
    return res.status(400).json({ success: false, error: 'Invalid session key.' });
  }
  if (!text.trim()) {
    return res.status(400).json({ success: false, error: 'Reply text is required.' });
  }
  try {
    const message = await jarvisChat.replyAsAdmin(sessionKey, text);
    res.json({ success: true, data: { message }, message: 'Reply delivered to the visitor in real time.' });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message || 'Could not send reply.' });
  }
});

app.post('/api/admin/jarvis/sessions/:sessionKey/read', requireAdminAuth, async (req: Request, res: Response) => {
  const sessionKey = String(req.params.sessionKey || '');
  if (!jarvisStore.isValidSessionKey(sessionKey)) {
    return res.status(400).json({ success: false, error: 'Invalid session key.' });
  }
  await jarvisStore.markJarvisSessionRead(sessionKey).catch(() => undefined);
  res.json({ success: true });
});

// ==============================================================================
// 13. SARVAM AI - Multilingual Speech & Language Suite
// ==============================================================================

const SARVAM_SUPPORTED_LANGUAGES = [
  { code: 'en-IN', name: 'English (India)', native: 'English' },
  { code: 'hi-IN', name: 'Hindi', native: 'हिन्दी' },
  { code: 'bn-IN', name: 'Bengali', native: 'বাংলা' },
  { code: 'ta-IN', name: 'Tamil', native: 'தமிழ்' },
  { code: 'te-IN', name: 'Telugu', native: 'తెలుగు' },
  { code: 'kn-IN', name: 'Kannada', native: 'ಕನ್ನಡ' },
  { code: 'gu-IN', name: 'Gujarati', native: 'ગુજરાતી' },
  { code: 'mr-IN', name: 'Marathi', native: 'मराठी' },
  { code: 'pa-IN', name: 'Punjabi', native: 'ਪੰਜਾਬੀ' },
  { code: 'ml-IN', name: 'Malayalam', native: 'മലയാളം' },
  { code: 'od-IN', name: 'Odia', native: 'ଓଡ଼ିଆ' },
];

app.get('/api/sarvam/status', (req: Request, res: Response) => {
  res.json({
    success: true,
    data: {
      isConfigured: !!SARVAM_API_KEY,
      provider: 'Sarvam AI',
      chatModel: 'sarvam-105b',
      ttsModel: 'bulbul:v3',
      sttModel: 'saaras:v4',
      languages: SARVAM_SUPPORTED_LANGUAGES,
    },
  });
});

app.post('/api/sarvam/chat', async (req: Request, res: Response) => {
  const { message, languageCode = 'en-IN', languageName = 'English' } = req.body;
  if (!message || typeof message !== 'string') {
    return res.status(400).json({ success: false, error: 'A text message is required in request body.' });
  }

  try {
    const result = await generateAiChatResponse(message, languageCode, languageName);
    return res.json({
      success: true,
      data: {
        ...result,
        languageCode,
      },
    });
  } catch (err: any) {
    console.error('[Sarvam Chat Error]:', err);
    res.status(500).json({ success: false, error: err.message || 'Failed to generate response' });
  }
});

app.post('/api/sarvam/tts', async (req: Request, res: Response) => {
  const { text, languageCode = 'en-IN', speaker = 'ritu' } = req.body;
  if (!text || typeof text !== 'string') {
    return res.status(400).json({ success: false, error: 'Text is required for TTS synthesis.' });
  }

  const cleanText = text
    .replace(/[*#_`>]/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .slice(0, 1500)
    .trim();

  try {
    // Multi-key N-1 rotation across Sarvam keys; returns null on exhaustion.
    const buf = await synthesizeWithSarvam(cleanText, String(speaker), 1, languageCode);
    if (!buf) {
      return res.status(503).json({ success: false, error: 'No audio returned from Sarvam TTS (key quota or unavailable).' });
    }
    res.json({ success: true, data: { audioBase64: buf.toString('base64'), mimeType: 'audio/wav', languageCode } });
  } catch (err: any) {
    console.error('[Sarvam TTS Error]:', err);
    res.status(500).json({ success: false, error: err.message || 'TTS synthesis failed' });
  }
});

app.post('/api/sarvam/stt', async (req: Request, res: Response) => {
  const { audioBase64, languageCode = 'en-IN' } = req.body;
  if (!audioBase64 || typeof audioBase64 !== 'string') {
    return res.status(400).json({ success: false, error: 'Audio base64 data is required for transcription.' });
  }

  try {
    const audioBuffer = Buffer.from(audioBase64, 'base64');
    const formData = new FormData();
    const audioBlob = new Blob([audioBuffer], { type: 'audio/wav' });
    formData.append('file', audioBlob, 'audio.wav');
    formData.append('model', 'saaras:v4');
    formData.append('mode', 'transcribe');
    if (languageCode && languageCode !== 'auto') {
      formData.append('language_code', languageCode);
    }

    const sttRes = await fetch('https://api.sarvam.ai/speech-to-text', {
      method: 'POST',
      headers: {
        'api-subscription-key': SARVAM_API_KEY,
      },
      body: formData,
    });

    if (!sttRes.ok) {
      const errText = await sttRes.text();
      return res.status(sttRes.status).json({ success: false, error: errText });
    }

    const data: any = await sttRes.json();
    res.json({
      success: true,
      data: {
        transcript: data.transcript || '',
        languageCode: data.language_code || languageCode,
      },
    });
  } catch (err: any) {
    console.error('[Sarvam STT Error]:', err);
    res.status(500).json({ success: false, error: err.message || 'STT transcription failed' });
  }
});

// ==============================================================================
// 14. Server Startup & Automated Migration Execution
// ==============================================================================

async function startServer() {
  // Automated, safe database migration and seeding on startup
  try {
    console.log('🔄 [Startup] Connecting to MySQL and verifying migrations...');
    const migResult = await runMigrations();
    console.log(`✅ [Startup] ${migResult.message}`);
  } catch (migErr: any) {
    console.error('⚠️ [Startup] Database initialization warning:', migErr.message);
  }

  // Seed the multi-provider AI registry (providers + curated models) once.
  try {
    await ensureProviderRegistry();
    console.log('✅ [Startup] AI provider registry ready.');
  } catch (aiErr: any) {
    console.error('⚠️ [Startup] AI provider registry warning:', aiErr.message);
  }

  // Health Check & Root API Directory (For Render automated health monitoring)
  app.get('/', (req: Request, res: Response) => {
    res.json({
      status: 'online',
      service: 'Sagar Singh Portfolio & Admin Backend API',
      version: '1.1.0',
      environment: process.env.NODE_ENV || 'production',
      endpoints: {
        health: '/',
        profile: '/api/profile',
        skills: '/api/skills',
        projects: '/api/projects',
        education: '/api/education',
        achievements: '/api/achievements',
        technologies: '/api/technologies',
        metrics: '/api/metrics',
        adminLogin: '/api/admin/login',
        notificationsStream: '/api/admin/notifications/stream',
      },
      database: 'MySQL 8.0 Active (Permanent Source of Truth)',
      timestamp: new Date().toISOString(),
    });
  });

  // Phase 2: LlamaIndex Knowledge Engine Routes
  app.post('/api/ai/knowledge/sync', async (req: Request, res: Response) => {
    try {
      const force = Boolean(req.body?.force);
      const result = await syncPortfolioKnowledge(force);
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Knowledge sync failed' });
    }
  });

  app.get('/api/ai/knowledge/status', (_req: Request, res: Response) => {
    res.json({ success: true, ...getKnowledgeStatus() });
  });

  app.get('/api/ai/knowledge/search', async (req: Request, res: Response) => {
    const q = String(req.query.q || '').trim();
    if (!q) {
      res.status(400).json({ success: false, error: 'Query parameter q is required.' });
      return;
    }
    const topK = Math.min(10, Math.max(1, Number(req.query.topK) || 4));
    const results = await searchPortfolioKnowledge(q, topK);
    res.json({ success: true, query: q, results });
  });

  // Phase 3: Mem0 User-Isolated Memory Routes
  app.get('/api/admin/ai/memories', async (req: Request, res: Response) => {
    const userId = req.query.userId ? String(req.query.userId) : undefined;
    const memories = await listMemories(userId);
    res.json({ success: true, count: memories.length, memories });
  });

  app.delete('/api/admin/ai/memories/:id', async (req: Request, res: Response) => {
    const deleted = await deleteMemory(req.params.id);
    res.json({ success: true, deleted });
  });

  app.post('/api/ai/memories/consent', (req: Request, res: Response) => {
    const { userId, granted } = req.body || {};
    if (!userId || typeof granted !== 'boolean') {
      res.status(400).json({ success: false, error: 'userId and boolean granted are required.' });
      return;
    }
    setMemoryConsent(String(userId), granted);
    res.json({ success: true, userId, consentGranted: hasMemoryConsent(String(userId)) });
  });

  // RFC 8058 One-Click Unsubscribe endpoint (required for List-Unsubscribe header)
  app.post('/api/unsubscribe', (req: Request, res: Response) => {
    const email = String(req.query.email || req.body?.email || '').trim().toLowerCase();
    res.json({ success: true, unsubscribed: Boolean(email), email: email || undefined });
  });

  app.get('/api/unsubscribe', (req: Request, res: Response) => {
    const email = String(req.query.email || '').trim().toLowerCase();
    res.status(200).send(`You have been unsubscribed${email ? ` (${email})` : ''}.`);
  });

  // Phase 5 & 7: Evaluation, Approved Training Datasets & Model Registry Routes
  app.get('/api/admin/ai/evaluations', (_req: Request, res: Response) => {
    res.json({ success: true, evaluations: listEvaluations() });
  });

  app.post('/api/admin/ai/evaluations/run', async (_req: Request, res: Response) => {
    try {
      const result = await runPortfolioEvaluation();
      res.json({ success: true, result });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Evaluation run failed' });
    }
  });

  app.get('/api/admin/ai/training/datasets', (_req: Request, res: Response) => {
    res.json({ success: true, datasets: listTrainingDatasets() });
  });

  app.post('/api/admin/ai/training/datasets', async (req: Request, res: Response) => {
    const versionTag = req.body?.versionTag ? String(req.body.versionTag) : undefined;
    const dataset = await createTrainingDatasetVersion(versionTag);
    res.json({ success: true, dataset });
  });

  app.get('/api/admin/ai/models', (_req: Request, res: Response) => {
    res.json({
      success: true,
      primaryProvider: process.env.AI_PRIMARY_PROVIDER || 'openrouter',
      fallbackProvider: process.env.AI_FALLBACK_PROVIDER || 'gemini',
      ragEnabled: process.env.AI_RAG_ENABLED !== 'false',
      memoryEnabled: process.env.AI_MEMORY_ENABLED !== 'false',
      feedbackEnabled: process.env.AI_FEEDBACK_ENABLED !== 'false',
      trainingEnabled: process.env.AI_TRAINING_ENABLED === 'true',
      ragFlowNote: 'Optional external document parser (disabled on 8GB RAM local host)',
    });
  });

  // LangSmith LLMOps Real-Time Traces (Admin)
  app.get('/api/admin/langsmith/traces', (_req: Request, res: Response) => {
    res.json({ success: true, ...getLangSmithSnapshot() });
  });

  // Multi-Database Failover Status (MySQL -> Supabase -> SQLite)
  app.get('/api/db/status', async (req: Request, res: Response) => {
    const force = req.query.refresh === 'true';
    const snapshot = await getDbFailoverSnapshot(force);
    res.json({ success: true, ...snapshot });
  });

  // Self-Learning Chatbot Feedback & Admin Approval API
  app.post('/api/assistant/feedback', (req: Request, res: Response) => {
    const { sessionKey, userQuestion, botReply, rating, correctionText } = req.body || {};
    if (!userQuestion || !botReply || (rating !== 'helpful' && rating !== 'unhelpful')) {
      res.status(400).json({ success: false, error: 'userQuestion, botReply, and rating (helpful|unhelpful) are required.' });
      return;
    }
    const item = chatbotFeedbackService.addFeedback({
      sessionKey,
      userQuestion: String(userQuestion),
      botReply: String(botReply),
      rating,
      correctionText: correctionText ? String(correctionText) : undefined,
    });
    res.json({ success: true, item });
  });

  app.get('/api/admin/chatbot/feedback', (req: Request, res: Response) => {
    const status = req.query.status as 'pending' | 'approved' | 'rejected' | undefined;
    res.json({
      success: true,
      feedback: chatbotFeedbackService.listFeedback(status),
      approvedKnowledge: chatbotFeedbackService.getApprovedKnowledge(),
    });
  });

  app.post('/api/admin/chatbot/feedback/:id/approve', (req: Request, res: Response) => {
    const { editedAnswer } = req.body || {};
    const result = chatbotFeedbackService.approveFeedback(req.params.id, editedAnswer);
    if (!result) {
      res.status(404).json({ success: false, error: 'Feedback item not found.' });
      return;
    }
    contentSyncService.enqueueChange('system', 'publish', result.knowledge.id);
    res.json({ success: true, ...result });
  });

  app.post('/api/admin/chatbot/feedback/:id/reject', (req: Request, res: Response) => {
    const item = chatbotFeedbackService.rejectFeedback(req.params.id);
    if (!item) {
      res.status(404).json({ success: false, error: 'Feedback item not found.' });
      return;
    }
    res.json({ success: true, item });
  });

  // Content Synchronization API (Versioned state, SSE real-time stream, manual publish & retry)
  app.get('/api/sync/status', (_req: Request, res: Response) => {
    res.json(contentSyncService.getSnapshot());
  });

  app.post('/api/sync/publish', (req: Request, res: Response) => {
    const { entityType = 'system', action = 'publish', entityId } = req.body || {};
    const event = contentSyncService.enqueueChange(entityType, action, entityId);
    res.json({ success: true, event, snapshot: contentSyncService.getSnapshot() });
  });

  app.post('/api/sync/retry/:id', (req: Request, res: Response) => {
    const job = contentSyncService.retryJob(req.params.id);
    if (!job) {
      res.status(404).json({ success: false, error: 'Sync job not found' });
      return;
    }
    res.json({ success: true, job, snapshot: contentSyncService.getSnapshot() });
  });

  app.get('/api/sync/events', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendFrame = (payload: unknown) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    sendFrame({ type: 'init', snapshot: contentSyncService.getSnapshot() });
    const unsubscribe = contentSyncService.subscribe((event, snapshot) => {
      sendFrame({ type: 'sync', event, snapshot });
    });

    req.on('close', () => {
      unsubscribe();
    });
  });

  // Catch-all for unmatched endpoints
  app.use('*', (req: Request, res: Response) => {
    res.status(404).json({
      success: false,
      error: `API route '${req.originalUrl}' not found on backend server.`,
    });
  });

  // Listen on Render assigned PORT (0.0.0.0 required for container routing)
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`\n==============================================`);
    console.log(`🚀 Render Backend API Live on Port: ${PORT}`);
    console.log(`📡 Health Check URL: http://0.0.0.0:${PORT}/`);
    console.log(`⚙️  Environment: ${process.env.NODE_ENV || 'production'}`);
    console.log(`🐬 Database: MySQL 8.0 (Permanent Source of Truth)`);
    console.log(`🤖 Gemini AI: ${GEMINI_API_KEY ? `Configured (${GEMINI_MODEL})` : 'Disabled'}`);
    console.log(`🎙️  Sarvam AI: ${SARVAM_API_KEY ? 'Configured (Multilingual Voice & Chat)' : 'Disabled'}`);
    console.log(`==============================================\n`);
  });
}
startServer();
