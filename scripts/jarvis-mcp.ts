#!/usr/bin/env node
/**
 * JARVIS MCP server (stdio, zero dependencies).
 *
 * Exposes the portfolio's Jarvis brain + voice engines to any MCP client
 * (Qoder, Claude Desktop, Cursor, VS Code) so the assistant can be driven from
 * the terminal with the exact same models, knowledge sources and voices the
 * website uses.
 *
 * Run as a server:  npm run mcp:jarvis
 * Run a one-off CLI: node --import tsx scripts/jarvis-mcp.ts --cli "who is sagar singh"
 *                    node --import tsx scripts/jarvis-mcp.ts --cli --voice "gemini:Charon" "say hi"
 *
 * Env:
 *   JARVIS_API_BASE   default http://localhost:3000/api
 *   JARVIS_API_TOKEN  optional admin JWT (only needed for admin-only tools)
 */
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const API_BASE = (process.env.JARVIS_API_BASE || 'http://localhost:3000/api').replace(/\/+$/, '');
const PROTOCOL_VERSION = '2024-11-05';
const SERVER_INFO = { name: 'jarvis-voice', version: '1.0.0' };

type JsonRpcId = number | string | null;

interface RpcRequest {
  jsonrpc?: string;
  id?: JsonRpcId;
  method?: string;
  params?: any;
}

interface VoiceRecord {
  id: string;
  label: string;
  engine: string;
  character: string;
  gender: string;
  available: boolean;
}

function log(...args: unknown[]) {
  // stdout is reserved for JSON-RPC framing.
  console.error('[jarvis-mcp]', ...args);
}

async function callApi(pathname: string, init: RequestInit = {}): Promise<any> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (process.env.JARVIS_API_TOKEN) headers.Authorization = `Bearer ${process.env.JARVIS_API_TOKEN}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45_000);
  try {
    const res = await fetch(`${API_BASE}${pathname}`, { ...init, headers, signal: controller.signal });
    const text = await res.text();
    let body: any = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = { raw: text };
    }
    if (!res.ok) {
      throw new Error(body?.error || `HTTP ${res.status} from ${pathname}`);
    }
    return body;
  } finally {
    clearTimeout(timer);
  }
}

async function getVoices(): Promise<{ default: string; voices: VoiceRecord[] }> {
  const body = await callApi('/assistant/voices');
  return body?.data || { default: 'sagar-clone', voices: [] };
}

function voiceSummary(voices: VoiceRecord[], fallbackDefault: string): string {
  const lines = voices.map((v) => {
    const flag = v.available ? 'ready' : 'no key';
    const mark = v.id === fallbackDefault ? ' (default)' : '';
    return `- ${v.id}${mark} — ${v.label} · ${v.engine} · ${v.gender} · ${v.character} [${flag}]`;
  });
  return `Available Jarvis voices (${voices.length}):\n${lines.join('\n')}`;
}

const VOICE_EXT: Record<string, string> = {
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/ogg': 'ogg',
};

async function speak(text: string, voiceId?: string, languageCode = 'en-IN', play = false) {
  const body = await callApi('/assistant/tts', {
    method: 'POST',
    body: JSON.stringify({ text, voiceId, languageCode }),
  });
  const data = body?.data;
  if (!data?.audioBase64) {
    return {
      engine: 'browser',
      voiceId: data?.voiceId || voiceId || 'browser',
      file: null as string | null,
      note: 'No server engine produced audio; the UI will use the device voice.',
    };
  }
  const ext = VOICE_EXT[String(data.mimeType || '').toLowerCase()] || 'mp3';
  const dir = path.join(os.tmpdir(), 'jarvis-voice');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `jarvis-${Date.now()}.${ext}`);
  fs.writeFileSync(file, Buffer.from(data.audioBase64, 'base64'));
  if (play) void playAudio(file);
  return { engine: data.engine, voiceId: data.voiceId, file, note: play ? 'Playing locally.' : undefined };
}

function playAudio(file: string): Promise<void> {
  return new Promise((resolve) => {
    const isWav = file.toLowerCase().endsWith('.wav');
    const child = isWav
      ? spawn('powershell', ['-NoProfile', '-Command', `(New-Object Media.SoundPlayer '${file.replace(/'/g, "''")}').PlaySync()`], {
          stdio: 'ignore',
          windowsHide: true,
        })
      : spawn('powershell', ['-NoProfile', '-Command', `Start-Process -FilePath '${file.replace(/'/g, "''")}'`], {
          stdio: 'ignore',
          windowsHide: true,
        });
    child.on('error', () => resolve());
    child.on('exit', () => resolve());
  });
}

