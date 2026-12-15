import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Globe2,
  Headphones,
  History,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Radio,
  Send,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import { useTheme } from '../context/ThemeContext';
import { lockPageScroll } from '../services/scrollLock';
import { JarvisVoiceStage } from './JarvisVoiceStage';
import type { VoiceOrbState } from './admin/VoiceOrbVisualizer';

const TypedMessageText: React.FC<{ text: string; animate: boolean }> = ({ text, animate }) => {
  const [visibleLen, setVisibleLen] = useState(animate ? 0 : text.length);

  useEffect(() => {
    if (!animate) {
      setVisibleLen(text.length);
      return;
    }
    setVisibleLen(0);
    const step = Math.max(2, Math.ceil(text.length / 45));
    const timer = window.setInterval(() => {
      setVisibleLen((prev) => {
        const next = prev + step;
        if (next >= text.length) {
          window.clearInterval(timer);
          return text.length;
        }
        return next;
      });
    }, 20);
    return () => window.clearInterval(timer);
  }, [text, animate]);

  const isTyping = visibleLen < text.length;
  return (
    <>
      {text.slice(0, visibleLen)}
      {isTyping && <span className="inline-block w-1.5 h-3.5 ml-0.5 align-middle bg-current animate-pulse rounded-sm" />}
    </>
  );
};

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
  const { theme } = useTheme();
  const isLight = theme === 'light';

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

  // Voice-first chrome: voice mode hides the transcript (it stays in History),
  // text mode is the old transcript view. The audio object only appears while
  // JARVIS is genuinely listening or speaking.
  const [mode, setMode] = useState<'voice' | 'text'>('text');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [sttEngine, setSttEngine] = useState<'faster-whisper' | 'openai-whisper' | 'browser'>('browser');
  const [transcribing, setTranscribing] = useState(false);
  const [caption, setCaption] = useState('');

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const startVoiceRef = useRef<() => void>(() => undefined);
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
  // Start a fresh visitor session on every page load/refresh
  useEffect(() => {
    let active = true;
    api.createAssistantSession(undefined)
      .then((json) => {
        if (!active) return;
        const key = json?.sessionKey;
        if (typeof key === 'string' && key) {
          setSessionKey(key);
        } else {
          setSessionKey(createLocalSessionKey());
        }
      })
      .catch(() => {
        if (!active) return;
        setSessionKey(createLocalSessionKey());
      });
    return () => {
      active = false;
    };
  }, []);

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
    api.getAssistantVoices()
      .then((json) => {
        const list = json?.voices;
        if (Array.isArray(list) && list.length) setVoices(list);
      })
      .catch(() => undefined);
  }, []);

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
    setCaption('');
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
        setSpeaking(false);
        setCaption('');
        onDone?.();
      };
      utterance.onerror = () => {
        stopEnergy();
        setSpeaking(false);
        setCaption('');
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
      setCaption(text);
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

      api.assistantTts({ text, voiceId: selectedVoice.id, languageCode })
        .then(async (data) => {
          if (token !== abortSpeechRef.current) return;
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
              setCaption('');
              if (liveModeRef.current) startListeningRef.current?.();
            };
            await audio.play();
          } catch {
            startBrowser();
          }
        })
        .catch(startBrowser);
    },
    [languageCode, muted, selectedVoice, speakWithBrowser, stopEnergy, stopSpeaking]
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

  // -------------------------------------------------------------------------
  // Whisper speech-to-text
  // Local faster-whisper first, hosted Whisper second, native Web Speech last.
  // A short clip is recorded only when a server engine is actually reachable,
  // so unsupported browsers keep working with zero setup.
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (!isOpen) return undefined;
    let active = true;
    api.getAssistantSttEngine()
      .then((json) => {
        if (!active) return;
        const engine = json?.engine;
        setSttEngine(engine === 'faster-whisper' || engine === 'openai-whisper' ? engine : 'browser');
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [isOpen]);

  const transcribeClip = useCallback(
    async (clip: Blob) => {
      setTranscribing(true);
      setError(null);
      try {
        const res = await fetch(`${base}/assistant/transcribe?language=${encodeURIComponent(languageCode)}`, {
          method: 'POST',
          headers: { 'Content-Type': clip.type || 'audio/webm' },
          body: clip,
        });
        const json = await res.json().catch(() => null);
        const text = String(json?.data?.text || '').trim();
        if (!res.ok || !text) throw new Error(json?.error || 'I could not catch that. Please try again.');
        sendRef.current(text);
      } catch (err: any) {
        setError(err?.message || 'Speech recognition failed. Please type instead.');
      } finally {
        setTranscribing(false);
      }
    },
    [base, languageCode]
  );

  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (!recorder) return;
    try {
      if (recorder.state !== 'inactive') recorder.stop();
    } catch {}
  }, []);

  const startRecording = useCallback(async () => {
    const Recorder: any = typeof window !== 'undefined' ? (window as any).MediaRecorder : null;
    if (!Recorder || !navigator.mediaDevices?.getUserMedia) {
      startListening();
      return;
    }
    stopSpeaking();
    setError(null);
    setInterim('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      mediaStreamRef.current = stream;
      const mime = Recorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
      const recorder = new Recorder(stream, { mimeType: mime });
      chunksRef.current = [];
      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data?.size) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        mediaRecorderRef.current = null;
        setListening(false);
        const clip = new Blob(chunksRef.current, { type: 'audio/webm' });
        chunksRef.current = [];
        if (clip.size > 1500) void transcribeClip(clip);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setListening(true);
      window.setTimeout(() => {
        if (mediaRecorderRef.current === recorder) stopRecording();
      }, 20000);
    } catch {
      setError('Microphone permission is required. You can also type your question.');
      startListening();
    }
  }, [startListening, stopRecording, stopSpeaking, transcribeClip]);

  const startVoice = useCallback(() => {
    if (sttEngine === 'browser') {
      startListening();
      return;
    }
    void startRecording();
  }, [startListening, startRecording, sttEngine]);

  const stopVoice = useCallback(() => {
    if (mediaRecorderRef.current) {
      stopRecording();
      return;
    }
    stopListening();
  }, [stopListening, stopRecording]);

  useEffect(() => {
    startVoiceRef.current = startVoice;
    startListeningRef.current = startVoice;
  }, [startVoice]);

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

      const pushBotReply = (botText: string) => {
        const msgId = makeId();
        setTypingMsgId(msgId);
        setMessages((prev) => [
          ...prev,
          { id: msgId, role: 'assistant', content: botText, at: new Date().toISOString() },
        ]);
      };

      // Guided step-by-step email automation (Name -> Email -> Subject -> Message)
      if (emailFlow) {
        if (/^(cancel|stop|exit|nevermind)$/i.test(text)) {
          setEmailFlow(null);
          pushBotReply('No problem—cancelled sending the email. What else can I help you with?');
          return;
        }
        if (emailFlow.step === 'name') {
          setEmailFlow({ ...emailFlow, step: 'email', name: text });
          pushBotReply(`Nice to meet you, ${text}! What is your email address?`);
          return;
        }
        if (emailFlow.step === 'email') {
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
            pushBotReply('Please enter a valid email address (for example, name@example.com), or type "cancel".');
            return;
          }
          setEmailFlow({ ...emailFlow, step: 'subject', email: text });
          pushBotReply('Got it! What is the subject of your message?');
          return;
        }
        if (emailFlow.step === 'subject') {
          setEmailFlow({ ...emailFlow, step: 'message', subject: text });
          pushBotReply('Great—what message would you like me to send to Sagar?');
          return;
        }
        if (emailFlow.step === 'message') {
          const payload = {
            name: emailFlow.name || 'Portfolio Visitor',
            email: emailFlow.email || '',
            subject: emailFlow.subject || 'Portfolio Inquiry',
            message: text,
          };
          setEmailFlow(null);
          setSending(true);
          setThinking(true);
          try {
            await api.sendContactMessage(payload);
            pushBotReply(`Sent! Your email to Sagar ("${payload.subject}") has been delivered.`);
          } catch {
            pushBotReply('Sorry, I could not send the email right now. You can also use the Contact form below.');
          } finally {
            setSending(false);
            setThinking(false);
          }
          return;
        }
      }

      if (/\b(send|write|compose|drop)\b.*\b(mail|email|message)\b|\b(email|contact|message)\s+sagar\b/i.test(text)) {
        setEmailFlow({ step: 'name' });
        pushBotReply('Sure, I can send an email to Sagar for you! First, what is your name?');
        return;
      }

      setSending(true);
      setThinking(true);

      try {
        const language = LANGUAGE_OPTIONS.find((option) => option.code === languageCode) || LANGUAGE_OPTIONS[0];
        const data = await api.askAssistant({
          message: text,
          sessionKey: sessionKey || undefined,
          languageCode,
          languageName: language.name,
        });
        if (!data || !data.reply) {
          throw new Error('The assistant is unavailable right now.');
        }
        if (typeof data.sessionKey === 'string' && data.sessionKey && data.sessionKey !== sessionKey) {
          setSessionKey(data.sessionKey);
          writeStored(SESSION_STORAGE_KEY, data.sessionKey);
        }
        const rawReply = String(data.reply || '').trim();
        let cleanedReply = rawReply
          .replace(/<think>[\s\S]*?<\/think>/gi, '')
          .replace(/^(?:Here's a thinking process:|Thinking Process:|\d+\.\s*\*\*?Analyze User Input)[\s\S]*/i, '')
          .trim();
        if (cleanedReply.includes('<think>')) {
          cleanedReply = cleanedReply.split('<think>')[0].trim();
        }
        const reply = cleanedReply || "I'm doing great, thanks for asking! How can I help you today?";
        if (reply) {
          const msgId = makeId();
          setTypingMsgId(msgId);
          setMessages((prev) => [
            ...prev,
            {
              id: msgId,
              role: 'assistant',
              content: reply,
              sources: Array.isArray(data.sources) ? data.sources : [],
              at: new Date().toISOString(),
            },
          ]);
          if (mode === 'voice') speak(reply);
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
    [autoSpeak, base, input, languageCode, mode, sending, sessionKey, speak, speaking, stopSpeaking]
  );

  useEffect(() => {
    sendRef.current = send;
  }, [send]);

  const toggleLiveMode = useCallback(() => {
    const next = !liveMode;
    setLiveMode(next);
    if (next) {
      setAutoSpeak(true);
      setMode('voice');
      startVoice();
    } else {
      stopVoice();
    }
  }, [liveMode, startVoice, stopVoice]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void send();
    }
  };

  useEffect(() => {
    if (!isOpen) return undefined;
    // Freeze the parallax page while the assistant owns the screen; the message
    // list below opts out of Lenis via data-lenis-prevent so only it scrolls.
    return lockPageScroll();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      stopVoice();
      stopSpeaking();
      setLiveMode(false);
      setMode('voice');
      setHistoryOpen(false);
    }
  }, [isOpen, stopSpeaking, stopVoice]);

  useEffect(() => {
    return () => {
      stopVoice();
      stopSpeaking();
      try {
        mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
      } catch {}
      try {
        audioCtxRef.current?.close();
      } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [feedbackSent, setFeedbackSent] = useState<Record<string, 'helpful' | 'unhelpful'>>({});
  const [typingMsgId, setTypingMsgId] = useState<string | null>(null);
  const [emailFlow, setEmailFlow] = useState<{
    step: 'name' | 'email' | 'subject' | 'message';
    name?: string;
    email?: string;
    subject?: string;
  } | null>(null);

  const submitFeedback = async (msgId: string, botReply: string, rating: 'helpful' | 'unhelpful') => {
    setFeedbackSent((prev) => ({ ...prev, [msgId]: rating }));
    const idx = messages.findIndex((m) => m.id === msgId);
    const prevUserMsg = idx > 0 ? [...messages].slice(0, idx).reverse().find((m) => m.role === 'user')?.content : '';
    try {
      await fetch('/api/assistant/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionKey: sessionKey || undefined,
          userQuestion: prevUserMsg || 'Portfolio chat',
          botReply,
          rating,
        }),
      });
    } catch {
      // ignore network error
    }
  };

  if (!isOpen) return null;

  // Theme-aware translucent surfaces: warm creamy glass in light mode,
  // sleek obsidian glass in dark mode.
  const surface = {
    overlay: isLight ? 'bg-stone-900/15 backdrop-blur-[4px]' : 'bg-black/60 backdrop-blur-sm',
    panel: isLight
      ? 'border-[#E6DDD0] text-stone-800'
      : 'border-white/10 text-stone-100',
    panelStyle: isLight
      ? {
          background:
            'linear-gradient(165deg, rgba(252,249,244,0.96) 0%, rgba(246,240,231,0.94) 55%, rgba(240,232,220,0.95) 100%)',
          backdropFilter: 'blur(30px) saturate(140%)',
          WebkitBackdropFilter: 'blur(30px) saturate(140%)',
          boxShadow:
            '0 34px 90px rgba(80,60,40,0.14), 0 2px 10px rgba(80,60,40,0.06), inset 0 1px 0 rgba(255,255,255,0.9)',
        }
      : {
          background:
            'linear-gradient(165deg, rgba(13,16,26,0.94) 0%, rgba(9,11,18,0.92) 60%, rgba(12,14,22,0.94) 100%)',
          backdropFilter: 'blur(28px) saturate(135%)',
          WebkitBackdropFilter: 'blur(28px) saturate(135%)',
          boxShadow:
            '0 34px 96px rgba(0,0,0,0.68), inset 0 1px 0 rgba(255,255,255,0.08)',
        },
    hairline: isLight ? 'border-[#E6DDD0]' : 'border-white/10',
    headerBg: isLight ? 'bg-[#F5EFE6]/70' : 'bg-white/[0.03]',
    chromeBtn: isLight
      ? 'border-[#E2D8C9] bg-white/80 hover:bg-white text-stone-700'
      : 'border-white/10 bg-white/5 hover:bg-white/10 text-slate-300',
    pill: isLight
      ? 'border-[#b4233a]/20 bg-[#b4233a]/[0.08] text-[#8e1b2d]'
      : 'border-cyan-400/25 bg-cyan-400/10 text-cyan-200',
    mutedText: isLight ? 'text-stone-600' : 'text-slate-400',
    faintText: isLight ? 'text-stone-400' : 'text-slate-500',
    accentText: isLight ? 'text-[#8e1b2d]' : 'text-cyan-300',
    input: isLight
      ? 'bg-white/90 border-[#E2D8C9] focus:border-[#b4233a]/40 text-stone-800 placeholder:text-stone-400'
      : 'bg-[#0B0E17] border-white/10 focus:border-cyan-400/40 text-slate-100 placeholder:text-slate-500',
    footerBg: isLight ? 'bg-[#F5EFE6]/80' : 'bg-white/[0.02]',
  };

  const stageActive = listening || speaking;
  const stageCaption = transcribing ? 'Transcribing' : listening ? 'Listening' : speaking ? 'Speaking' : 'Standby';
  const statusLabel = transcribing
    ? 'transcribing'
    : listening
      ? 'listening'
      : speaking
        ? 'speaking'
        : sending || thinking
          ? 'thinking'
          : 'ready';
  const transcriptTurns = messages.filter((message) => message.id !== 'welcome');

  const startNewSession = () => {
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        content: 'Fresh session. Ask me anything about Sagar, or just start talking.',
        at: new Date().toISOString(),
      },
    ]);
    const next = createLocalSessionKey();
    setSessionKey(next);
    writeStored(SESSION_STORAGE_KEY, next);
    setHistoryOpen(false);
    setError(null);
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-end p-0 sm:p-6">
      <button
        type="button"
        aria-label="Close assistant"
        className={`absolute inset-0 ${surface.overlay}`}
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-label="JARVIS assistant"
        className={`relative w-full sm:w-[440px] h-[92dvh] sm:h-[min(780px,90dvh)] flex flex-col rounded-t-3xl sm:rounded-[28px] border ${surface.panel} overflow-hidden`}
        style={surface.panelStyle}
      >
        {/* Header: identity only — no ornament, no persistent 3D object */}
        <div className={`relative z-10 flex items-center gap-2.5 px-4 py-3 border-b ${surface.hairline} ${surface.headerBg}`}>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="text-[12px] font-semibold tracking-[0.24em] uppercase">JARVIS</h2>
              <span className={`text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded-full border ${surface.pill}`}>
                {statusLabel}
              </span>
              {bridgeOnline && (
                <span
                  className={`text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded-full border flex items-center gap-1 ${
                    isLight
                      ? 'border-emerald-700/25 text-emerald-700 bg-emerald-500/10'
                      : 'border-emerald-400/25 text-emerald-300/90 bg-emerald-400/10'
                  }`}
                >
                  <span className="w-1 h-1 rounded-full bg-emerald-500 animate-pulse" />
                  live
                </span>
              )}
            </div>
            <p className={`mt-0.5 text-[10px] truncate ${surface.mutedText}`}>
              {handoffSeen
                ? 'Sagar replied in this chat'
                : sttEngine === 'browser'
                  ? 'Voice assistant · device microphone'
                  : `Voice assistant · ${sttEngine}`}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              aria-label="Session history"
              title="Chat sessions"
              className={`w-8 h-8 rounded-lg border transition-colors flex items-center justify-center cursor-pointer ${surface.chromeBtn}`}
            >
              <History className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setMuted((prev) => !prev)}
              aria-label={muted ? 'Unmute voice' : 'Mute voice'}
              className={`w-8 h-8 rounded-lg border transition-colors flex items-center justify-center ${surface.chromeBtn}`}
            >
              {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setVoicePanelOpen((prev) => !prev)}
              aria-label="Voice settings"
              className={`w-8 h-8 rounded-lg border transition-colors flex items-center justify-center ${surface.chromeBtn}`}
            >
              <Headphones className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className={`w-8 h-8 rounded-lg border transition-colors flex items-center justify-center ${surface.chromeBtn}`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Clean Chat / Voice Session Bar (no header overlap) */}
        <div className={`px-4 py-2 border-b flex items-center justify-between ${surface.hairline} ${surface.headerBg}`}>
          <div className={`flex rounded-lg border p-0.5 ${isLight ? 'border-[#E2D8C9] bg-white/70' : 'border-white/10 bg-white/5'}`}>
            <button
              type="button"
              onClick={() => {
                stopVoice();
                setMode('text');
              }}
              className={`h-7 px-3 rounded-md text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                mode === 'text'
                  ? isLight
                    ? 'bg-[#b4233a] text-white'
                    : 'bg-cyan-500/85 text-white'
                  : surface.mutedText
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" /> Chat
            </button>
            <button
              type="button"
              onClick={() => setMode('voice')}
              className={`h-7 px-3 rounded-md text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                mode === 'voice'
                  ? isLight
                    ? 'bg-[#b4233a] text-white'
                    : 'bg-cyan-500/85 text-white'
                  : surface.mutedText
              }`}
            >
              <Mic className="w-3.5 h-3.5" /> Voice
            </button>
          </div>
          <span className={`text-[10px] font-mono ${surface.faintText}`}>
            {mode === 'text' ? 'Text-to-Text' : 'Voice Mode'}
          </span>
        </div>

        {/* Voice body: always displays the 3D sandy particle orb with Tap to speak below */}
        {mode === 'voice' && (
          <div className="relative flex-1 min-h-0 w-full flex flex-col items-center justify-center">
            <div className="relative flex-1 min-h-0 w-full flex flex-col items-center justify-center px-4 gap-4">
              <div
                className={`pointer-events-none absolute inset-0 transition-opacity duration-700 ${stageActive ? 'opacity-100' : 'opacity-65'}`}
                style={{
                  background: isLight
                    ? 'radial-gradient(circle at 50% 42%, rgba(252,249,244,0.6), rgba(246,240,231,0.2) 65%)'
                    : 'radial-gradient(circle at 50% 42%, rgba(56,189,248,0.12), transparent 66%)',
                }}
              />

              <div className="relative flex items-center justify-center transition-all duration-500">
                <JarvisVoiceStage
                  state={orbState}
                  getEnergy={() => energyRef.current}
                  isDark={!isLight}
                  caption={stageCaption}
                  active={stageActive}
                />
              </div>

              {!stageActive && (
                <button
                  type="button"
                  onClick={startVoice}
                  aria-label="Tap to speak"
                  className={`relative mx-auto flex h-11 items-center gap-2 rounded-full border px-5 text-[11px] font-semibold uppercase tracking-[0.18em] transition-all duration-300 active:scale-[0.97] cursor-pointer shadow-md ${
                    isLight
                      ? 'bg-white/90 hover:bg-white border-[#E2D8C9] text-[#8e1b2d]'
                      : 'bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-400/35 text-cyan-200'
                  }`}
                >
                  <Mic className="h-4 w-4" />
                  <span>Tap to speak</span>
                </button>
              )}

              {stageActive && (
                <button
                  type="button"
                  onClick={() => {
                    stopVoice();
                    stopSpeaking();
                  }}
                  className="self-center mt-4 flex h-10 items-center gap-1.5 rounded-full border px-4 text-[10px] font-semibold transition-all duration-300"
                  style={{
                    borderColor: isLight ? 'rgba(180,35,58,0.25)' : 'rgba(255,90,120,0.30)',
                    background: isLight ? 'rgba(180,35,58,0.08)' : 'rgba(255,90,120,0.10)',
                  }}
                >
                  <Square className="w-3 h-3" />
                  <span className={isLight ? 'text-stone-700' : 'text-rose-200'}>Stop</span>
                </button>
              )}
            </div>

            {/* The only text on screen — and only while it is speaking. */}
            <div className="relative min-h-[92px] px-6 pb-3 w-full flex flex-col items-center">
              {speaking && caption ? (
                <p
                  data-lenis-prevent
                  className={`mx-auto max-h-[104px] max-w-[360px] overflow-y-auto overscroll-contain text-center text-[13px] leading-relaxed ${
                    isLight ? 'text-stone-700' : 'text-slate-200'
                  }`}
                >
                  {caption}
                </p>
              ) : transcribing ? (
                <p className={`text-center text-[11px] font-mono uppercase tracking-[0.2em] ${surface.mutedText}`}>
                  Transcribing your voice…
                </p>
              ) : listening ? (
                <p className={`text-center text-[11px] font-mono uppercase tracking-[0.2em] ${surface.accentText}`}>
                  {sttEngine === 'browser' ? interim || 'Listening…' : 'Recording · tap Stop when done'}
                </p>
              ) : sending || thinking ? (
                <p className={`text-center text-[11px] font-mono uppercase tracking-[0.2em] ${surface.mutedText}`}>
                  Thinking…
                </p>
              ) : (
                <p className={`text-center text-[11px] ${surface.mutedText}`}>Speak naturally — JARVIS answers out loud.</p>
              )}
              {error && (
                <p className={`mt-1.5 text-center text-[10px] ${isLight ? 'text-rose-700' : 'text-rose-300'}`}>{error}</p>
              )}
            </div>
          </div>
        )}

        {/* Voice settings */}
        {voicePanelOpen && (
          <div className={`px-4 py-3 border-b ${surface.hairline} ${isLight ? 'bg-white/35' : 'bg-black/35'} space-y-3 text-[11px]`}>
            <div>
              <p className={`mb-1 ${surface.mutedText}`}>Voice</p>
              <select
                value={voiceId}
                onChange={(event) => setVoiceId(event.target.value)}
                className={`w-full rounded-lg border px-2 py-1.5 ${
                  isLight ? 'bg-white/70 border-stone-900/10 text-stone-700' : 'bg-[#060b14] border-white/10 text-slate-200'
                }`}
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
                <p className={`mb-1 ${surface.mutedText}`}>Language</p>
                <select
                  value={languageCode}
                  onChange={(event) => setLanguageCode(event.target.value)}
                  className={`w-full rounded-lg border px-2 py-1.5 ${
                    isLight ? 'bg-white/70 border-stone-900/10 text-stone-700' : 'bg-[#060b14] border-white/10 text-slate-200'
                  }`}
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
                    ? isLight
                      ? 'border-emerald-700/30 bg-emerald-500/10 text-emerald-700'
                      : 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
                    : surface.chromeBtn
                }`}
              >
                {autoSpeak ? <Check className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
                Auto-speak
              </button>
            </div>
            <p className={`text-[10px] flex items-center gap-1 ${surface.faintText}`}>
              <Globe2 className="w-3 h-3" /> General answers use free Wikipedia / web research with cited sources.
            </p>
          </div>
        )}

        {/* Messages — opt out of Lenis so wheel/touch scroll stays inside the panel */}
        <div
          ref={scrollRef}
          data-lenis-prevent
          className={
            mode === 'text'
              ? 'flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y px-4 py-4 space-y-3'
              : 'hidden'
          }
        >
          {messages.map((message) => {
            const isUser = message.role === 'user';
            const isAdmin = message.role === 'admin';
            return (
              <div key={message.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap break-words backdrop-blur-md ${
                    isUser
                      ? isLight
                        ? 'bg-[#b4233a]/[0.085] border border-[#b4233a]/20 text-[#4d1520] shadow-[0_2px_12px_rgba(180,35,58,0.08)]'
                        : 'bg-gradient-to-br from-rose-500/20 to-[#5c0f1c]/25 border border-rose-400/25 text-rose-50'
                      : isAdmin
                        ? isLight
                          ? 'bg-amber-50/80 border border-amber-600/20 text-amber-900'
                          : 'bg-amber-400/10 border border-amber-300/25 text-amber-50'
                        : isLight
                          ? 'bg-white/65 border border-white/85 text-stone-800 shadow-[0_2px_12px_rgba(15,23,42,0.05)]'
                          : 'bg-white/[0.045] border border-white/10 text-slate-100'
                  }`}
                >
                  {!isUser && (
                    <p className={`text-[9px] font-mono uppercase tracking-wider mb-1 ${isAdmin ? (isLight ? 'text-amber-700' : 'text-amber-300') : surface.accentText}`}>
                      {isAdmin ? 'Sagar · live' : 'Jarvis'}
                    </p>
                  )}
                  <TypedMessageText
                    text={message.content}
                    animate={!isUser && !isAdmin && (message.id === typingMsgId || (message.id === 'welcome' && isOpen))}
                  />
                  {!isUser && !isAdmin && message.id !== 'welcome' && (
                    <div className="mt-2 pt-1.5 border-t border-black/5 dark:border-white/5 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void submitFeedback(message.id, message.content, 'helpful')}
                        aria-label="Helpful"
                        className={`p-1 rounded-md text-[10px] flex items-center gap-1 transition-colors cursor-pointer ${
                          feedbackSent[message.id] === 'helpful'
                            ? 'text-emerald-500 font-semibold'
                            : surface.faintText + ' hover:text-emerald-500'
                        }`}
                      >
                        <ThumbsUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void submitFeedback(message.id, message.content, 'unhelpful')}
                        aria-label="Unhelpful"
                        className={`p-1 rounded-md text-[10px] flex items-center gap-1 transition-colors cursor-pointer ${
                          feedbackSent[message.id] === 'unhelpful'
                            ? 'text-rose-500 font-semibold'
                            : surface.faintText + ' hover:text-rose-500'
                        }`}
                      >
                        <ThumbsDown className="w-3 h-3" />
                      </button>
                      {feedbackSent[message.id] && (
                        <span className={`text-[9px] font-mono ${surface.faintText}`}>Thanks for feedback</span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {(sending || thinking) && (
            <div className="flex justify-start">
              <div className={`rounded-2xl px-3.5 py-2.5 border flex items-center gap-2 text-[12px] ${isLight ? 'bg-white/80 border-[#E2D8C9] text-stone-600' : 'bg-white/[0.045] border-white/10 text-slate-300'}`}>
                <span className="flex items-center gap-1">
                  <span className={`w-1.5 h-1.5 rounded-full animate-bounce ${isLight ? 'bg-[#b4233a]' : 'bg-cyan-400'}`} style={{ animationDelay: '0ms' }} />
                  <span className={`w-1.5 h-1.5 rounded-full animate-bounce ${isLight ? 'bg-[#b4233a]' : 'bg-cyan-400'}`} style={{ animationDelay: '150ms' }} />
                  <span className={`w-1.5 h-1.5 rounded-full animate-bounce ${isLight ? 'bg-[#b4233a]' : 'bg-cyan-400'}`} style={{ animationDelay: '300ms' }} />
                </span>
                <span>Jarvis is typing…</span>
              </div>
            </div>
          )}

          {listening && (
            <div className="flex justify-end">
              <div
                className={`rounded-2xl px-3.5 py-2 text-[11px] font-mono border flex items-center gap-2 ${
                  isLight
                    ? 'bg-emerald-500/10 border-emerald-700/25 text-emerald-700'
                    : 'bg-emerald-400/10 border-emerald-400/25 text-emerald-200'
                }`}
              >
                <Radio className="w-3 h-3 animate-pulse" />
                {interim || 'Listening…'}
              </div>
            </div>
          )}

          {error && (
            <div
              className={`rounded-xl border px-3 py-2 text-[11px] ${
                isLight ? 'border-rose-700/25 bg-rose-500/10 text-rose-800' : 'border-rose-400/25 bg-rose-500/10 text-rose-200'
              }`}
            >
              {error}
            </div>
          )}
        </div>

        {/* Quick prompts */}
        {mode === 'text' && messages.length <= 1 && (
          <div className="px-4 pb-2 flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => void send(prompt)}
                className={`text-[10px] px-2.5 py-1.5 rounded-full border backdrop-blur-md transition-colors ${
                  isLight
                    ? 'border-stone-900/10 bg-white/50 text-stone-600 hover:border-[#b4233a]/35 hover:text-[#8e1b2d]'
                    : 'border-white/10 bg-white/[0.04] text-slate-300 hover:border-rose-400/30 hover:text-rose-200'
                }`}
              >
                {prompt}
              </button>
            ))}
          </div>
        )}

        {/* Composer — text mode only; voice mode keeps a single caption */}
        {mode === 'text' && (
        <div className={`px-3 pb-3 pt-2.5 border-t ${surface.hairline} ${surface.footerBg}`}>
          <div className="flex items-center justify-end mb-1.5">
            <span className={`text-[9px] font-mono ${surface.faintText}`}>
              {bridgeOnline ? 'admin bridge online' : 'ai only'}
            </span>
          </div>
          <div className="flex items-center gap-2 justify-center">
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={handleKeyDown}
              rows={1}
              placeholder="Ask JARVIS anything…"
              className={`flex-1 resize-none max-h-28 rounded-xl border focus:outline-none px-3 py-2 text-[13px] ${surface.input}`}
            />
            <button
              type="button"
              onClick={() => void send()}
              disabled={sending || !input.trim()}
              aria-label="Send message"
              className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#c2263f] to-[#7d1226] text-white flex items-center justify-center shadow-lg shadow-rose-900/25 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </div>
        </div>
        )}

        {/* Session history — the transcript lives here, not in the voice view */}
        {historyOpen && (
          <div
            className="absolute inset-0 z-30 flex flex-col"
            style={{
              background: isLight ? 'rgba(250,246,240,0.96)' : 'rgba(8,6,8,0.95)',
              backdropFilter: 'blur(26px)',
              WebkitBackdropFilter: 'blur(26px)',
            }}
          >
            <div className={`flex items-center justify-between border-b px-4 py-3 ${surface.hairline}`}>
              <div>
                <p className={`text-[10px] font-mono uppercase tracking-[0.24em] ${surface.mutedText}`}>Session history</p>
                <p className={`mt-0.5 text-[10px] ${surface.faintText}`}>{transcriptTurns.length} turns · this session</p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                aria-label="Close history"
                className={`flex h-8 w-8 items-center justify-center rounded-lg border ${surface.chromeBtn}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div data-lenis-prevent className="flex-1 min-h-0 space-y-2 overflow-y-auto overscroll-contain px-4 py-3">
              {transcriptTurns.length === 0 && (
                <p className={`text-[12px] ${surface.mutedText}`}>Nothing yet. Start talking and the transcript lands here.</p>
              )}
              {transcriptTurns.map((turn) => (
                <div
                  key={turn.id}
                  className={`rounded-xl border px-3 py-2 ${
                    turn.role === 'user'
                      ? isLight
                        ? 'border-[#b4233a]/15 bg-[#b4233a]/[0.06]'
                        : 'border-rose-400/15 bg-rose-400/[0.07]'
                      : isLight
                        ? 'border-white/80 bg-white/60'
                        : 'border-white/10 bg-white/[0.04]'
                  }`}
                >
                  <p
                    className={`text-[9px] font-mono uppercase tracking-wider ${
                      turn.role === 'user' ? surface.accentText : turn.role === 'admin' ? (isLight ? 'text-amber-700' : 'text-amber-300') : surface.faintText
                    }`}
                  >
                    {turn.role === 'user' ? 'You' : turn.role === 'admin' ? 'Sagar · live' : 'Jarvis'}
                  </p>
                  <p className={`mt-0.5 line-clamp-4 text-[12px] leading-relaxed ${isLight ? 'text-stone-700' : 'text-slate-300'}`}>
                    {turn.content}
                  </p>
                </div>
              ))}
            </div>
            <div className={`border-t px-3 py-3 ${surface.hairline}`}>
              <button
                type="button"
                onClick={startNewSession}
                className="h-9 w-full rounded-xl bg-gradient-to-tr from-[#c2263f] to-[#7d1226] text-[11px] font-semibold text-white shadow-lg shadow-rose-900/25"
              >
                Start a new session
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default JarvisAssistant;
