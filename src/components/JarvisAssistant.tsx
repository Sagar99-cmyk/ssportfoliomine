import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Globe2,
  Headphones,
  Loader2,
  Mic,
  MicOff,
  Radio,
  Send,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import { VoiceOrbVisualizer, VoiceOrbState } from './admin/VoiceOrbVisualizer';

interface JarvisAssistantProps {
  isOpen: boolean;
  onClose: () => void;
}

type Role = 'user' | 'assistant' | 'admin';

interface Source {
  title: string;
  url: string;
  snippet?: string;
}

interface ChatTurn {
  id: string;
  role: Role;
  content: string;
  sources?: Source[];
  at: string;
}

interface VoiceOption {
  id: string;
  label: string;
  engine: string;
  character: string;
  gender: string;
  available: boolean;
}

const SESSION_STORAGE_KEY = 'jarvis_session_key';
const VOICE_STORAGE_KEY = 'jarvis_voice_id';
const AUTOSPEAK_STORAGE_KEY = 'jarvis_autospeak';
const LANGUAGE_STORAGE_KEY = 'jarvis_language';

const LANGUAGE_OPTIONS = [
  { code: 'en-IN', label: 'English', name: 'English' },
  { code: 'hi-IN', label: 'हिन्दी', name: 'Hindi' },
  { code: 'bn-IN', label: 'বাংলা', name: 'Bengali' },
  { code: 'ta-IN', label: 'தமிழ்', name: 'Tamil' },
  { code: 'te-IN', label: 'తెలుగు', name: 'Telugu' },
  { code: 'kn-IN', label: 'ಕನ್ನಡ', name: 'Kannada' },
  { code: 'mr-IN', label: 'मराठी', name: 'Marathi' },
  { code: 'gu-IN', label: 'ગુજરાતી', name: 'Gujarati' },
];

const QUICK_PROMPTS = [
  'Who is Sagar and what does he do?',
  'Show me his strongest analytics project.',
  'What is a star schema in simple words?',
  'Can I hire him for a data analyst role?',
];

const FALLBACK_VOICES: VoiceOption[] = [
  { id: 'sagar-clone', label: 'Sagar (real voice clone)', engine: 'inworld', character: 'Warm, natural, conversational', gender: 'male', available: true },
  { id: 'gemini:Charon', label: 'Charon', engine: 'gemini', character: 'Composed baritone', gender: 'male', available: true },
  { id: 'gemini:Zephyr', label: 'Zephyr', engine: 'gemini', character: 'Warm conversational', gender: 'female', available: true },
  { id: 'gemini:Kore', label: 'Kore', engine: 'gemini', character: 'Crisp neutral assistant', gender: 'female', available: true },
  { id: 'sarvam:abhilash', label: 'Abhilash', engine: 'sarvam', character: 'Indian male, natural', gender: 'male', available: true },
  { id: 'browser', label: 'Device voice', engine: 'browser', character: 'Offline fallback voice', gender: 'neutral', available: true },
];