const TOOLS = [
  {
    name: 'jarvis_chat',
    description:
      'Ask JARVIS anything. Answers portfolio, small-talk and general-knowledge questions using the free multi-model router, with Wikipedia/Google research and source links. Never returns secrets.',
    inputSchema: {
      type: 'object',
      properties: {
        message: { type: 'string', description: 'What you want to ask JARVIS.' },
        languageCode: { type: 'string', description: 'Reply language, e.g. en-IN, hi-IN.', default: 'en-IN' },
        languageName: { type: 'string', description: 'Human language name, e.g. English, Hindi.', default: 'English' },
        sessionKey: {
          type: 'string',
          description: 'Reuse a visitor session so the admin console sees the same thread. Omit to create one.',
        },
      },
      required: ['message'],
    },
  },
  {
    name: 'jarvis_voices',
    description: 'List every selectable Jarvis voice (Inworld clone, Gemini, Sarvam, Cartesia, ElevenLabs, device) with readiness flags.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'jarvis_speak',
    description:
      'Render text with a chosen Jarvis voice. Returns the saved audio file path and can play it on this machine. Use jarvis_voices first to pick a voiceId.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Text to speak.' },
        voiceId: { type: 'string', description: 'Voice id from jarvis_voices, e.g. sagar-clone or gemini:Charon.' },
        languageCode: { type: 'string', default: 'en-IN' },
        play: { type: 'boolean', description: 'Play the audio locally after synthesis.', default: false },
      },
      required: ['text'],
    },
  },
  {
    name: 'jarvis_research',
    description: 'Free web research (DuckDuckGo + Wikipedia + page extraction) with a summary and source links.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Research question or topic.' },
        deep: { type: 'boolean', description: 'Fetch and read top pages for a deeper summary.', default: false },
      },
      required: ['query'],
    },
  },
  {
    name: 'jarvis_status',
    description: 'Health of the Jarvis API, database connection and voice engines.',
    inputSchema: { type: 'object', properties: {} },
  },
];