function getSpeechRecognition(): any {
  const w = window as any;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function readStored(key: string, fallback: string): string {
  try {
    return window.localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function writeStored(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable in private mode.
  }
}

function createLocalSessionKey(): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `visitor-${Date.now().toString(36)}${random}`;
}

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function stripForSpeech(text: string): string {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[[0-9]+\]/g, '')
    .replace(/[*_#>|]/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1200);
}

const JarvisAssistant: React.FC<JarvisAssistantProps> = ({ isOpen, onClose }) => {
  const base = api.getApiBaseUrl();

  const [messages, setMessages] = useState<ChatTurn[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        "I'm JARVIS, Sagar's voice assistant. Ask me about his projects, skills and availability, or just talk to me — I can look things up on Wikipedia, explain concepts and hand you over to Sagar when he's online.",
      at: new Date().toISOString(),
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [sessionKey, setSessionKey] = useState('');
  const [voices, setVoices] = useState<VoiceOption[]>(FALLBACK_VOICES);
  const [voiceId, setVoiceId] = useState(() => readStored(VOICE_STORAGE_KEY, 'sagar-clone'));
  const [languageCode, setLanguageCode] = useState(() => readStored(LANGUAGE_STORAGE_KEY, 'en-IN'));
  const [autoSpeak, setAutoSpeak] = useState(() => readStored(AUTOSPEAK_STORAGE_KEY, 'true') !== 'false');
  const [muted, setMuted] = useState(false);
  const [voicePanelOpen, setVoicePanelOpen] = useState(false);
  const [liveMode, setLiveMode] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [bridgeOnline, setBridgeOnline] = useState(false);
  const [handoffSeen, setHandoffSeen] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<any>(null);
  const liveModeRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const browserEnergyRef = useRef<number | null>(null);
  const energyRef = useRef(0);
  const abortSpeechRef = useRef(0);
  const speakRef = useRef<(text: string) => void>(() => undefined);
  const sendRef = useRef<(text?: string) => void>(() => undefined);
  const startListeningRef = useRef<(() => void) | null>(null);

  const selectedVoice = useMemo(
    () => voices.find((voice) => voice.id === voiceId) || voices[0] || FALLBACK_VOICES[0],
    [voices, voiceId]
  );

  const orbState: VoiceOrbState = listening
    ? 'listening'
    : speaking
      ? 'speaking'
      : sending || thinking
        ? 'processing'
        : 'idle';

  // -------------------------------------------------------------------------
  // Session bootstrap + SSE bridge to the admin console
  // -------------------------------------------------------------------------
  useEffect(() => {
    let active = true;
    const existing = readStored(SESSION_STORAGE_KEY, '');
    if (existing) {
      setSessionKey(existing);
    }
    fetch(`${base}/assistant/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionKey: existing || undefined }),
    })
      .then((res) => res.json())
      .then((json) => {
        if (!active) return;
        const key = json?.data?.sessionKey;
        if (typeof key === 'string' && key) {
          setSessionKey(key);
          writeStored(SESSION_STORAGE_KEY, key);
        } else if (!existing) {
          const fallback = createLocalSessionKey();
          setSessionKey(fallback);
          writeStored(SESSION_STORAGE_KEY, fallback);
        }
      })
      .catch(() => {
        if (!active) return;
        const fallback = existing || createLocalSessionKey();
        setSessionKey(fallback);
        writeStored(SESSION_STORAGE_KEY, fallback);
      });
    return () => {
      active = false;
    };
  }, [base]);

  useEffect(() => {
    if (!sessionKey) return;
    let source: EventSource | null = null;
    try {
      source = new EventSource(`${base}/assistant/stream?sessionKey=${encodeURIComponent(sessionKey)}`);
      source.onopen = () => setBridgeOnline(true);
      source.onerror = () => setBridgeOnline(false);
      source.addEventListener('admin-message', (event) => {
        try {
          const payload = JSON.parse((event as MessageEvent).data);
          const message = payload?.message;
          if (!message?.content) return;
          setMessages((prev) => [
            ...prev,
            {
              id: `admin-${message.id || makeId()}`,
              role: 'admin',
              content: String(message.content),
              at: new Date().toISOString(),
            },
          ]);
          setHandoffSeen(true);
          speakRef.current(String(message.content));
        } catch {
          // Ignore malformed frames.
        }
      });
    } catch {
      setBridgeOnline(false);
    }
    return () => {
      source?.close();
    };
  }, [base, sessionKey]);

  useEffect(() => {
    fetch(`${base}/assistant/voices`)
      .then((res) => res.json())
      .then((json) => {
        const list = json?.data?.voices;
        if (Array.isArray(list) && list.length) setVoices(list);
      })
      .catch(() => undefined);
  }, [base]);

  useEffect(() => {
    writeStored(VOICE_STORAGE_KEY, voiceId);
  }, [voiceId]);

  useEffect(() => {
    writeStored(LANGUAGE_STORAGE_KEY, languageCode);
  }, [languageCode]);

  useEffect(() => {
    writeStored(AUTOSPEAK_STORAGE_KEY, autoSpeak ? 'true' : 'false');
  }, [autoSpeak]);

  useEffect(() => {
    liveModeRef.current = liveMode;
  }, [liveMode]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, sending, interim]);

  // -------------------------------------------------------------------------
  // Voice output (server TTS with browser fallback, real audio energy)
  // -------------------------------------------------------------------------
  const stopEnergy = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (browserEnergyRef.current) {
      window.clearInterval(browserEnergyRef.current);
      browserEnergyRef.current = null;
    }
    analyserRef.current = null;
    energyRef.current = 0;
  }, []);

  const stopSpeaking = useCallback(() => {
    abortSpeechRef.current += 1;
    try {
      audioRef.current?.pause();
    } catch {}
    audioRef.current = null;
    stopEnergy();
    setSpeaking(false);
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
  }, [stopEnergy]);

  const speakWithBrowser = useCallback(
    (text: string, onDone?: () => void) => {
      if (!('speechSynthesis' in window)) {
        onDone?.();
        return;
      }
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1;
      utterance.pitch = 1;
      utterance.volume = 1;
      const match = window.speechSynthesis
        .getVoices()
        .find((voice) => voice.lang.toLowerCase().startsWith(languageCode.slice(0, 2).toLowerCase()));
      if (match) utterance.voice = match;
      browserEnergyRef.current = window.setInterval(() => {
        energyRef.current = 0.35 + Math.abs(Math.sin(Date.now() / 180)) * 0.5;
      }, 90);
      utterance.onend = () => {
        stopEnergy();
        onDone?.();
      };
      utterance.onerror = () => {
        stopEnergy();
        onDone?.();
      };
      setSpeaking(true);
      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        stopEnergy();
        setSpeaking(false);
        onDone?.();
      }
    },
    [languageCode, stopEnergy]
  );

  const speak = useCallback(
    (rawText: string) => {
      const text = stripForSpeech(rawText);
      if (!text || muted) return;
      stopSpeaking();
      const token = abortSpeechRef.current;

      const startBrowser = () => {
        speakWithBrowser(text, () => {
          if (liveModeRef.current) startListeningRef.current?.();
        });
      };

      if (selectedVoice.engine === 'browser') {
        startBrowser();
        return;
      }

      fetch(`${base}/assistant/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voiceId: selectedVoice.id, languageCode }),
      })
        .then((res) => res.json())
        .then(async (json) => {
          if (token !== abortSpeechRef.current) return;
          const data = json?.data;
          if (!data?.audioBase64 || data.engine === 'browser') {
            startBrowser();
            return;
          }
          try {
            const audio = new Audio(`data:${data.mimeType || 'audio/mpeg'};base64,${data.audioBase64}`);
            audioRef.current = audio;
            const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
            if (AudioCtx) {
              const ctx: AudioContext = audioCtxRef.current || new AudioCtx();
              audioCtxRef.current = ctx;
              const source = ctx.createMediaElementSource(audio);
              const analyser = ctx.createAnalyser();
              analyser.fftSize = 256;
              source.connect(analyser);
              analyser.connect(ctx.destination);
              analyserRef.current = analyser;
              const buffer = new Uint8Array(analyser.frequencyBinCount);
              const tick = () => {
                if (!analyserRef.current) return;
                analyser.getByteFrequencyData(buffer);
                let sum = 0;
                for (let i = 0; i < buffer.length; i += 1) sum += buffer[i];
                energyRef.current = Math.min(1, sum / buffer.length / 80);
                rafRef.current = requestAnimationFrame(tick);
              };
              tick();
            }
            setSpeaking(true);
            audio.onended = () => {
              stopEnergy();
              setSpeaking(false);
              if (liveModeRef.current) startListeningRef.current?.();
            };
            await audio.play();
          } catch {
            startBrowser();
          }
        })
        .catch(startBrowser);
    },
    [base, languageCode, muted, selectedVoice, speakWithBrowser, stopEnergy, stopSpeaking]
  );

  useEffect(() => {
    speakRef.current = speak;
  }, [speak]);

  // -------------------------------------------------------------------------
  // Speech input
  // -------------------------------------------------------------------------
  const stopListening = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {}
    setListening(false);
    setInterim('');
  }, []);

  const startListening = useCallback(() => {
    const Recognition = getSpeechRecognition();
    if (!Recognition) {
      setError('This browser does not support speech recognition. Please type instead.');
      return;
    }
    stopSpeaking();
    try {
      const recognition = new Recognition();
      recognition.lang = languageCode;
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.onstart = () => {
        setListening(true);
        setError(null);
      };
      recognition.onresult = (event: any) => {
        let finalText = '';
        let interimText = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) finalText += transcript;
          else interimText += transcript;
        }
        setInterim(interimText);
        if (finalText.trim()) {
          setInterim('');
          sendRef.current(finalText.trim());
        }
      };
      recognition.onerror = (event: any) => {
        if (event?.error && !['aborted', 'no-speech'].includes(event.error)) {
          setError('Microphone could not capture audio. Please check permissions.');
        }
        setListening(false);
      };
      recognition.onend = () => {
        setListening(false);
        setInterim('');
      };
      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setError('Microphone is unavailable right now.');
      setListening(false);
    }
  }, [languageCode, stopSpeaking]);

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  // -------------------------------------------------------------------------
  // Send message
  // -------------------------------------------------------------------------
  const send = useCallback(
    async (override?: string) => {
      const text = (override ?? input).trim();
      if (!text || sending) return;
      setError(null);
      setInput('');
      setInterim('');
      stopSpeaking();
      setMessages((prev) => [...prev, { id: makeId(), role: 'user', content: text, at: new Date().toISOString() }]);
      setSending(true);
      setThinking(true);

      try {
        const language = LANGUAGE_OPTIONS.find((option) => option.code === languageCode) || LANGUAGE_OPTIONS[0];
        const res = await fetch(`${base}/assistant/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            sessionKey: sessionKey || undefined,
            languageCode,
            languageName: language.name,
          }),
        });
        const json = await res.json();
        if (!res.ok || json?.success === false) {
          throw new Error(json?.error || 'The assistant is unavailable right now.');
        }
        const data = json.data || {};
        if (typeof data.sessionKey === 'string' && data.sessionKey && data.sessionKey !== sessionKey) {
          setSessionKey(data.sessionKey);
          writeStored(SESSION_STORAGE_KEY, data.sessionKey);
        }
        const reply = String(data.reply || '').trim();
        if (reply) {
          setMessages((prev) => [
            ...prev,
            {
              id: makeId(),
              role: 'assistant',
              content: reply,
              sources: Array.isArray(data.sources) ? data.sources : [],
              at: new Date().toISOString(),
            },
          ]);
          if (autoSpeak || liveModeRef.current) speak(reply);
        }
      } catch (err: any) {
        setError(err?.message || 'Something went wrong. Please try again.');
      } finally {
        setSending(false);
        setThinking(false);
        if (liveModeRef.current && !speaking) {
          window.setTimeout(() => startListeningRef.current?.(), 400);
        }
      }
    },
    [autoSpeak, base, input, languageCode, sending, sessionKey, speak, speaking, stopSpeaking]
  );

  useEffect(() => {
    sendRef.current = send;
  }, [send]);

  const toggleLiveMode = useCallback(() => {
    const next = !liveMode;
    setLiveMode(next);
    if (next) {
      setAutoSpeak(true);
      startListening();
    } else {
      stopListening();
    }
  }, [liveMode, startListening, stopListening]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void send();
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopListening();
      stopSpeaking();
      setLiveMode(false);
    }
  }, [isOpen, stopListening, stopSpeaking]);

  useEffect(() => {
    return () => {
      stopListening();
      stopSpeaking();
      try {
        audioCtxRef.current?.close();
      } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-end p-0 sm:p-6">
      <button
        type="button"
        aria-label="Close assistant"
        className="absolute inset-0 bg-black/55 backdrop-blur-sm"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-label="JARVIS assistant"
        className="relative w-full sm:w-[440px] h-[92vh] sm:h-[min(760px,88vh)] flex flex-col rounded-t-3xl sm:rounded-3xl border border-cyan-400/20 bg-[#05080f]/95 text-slate-100 shadow-[0_30px_90px_rgba(0,0,0,0.65)] overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-white/10 bg-slate-950/60">
          <div className="relative w-11 h-11 rounded-full overflow-hidden border border-cyan-300/25 bg-[#03060d] shrink-0">
            <VoiceOrbVisualizer state={orbState} getEnergy={() => energyRef.current} isDark className="w-full h-full" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold tracking-wide">JARVIS</h2>
              <span className="text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded-full border border-cyan-400/25 text-cyan-200/90 bg-cyan-400/10">
                {listening ? 'listening' : speaking ? 'speaking' : sending ? 'thinking' : 'ready'}
              </span>
              {bridgeOnline && (
                <span className="text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded-full border border-emerald-400/25 text-emerald-300/90 bg-emerald-400/10 flex items-center gap-1">
                  <span className="w-1 h-1 rounded-full bg-emerald-400 animate-pulse" />
                  live
                </span>
              )}
            </div>
            <p className="text-[10px] text-slate-400 truncate">
              {handoffSeen ? 'Sagar replied in this chat' : `${selectedVoice.label} · ${LANGUAGE_OPTIONS.find((l) => l.code === languageCode)?.label}`}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setMuted((prev) => !prev)}
              aria-label={muted ? 'Unmute voice' : 'Mute voice'}
              className="w-8 h-8 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300"
            >
              {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setVoicePanelOpen((prev) => !prev)}
              aria-label="Voice settings"
              className="w-8 h-8 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300"
            >
              <Headphones className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="w-8 h-8 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Voice settings */}
        {voicePanelOpen && (
          <div className="px-4 py-3 border-b border-white/10 bg-slate-900/70 space-y-3 text-[11px]">
            <div>
              <p className="text-slate-400 mb-1">Voice</p>
              <select
                value={voiceId}
                onChange={(event) => setVoiceId(event.target.value)}
                className="w-full rounded-lg bg-[#060b14] border border-white/10 px-2 py-1.5 text-slate-200"
              >
                {voices.map((voice) => (
                  <option key={voice.id} value={voice.id} disabled={!voice.available}>
                    {voice.label} — {voice.character}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex-1">
                <p className="text-slate-400 mb-1">Language</p>
                <select
                  value={languageCode}
                  onChange={(event) => setLanguageCode(event.target.value)}
                  className="w-full rounded-lg bg-[#060b14] border border-white/10 px-2 py-1.5 text-slate-200"
                >
                  {LANGUAGE_OPTIONS.map((option) => (
                    <option key={option.code} value={option.code}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => setAutoSpeak((prev) => !prev)}
                className={`mt-4 h-8 px-2.5 rounded-lg border flex items-center gap-1.5 transition-colors ${
                  autoSpeak
                    ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
                    : 'border-white/10 bg-white/5 text-slate-400'
                }`}
              >
                {autoSpeak ? <Check className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
                Auto-speak
              </button>
            </div>
            <p className="text-[10px] text-slate-500 flex items-center gap-1">
              <Globe2 className="w-3 h-3" /> General answers use free Wikipedia / web research with cited sources.
            </p>
          </div>
        )}

        {/* Messages */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
          {messages.map((message) => {
            const isUser = message.role === 'user';
            const isAdmin = message.role === 'admin';
            return (
              <div key={message.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap break-words ${
                    isUser
                      ? 'bg-gradient-to-br from-cyan-500/25 to-blue-600/25 border border-cyan-400/25 text-cyan-50'
                      : isAdmin
                        ? 'bg-amber-400/10 border border-amber-300/25 text-amber-50'
                        : 'bg-white/[0.045] border border-white/10 text-slate-100'
                  }`}
                >
                  {!isUser && (
                    <p className={`text-[9px] font-mono uppercase tracking-wider mb-1 ${isAdmin ? 'text-amber-300' : 'text-cyan-300/70'}`}>
                      {isAdmin ? 'Sagar · live' : 'Jarvis'}
                    </p>
                  )}
                  {message.content}
                  {!!message.sources?.length && (
                    <div className="mt-2 pt-2 border-t border-white/10 space-y-1">
                      <p className="text-[9px] font-mono uppercase tracking-wider text-slate-500">Sources</p>
                      {message.sources.slice(0, 4).map((source, index) => (
                        <a
                          key={`${source.url}-${index}`}
                          href={source.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block text-[10px] text-cyan-300/80 hover:text-cyan-200 truncate"
                        >
                          [{index + 1}] {source.title}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {(sending || thinking) && (
            <div className="flex justify-start">
              <div className="rounded-2xl px-3.5 py-2.5 bg-white/[0.045] border border-white/10 text-slate-300 flex items-center gap-2 text-[12px]">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" />
                Jarvis is thinking…
              </div>
            </div>
          )}

          {listening && (
            <div className="flex justify-end">
              <div className="rounded-2xl px-3.5 py-2 text-[11px] font-mono bg-emerald-400/10 border border-emerald-400/25 text-emerald-200 flex items-center gap-2">
                <Radio className="w-3 h-3 animate-pulse" />
                {interim || 'Listening…'}
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
              {error}
            </div>
          )}
        </div>

        {/* Quick prompts */}
        {messages.length <= 1 && (
          <div className="px-4 pb-2 flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => void send(prompt)}
                className="text-[10px] px-2.5 py-1.5 rounded-full border border-white/10 bg-white/[0.04] text-slate-300 hover:border-cyan-400/30 hover:text-cyan-200 transition-colors"
              >
                {prompt}
              </button>
            ))}
          </div>
        )}

        {/* Composer */}
        <div className="px-3 pb-3 pt-2 border-t border-white/10 bg-slate-950/60">
          <div className="flex items-center gap-2 mb-2">
            <button
              type="button"
              onClick={toggleLiveMode}
              className={`h-7 px-2.5 rounded-full text-[10px] font-semibold flex items-center gap-1.5 border transition-colors ${
                liveMode
                  ? 'border-emerald-400/35 bg-emerald-400/15 text-emerald-200'
                  : 'border-white/10 bg-white/5 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              {liveMode ? 'Hands-free live' : 'Start live call'}
            </button>
            {(listening || speaking) && (
              <button
                type="button"
                onClick={() => {
                  stopListening();
                  stopSpeaking();
                }}
                className="h-7 px-2.5 rounded-full text-[10px] font-semibold flex items-center gap-1.5 border border-rose-400/30 bg-rose-500/10 text-rose-200"
              >
                <Square className="w-3 h-3" /> Stop
              </button>
            )}
            <span className="ml-auto text-[9px] font-mono text-slate-500">
              {bridgeOnline ? 'admin bridge online' : 'ai only'}
            </span>
          </div>
          <div className="flex items-end gap-2">
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={handleKeyDown}
              rows={1}
              placeholder="Ask JARVIS anything…"
              className="flex-1 resize-none max-h-28 rounded-xl bg-[#070d16] border border-white/10 focus:border-cyan-400/40 focus:outline-none px-3 py-2 text-[13px] text-slate-100 placeholder:text-slate-500"
            />
            <button
              type="button"
              onClick={() => (listening ? stopListening() : startListening())}
              aria-label={listening ? 'Stop listening' : 'Speak'}
              className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-colors ${
                listening
                  ? 'border-emerald-400/35 bg-emerald-400/15 text-emerald-200'
                  : 'border-white/10 bg-white/5 text-slate-300 hover:text-white'
              }`}
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => void send()}
              disabled={sending || !input.trim()}
              aria-label="Send message"
              className="w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-500 to-blue-600 text-white flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default JarvisAssistant;