async function runTool(name: string, args: any) {
  switch (name) {
    case 'jarvis_chat': {
      const body = await callApi('/assistant/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: String(args?.message || ''),
          languageCode: args?.languageCode || 'en-IN',
          languageName: args?.languageName || 'English',
          sessionKey: args?.sessionKey,
        }),
      });
      const data = body?.data || {};
      const sources: { title?: string; url?: string }[] = Array.isArray(data.sources) ? data.sources : [];
      const sourceBlock = sources.length
        ? `\n\nSources:\n${sources.map((s) => `- ${s.title || s.url}${s.url ? ` — ${s.url}` : ''}`).join('\n')}`
        : '';
      return `${data.reply || '(empty reply)'}${sourceBlock}\n\n---\nintent: ${data.intent || 'unknown'} · model: ${data.provider || '?'}${
        data.model ? `/${data.model}` : ''
      } · session: ${data.sessionKey || 'n/a'}`;
    }
    case 'jarvis_voices': {
      const { voices, default: def } = await getVoices();
      return voiceSummary(voices, def);
    }
    case 'jarvis_speak': {
      const result = await speak(
        String(args?.text || ''),
        typeof args?.voiceId === 'string' ? args.voiceId : undefined,
        args?.languageCode || 'en-IN',
        Boolean(args?.play)
      );
      const lines = [
        `engine: ${result.engine}`,
        `voice: ${result.voiceId}`,
        result.file ? `file: ${result.file}` : 'file: (none — device voice fallback)',
      ];
      if (result.note) lines.push(result.note);
      return lines.join('\n');
    }
    case 'jarvis_research': {
      const body = await callApi('/assistant/research', {
        method: 'POST',
        body: JSON.stringify({ query: String(args?.query || ''), deep: Boolean(args?.deep) }),
      });
      const data = body?.data || {};
      const sources: { title?: string; url?: string }[] = Array.isArray(data.sources) ? data.sources : [];
      const sourceBlock = sources.length
        ? `\n\nSources:\n${sources.map((s) => `- ${s.title || s.url}${s.url ? ` — ${s.url}` : ''}`).join('\n')}`
        : '';
      return `${data.summary || '(no summary)'}${sourceBlock}`;
    }
    case 'jarvis_status': {
      const [health, voices] = await Promise.all([
        callApi('/health').catch((err) => ({ success: false, error: err.message })),
        getVoices().catch(() => ({ default: 'sagar-clone', voices: [] as VoiceRecord[] })),
      ]);
      const ready = voices.voices.filter((v) => v.available).map((v) => `${v.id} (${v.engine})`);
      return [
        `api: ${API_BASE}`,
        `health: ${JSON.stringify(health)}`,
        `default voice: ${voices.default}`,
        `ready engines: ${ready.length ? ready.join(', ') : 'device voice only'}`,
      ].join('\n');
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function send(message: unknown) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function sendResult(id: JsonRpcId, result: unknown) {
  send({ jsonrpc: '2.0', id, result });
}

function sendError(id: JsonRpcId, code: number, message: string) {
  send({ jsonrpc: '2.0', id, error: { code, message } });
}

async function handleRequest(request: RpcRequest): Promise<void> {
  const { id } = request;
  const method = request.method || '';
  const params = request.params || {};
  const isNotification = id === undefined || id === null;

  switch (method) {
    case 'initialize':
      sendResult(id ?? null, {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
      });
      return;
    case 'notifications/initialized':
    case 'notifications/cancelled':
      return;
    case 'ping':
      if (!isNotification) sendResult(id ?? null, {});
      return;
    case 'tools/list':
      sendResult(id ?? null, { tools: TOOLS });
      return;
    case 'tools/call': {
      const toolName = String(params?.name || '');
      try {
        const text = await runTool(toolName, params?.arguments || {});
        sendResult(id ?? null, { content: [{ type: 'text', text }], isError: false });
      } catch (err: any) {
        sendResult(id ?? null, {
          content: [{ type: 'text', text: `Jarvis tool failed: ${err?.message || 'unknown error'}` }],
          isError: true,
        });
      }
      return;
    }
    case 'resources/list':
      sendResult(id ?? null, { resources: [] });
      return;
    case 'resources/templates/list':
      sendResult(id ?? null, { resourceTemplates: [] });
      return;
    case 'prompts/list':
      sendResult(id ?? null, { prompts: [] });
      return;
    default:
      if (!isNotification) sendError(id ?? null, -32601, `Method not found: ${method}`);
  }
}

function startServer() {
  log(`serving on stdio · api=${API_BASE}`);
  const rl = readline.createInterface({ input: process.stdin, terminal: false });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let request: RpcRequest;
    try {
      request = JSON.parse(trimmed);
    } catch {
      sendError(null, -32700, 'Parse error');
      return;
    }
    void handleRequest(request);
  });
  rl.on('close', () => process.exit(0));
}

async function runCli(argv: string[]) {
  const cliIndex = argv.indexOf('--cli');
  const rest = argv.slice(cliIndex + 1);
  let voiceId: string | undefined;
  let play = false;
  const words: string[] = [];
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (token === '--voice') {
      voiceId = rest[++i];
    } else if (token === '--play') {
      play = true;
    } else {
      words.push(token);
    }
  }
  const prompt = words.join(' ').trim();
  if (!prompt) {
    console.error('Usage: --cli [--voice <voiceId>] [--play] "<message>"');
    process.exit(1);
  }

  if (voiceId) {
    const result = await speak(prompt, voiceId, 'en-IN', play);
    console.log(result.file ? `Saved: ${result.file}` : 'No audio produced.');
    return;
  }

  const body = await callApi('/assistant/chat', {
    method: 'POST',
    body: JSON.stringify({ message: prompt, languageCode: 'en-IN', languageName: 'English' }),
  });
  console.log(body?.data?.reply || '(no reply)');
}

const argv = process.argv.slice(2);
if (argv.includes('--cli')) {
  runCli(argv).catch((err) => {
    console.error('Jarvis CLI failed:', err?.message || err);
    console.error('Is the API running? Try: npm run dev');
    process.exit(1);
  });
} else {
  startServer();
}
