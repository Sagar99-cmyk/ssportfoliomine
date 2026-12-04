import React, { useState, useEffect, useRef } from 'react';
import {
  Send,
  Mic,
  Volume2,
  VolumeX,
  RefreshCw,
  Trash2,
  Sparkles,
  Copy,
  Check,
  Square,
  Radio,
  CheckCircle2,
  AlertTriangle,
  Headphones,
} from 'lucide-react';
import {
  ChatMessage,
  ProviderId,
  ProviderState,
  loadProviderStates,
  resetAllProviderStates,
  streamChatWithFallback,
  OPENROUTER_MODELS,
  INFRA_PROVIDERS,
} from '../../services/adminAiService';
import { api } from '../../services/api';

interface UiMessage extends ChatMessage {
  id: string;
  timestamp: string;
  providerName?: string;
  model?: string;
  fallbackHistory?: string[];
  actionResults?: { ok: boolean; label: string }[];
}

interface AdminChatbotProps {
  isDark?: boolean;
  portfolioContext?: {
    projectsCount: number;
    skillsCount: number;
    unreadMessagesCount: number;
    subscribersCount: number;
    projects?: { id: string; title: string; category: string; featured?: boolean }[];
    skills?: { id: string; name: string; category: string; proficiencyLevel?: string }[];
    profileName?: string;
    profileTitle?: string;
    resumeUrl?: string;
    educationCount?: number;
    achievementsCount?: number;
    dbConnected?: boolean;
    messages?: { id: string; name: string; email: string; subject: string; read?: boolean }[];
  };
  onRefreshData?: () => Promise<void> | void;
  onNavigateTab?: (tab: string) => void;
}

const CHAT_STORAGE_KEY = 'admin_jarvis_chat_history_v2';

const QUICK_PROMPTS = [
  'How is my portfolio looking today?',
  'Add skill Apache Spark in Big Data',
  'Open my Resume tab',
  'Summarize my unread inbox messages',
];

function cleanNaturalText(text: string): string {
  return text
    .replace(/<<<ACTION[\s\S]*?(ACTION>>>|$)/g, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const AdminChatbot: React.FC<AdminChatbotProps> = ({
  isDark = true,
  portfolioContext,
  onRefreshData,
  onNavigateTab,
}) => {
  const [messages, setMessages] = useState<UiMessage[]>(() => {
    try {
      const saved = localStorage.getItem(CHAT_STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return [
      {
        id: 'welcome',
        role: 'assistant',
        content:
          'Hey Sagar, JARVIS is online and synced with your MySQL database. Turn on Live Voice to talk hands-free, or ask me to manage your projects, skills, resume, or inbox.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        providerName: 'JARVIS Ready',
      },
    ];
  });

  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [providers, setProviders] = useState<ProviderState[]>(() => loadProviderStates());
  const [preferredProvider, setPreferredProvider] = useState<ProviderId | 'auto'>('auto');
  const [selectedModel, setSelectedModel] = useState<string>(OPENROUTER_MODELS[0].id);
  const [selectedInfra, setSelectedInfra] = useState<string>('auto');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Live Hands-Free Voice & Speech-to-Speech
  const [liveVoiceMode, setLiveVoiceMode] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [speechToSpeechEnabled, setSpeechToSpeechEnabled] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechRate, setSpeechRate] = useState(1.0);
  const [voiceEngine, setVoiceEngine] = useState<'inworld' | 'sarvam' | 'browser'>('inworld');
  const [voices, setVoices] = useState<{ id: string; name: string }[]>([
    { id: 'zany-star-3029__sagar_singh', name: 'Sagar Singh (Inworld Clone)' },
    { id: 'James', name: 'James (Inworld TTS-2)' },
    { id: 'Timothy', name: 'Timothy (Inworld TTS-2)' },
    { id: 'Ashley', name: 'Ashley (Inworld Warm Female)' },
    { id: 'Dennis', name: 'Dennis (Inworld Pro Male)' },
    { id: 'sarvam:abhilash', name: 'Abhilash (Sarvam Indian Male)' },
    { id: 'sarvam:anushka', name: 'Anushka (Sarvam Indian Female)' },
    { id: 'sarvam:karun', name: 'Karun (Sarvam Deep Male)' },
    { id: 'sarvam:manisha', name: 'Manisha (Sarvam Natural Female)' },
  ]);
  const [selectedVoice, setSelectedVoice] = useState<string>('zany-star-3029__sagar_singh');
  const [ttsLanguage, setTtsLanguage] = useState<'AUTO' | 'en-US' | 'hi-IN'>('AUTO');

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const liveVoiceRef = useRef(false);
  const isBusyRef = useRef(false);
  const selectedVoiceRef = useRef(selectedVoice);
  const ttsLanguageRef = useRef(ttsLanguage);
  const speechRateRef = useRef(speechRate);

  useEffect(() => {
    selectedVoiceRef.current = selectedVoice;
  }, [selectedVoice]);

  useEffect(() => {
    ttsLanguageRef.current = ttsLanguage;
  }, [ttsLanguage]);

  useEffect(() => {
    speechRateRef.current = speechRate;
  }, [speechRate]);

  useEffect(() => {
    liveVoiceRef.current = liveVoiceMode;
  }, [liveVoiceMode]);

  useEffect(() => {
    isBusyRef.current = isLoading || isSpeaking;
  }, [isLoading, isSpeaking]);

  useEffect(() => {
    try {
      localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(messages.slice(-40)));
    } catch {
      // ignore
    }
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    const token = api.getAuthToken() || '';
    fetch('/api/admin/ai/voices', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data?.voices) && data.voices.length > 0) {
          setVoices(data.voices);
        }
      })
      .catch(() => {
        // keep default voice list
      });

    return () => {
      liveVoiceRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const startVoiceListener = () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SpeechRecognitionCtor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) {
      alert('Speech Recognition is not supported in this browser. Please use Chrome or Edge.');
      setLiveVoiceMode(false);
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = 'en-US';
    recognition.interimResults = true;
    recognition.continuous = false;

    let finalTranscript = '';

    recognition.onstart = () => {
      setIsListening(true);
      setInterimTranscript('');
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    recognition.onresult = (event: any) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalTranscript += transcript;
        } else {
          interim += transcript;
        }
      }
      setInterimTranscript(interim || finalTranscript);
    };

    recognition.onerror = () => {
      setIsListening(false);
      setInterimTranscript('');
      if (liveVoiceRef.current && !isBusyRef.current) {
        setTimeout(() => {
          if (liveVoiceRef.current && !isBusyRef.current) startVoiceListener();
        }, 600);
      }
    };

    recognition.onend = () => {
      setIsListening(false);
      setInterimTranscript('');
      if (finalTranscript.trim()) {
        handleSend(finalTranscript.trim());
      } else if (liveVoiceRef.current && !isBusyRef.current) {
        setTimeout(() => {
          if (liveVoiceRef.current && !isBusyRef.current) startVoiceListener();
        }, 400);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      // ignore already started
    }
  };

  const toggleLiveVoiceMode = () => {
    if (liveVoiceMode) {
      setLiveVoiceMode(false);
      liveVoiceRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      setIsListening(false);
    } else {
      setLiveVoiceMode(true);
      liveVoiceRef.current = true;
      setSpeechToSpeechEnabled(true);
      stopSpeaking();
      startVoiceListener();
    }
  };

  const stopSpeaking = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  };

  const speakWithBrowserFallback = (clean: string) => {
    if (!('speechSynthesis' in window)) {
      if (liveVoiceRef.current) startVoiceListener();
      return;
    }
    setVoiceEngine('browser');
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.rate = speechRate;
    utterance.pitch = 1.0;
    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => {
      setIsSpeaking(false);
      if (liveVoiceRef.current) {
        setTimeout(() => {
          if (liveVoiceRef.current) startVoiceListener();
        }, 350);
      }
    };
    utterance.onerror = () => {
      setIsSpeaking(false);
      if (liveVoiceRef.current) {
        setTimeout(() => {
          if (liveVoiceRef.current) startVoiceListener();
        }, 450);
      }
    };
    window.speechSynthesis.speak(utterance);
  };

  const speakText = async (text: string) => {
    stopSpeaking();
    const clean = cleanNaturalText(text);
    if (!clean) {
      if (liveVoiceRef.current) startVoiceListener();
      return;
    }

    try {
      setIsSpeaking(true);
      const token = api.getAuthToken() || '';
      const res = await fetch('/api/admin/ai/tts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          text: clean,
          voiceId: selectedVoiceRef.current,
          speakingRate: speechRateRef.current,
          language: ttsLanguageRef.current,
        }),
      });

      if (!res.ok) {
        setIsSpeaking(false);
        speakWithBrowserFallback(clean);
        return;
      }

      const blob = await res.blob();
      if (!blob || blob.size === 0) {
        setIsSpeaking(false);
        speakWithBrowserFallback(clean);
        return;
      }

      const engineHeader = res.headers.get('X-TTS-Engine');
      setVoiceEngine(engineHeader === 'sarvam' ? 'sarvam' : 'inworld');
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioRef.current = audio;

      audio.onended = () => {
        URL.revokeObjectURL(url);
        audioRef.current = null;
        setIsSpeaking(false);
        if (liveVoiceRef.current) {
          setTimeout(() => {
            if (liveVoiceRef.current) startVoiceListener();
          }, 350);
        }
      };

      audio.onerror = () => {
        URL.revokeObjectURL(url);
        audioRef.current = null;
        setIsSpeaking(false);
        speakWithBrowserFallback(clean);
      };

      await audio.play();
    } catch {
      setIsSpeaking(false);
      speakWithBrowserFallback(clean);
    }
  };

  const typeOutNaturally = async (botId: string, fullCleanText: string) => {
    const words = fullCleanText.split(/(\s+)/);
    let current = '';
    for (let i = 0; i < words.length; i++) {
      current += words[i];
      const snapshot = current;
      setMessages((prev) =>
        prev.map((m) => (m.id === botId ? { ...m, content: snapshot } : m))
      );
      if (i % 2 === 0) {
        await new Promise((r) => setTimeout(r, 22));
      }
    }
  };

  const executeAdminActions = async (
    rawReply: string
  ): Promise<{ cleanText: string; results: { ok: boolean; label: string }[] }> => {
    const actionRegex = /<<<ACTION\s*([\s\S]*?)\s*ACTION>>>/g;
    const results: { ok: boolean; label: string }[] = [];
    let match: RegExpExecArray | null;
    let mutated = false;

    while ((match = actionRegex.exec(rawReply)) !== null) {
      try {
        const cmd = JSON.parse(match[1].trim());
        switch (cmd.type) {
          case 'create_project': {
            const p = await api.createProject({
              title: cmd.data?.title || 'Untitled Project',
              category: cmd.data?.category || 'Data Analytics',
              shortDescription: cmd.data?.shortDescription || cmd.data?.description || 'Analytics project',
              technologies: Array.isArray(cmd.data?.technologies) ? cmd.data.technologies : ['Python', 'SQL'],
              difficulty: cmd.data?.difficulty || 'Intermediate',
              featured: Boolean(cmd.data?.featured),
              githubUrl: cmd.data?.githubUrl || '',
              liveDemoUrl: cmd.data?.liveDemoUrl || '',
            });
            results.push({ ok: true, label: `Created project: ${p.title}` });
            mutated = true;
            break;
          }
          case 'update_project': {
            const p = await api.updateProject(String(cmd.id), cmd.data || {});
            results.push({ ok: true, label: `Updated project: ${p.title || cmd.id}` });
            mutated = true;
            break;
          }
          case 'delete_project': {
            await api.deleteProject(String(cmd.id));
            results.push({ ok: true, label: `Deleted project ${cmd.id}` });
            mutated = true;
            break;
          }
          case 'create_skill': {
            const s = await api.createSkill({
              name: cmd.data?.name || 'New Skill',
              category: cmd.data?.category || 'Analytics',
              proficiencyLevel: cmd.data?.proficiencyLevel || 'Advanced',
              description: cmd.data?.description || `${cmd.data?.name || 'Skill'} for data analytics`,
              toolsUsed: Array.isArray(cmd.data?.toolsUsed) ? cmd.data.toolsUsed : [],
              featured: Boolean(cmd.data?.featured ?? true),
            });
            results.push({ ok: true, label: `Added skill: ${s.name}` });
            mutated = true;
            break;
          }
          case 'update_skill': {
            const s = await api.updateSkill(String(cmd.id), cmd.data || {});
            results.push({ ok: true, label: `Updated skill: ${s.name || cmd.id}` });
            mutated = true;
            break;
          }
          case 'delete_skill': {
            await api.deleteSkill(String(cmd.id));
            results.push({ ok: true, label: `Deleted skill ${cmd.id}` });
            mutated = true;
            break;
          }
          case 'update_profile': {
            await api.updateProfile(cmd.data || {});
            results.push({ ok: true, label: 'Updated profile in MySQL' });
            mutated = true;
            break;
          }
          case 'create_education': {
            const ed = await api.createEducation(cmd.data || {});
            results.push({ ok: true, label: `Added education: ${ed.degree || 'Entry'}` });
            mutated = true;
            break;
          }
          case 'create_achievement': {
            const ac = await api.createAchievement(cmd.data || {});
            results.push({ ok: true, label: `Added achievement: ${ac.title || 'Entry'}` });
            mutated = true;
            break;
          }
          case 'mark_message_read': {
            await api.markMessageRead(String(cmd.id), cmd.read ?? true);
            results.push({ ok: true, label: `Marked message as ${cmd.read === false ? 'unread' : 'read'}` });
            mutated = true;
            break;
          }
          case 'delete_message': {
            await api.deleteMessage(String(cmd.id));
            results.push({ ok: true, label: `Deleted message ${cmd.id}` });
            mutated = true;
            break;
          }
          case 'navigate_tab': {
            if (cmd.tab && onNavigateTab) {
              onNavigateTab(String(cmd.tab));
              results.push({ ok: true, label: `Opened ${cmd.tab} tab` });
            }
            break;
          }
          default:
            results.push({ ok: false, label: `Unknown action: ${cmd.type}` });
        }
      } catch (err: unknown) {
        results.push({
          ok: false,
          label: `Action failed: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    }

    if (mutated && onRefreshData) {
      await onRefreshData();
    }

    const cleanText = cleanNaturalText(rawReply);
    return { cleanText: cleanText || 'Done! Your database has been updated.', results };
  };

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || isLoading) return;

    if (recognitionRef.current && isListening) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }

    const userMsg: UiMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!overrideText) setInput('');
    setIsLoading(true);

    const systemPrompt: ChatMessage = {
      role: 'system',
      content: `You are JARVIS, Sagar Singh's personal AI assistant for his Data Analytics Portfolio & MySQL Admin Panel.
STYLE RULES (VERY IMPORTANT):
1. Reply in short, sweet, natural human conversation—usually 1 to 3 concise sentences.
2. NEVER use markdown or special formatting symbols like **, ##, *, \`, or bullet lists. Write plain, warm, natural sentences only.
3. You are directly connected to his MySQL database.

LIVE DATABASE STATE:
- Database: ${portfolioContext?.dbConnected ? 'Connected' : 'Active'}
- Profile: ${portfolioContext?.profileName || 'Sagar Singh'} (${portfolioContext?.profileTitle || 'Data Analyst'})
- Resume: ${portfolioContext?.resumeUrl || 'Sagar_Singh_Resume.pdf'}
- Projects (${portfolioContext?.projectsCount ?? 0}): ${JSON.stringify(portfolioContext?.projects || [])}
- Skills (${portfolioContext?.skillsCount ?? 0}): ${JSON.stringify(portfolioContext?.skills || [])}
- Inbox (${portfolioContext?.unreadMessagesCount ?? 0} unread): ${JSON.stringify(portfolioContext?.messages || [])}
- Subscribers: ${portfolioContext?.subscribersCount ?? 0}

ACTION PROTOCOL (include at the end when user asks to add, update, delete, or open a section):
- <<<ACTION {"type":"create_project","data":{"title":"...","category":"Data Analytics","shortDescription":"...","technologies":["Python","SQL"],"difficulty":"Intermediate","featured":true}} ACTION>>>
- <<<ACTION {"type":"update_project","id":"PROJECT_ID","data":{"title":"...","featured":true}} ACTION>>>
- <<<ACTION {"type":"delete_project","id":"PROJECT_ID"} ACTION>>>
- <<<ACTION {"type":"create_skill","data":{"name":"...","category":"Data Analytics","proficiencyLevel":"Advanced","description":"..."}} ACTION>>>
- <<<ACTION {"type":"update_skill","id":"SKILL_ID","data":{"proficiencyLevel":"Expert"}} ACTION>>>
- <<<ACTION {"type":"delete_skill","id":"SKILL_ID"} ACTION>>>
- <<<ACTION {"type":"update_profile","data":{"designation":"...","aboutBio":"..."}} ACTION>>>
- <<<ACTION {"type":"create_education","data":{"degree":"...","institution":"...","period":"...","gradeGpa":"..."}} ACTION>>>
- <<<ACTION {"type":"create_achievement","data":{"title":"...","issuer":"...","issueDate":"..."}} ACTION>>>
- <<<ACTION {"type":"mark_message_read","id":"MSG_ID","read":true} ACTION>>>
- <<<ACTION {"type":"delete_message","id":"MSG_ID"} ACTION>>>
- <<<ACTION {"type":"navigate_tab","tab":"projects|skills|profile|resume|inbox|overview|database"} ACTION>>>`,
    };

    const history: ChatMessage[] = [
      systemPrompt,
      ...messages.slice(-10).map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: text },
    ];

    const botId = `bot-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: botId,
        role: 'assistant',
        content: '',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        providerName: 'JARVIS',
      },
    ]);

    try {
      const res = await streamChatWithFallback(history, {
        model: selectedModel,
        infraProvider: selectedInfra,
        preferredProviderId: preferredProvider === 'auto' ? undefined : preferredProvider,
      });
      setProviders(loadProviderStates());

      const { cleanText, results } = await executeAdminActions(res.reply);
      await typeOutNaturally(botId, cleanText);

      setMessages((prev) =>
        prev.map((m) =>
          m.id === botId
            ? {
                ...m,
                content: cleanText,
                providerName: res.providerName,
                model: res.model,
                fallbackHistory: res.fallbackHistory,
                actionResults: results,
              }
            : m
        )
      );

      if (speechToSpeechEnabled) {
        speakText(cleanText);
      } else if (liveVoiceRef.current) {
        startVoiceListener();
      }
    } catch (err: unknown) {
      setProviders(loadProviderStates());
      const errText = `Sorry, I couldn't reach the AI provider right now. ${err instanceof Error ? err.message : ''}`;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === botId ? { ...m, content: errText, providerName: 'Offline' } : m
        )
      );
      if (liveVoiceRef.current) startVoiceListener();
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleClearChat = () => {
    stopSpeaking();
    setMessages([
      {
        id: 'welcome-reset',
        role: 'assistant',
        content: 'Fresh slate! How can I help you with your portfolio today?',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        providerName: 'JARVIS Ready',
      },
    ]);
  };

  const orbState = isListening
    ? 'listening'
    : isLoading
    ? 'thinking'
    : isSpeaking
    ? 'speaking'
    : 'idle';

  return (
    <div
      className={`flex flex-col h-full min-h-[520px] rounded-3xl border backdrop-blur-2xl shadow-2xl overflow-hidden transition-colors ${
        isDark
          ? 'border-cyan-400/20 bg-slate-950/35 text-slate-100'
          : 'border-slate-300/70 bg-white/65 text-slate-900'
      }`}
    >
      {/* JARVIS Glass Header */}
      <div
        className={`p-4 border-b backdrop-blur-xl ${
          isDark
            ? 'border-white/10 bg-slate-900/40'
            : 'border-slate-200/80 bg-white/60'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {/* Animated JARVIS Arc Orb */}
            <div className="relative w-11 h-11 flex items-center justify-center shrink-0">
              <div
                className={`absolute inset-0 rounded-full border-2 transition-all duration-500 ${
                  orbState === 'listening'
                    ? 'border-emerald-400 animate-ping opacity-60'
                    : orbState === 'speaking'
                    ? 'border-cyan-400 animate-pulse scale-110'
                    : orbState === 'thinking'
                    ? 'border-violet-400 border-t-transparent animate-spin'
                    : 'border-cyan-400/40'
                }`}
              />
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center shadow-lg ${
                  orbState === 'listening'
                    ? 'bg-gradient-to-br from-emerald-400 to-cyan-500 shadow-emerald-500/40'
                    : orbState === 'speaking'
                    ? 'bg-gradient-to-br from-cyan-400 to-indigo-500 shadow-cyan-500/40'
                    : 'bg-gradient-to-br from-cyan-500 to-indigo-600 shadow-cyan-500/25'
                }`}
              >
                <Sparkles className="w-4 h-4 text-white" />
              </div>
            </div>

            <div>
              <h2 className="text-base font-bold flex items-center gap-2">
                <span>JARVIS</span>
                <span
                  className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                    isDark
                      ? 'bg-cyan-500/15 text-cyan-300 border-cyan-400/30'
                      : 'bg-cyan-50 text-cyan-700 border-cyan-300'
                  }`}
                >
                  {orbState === 'listening'
                    ? 'Listening...'
                    : orbState === 'speaking'
                    ? 'Speaking'
                    : orbState === 'thinking'
                    ? 'Thinking'
                    : 'MySQL Synced'}
                </span>
              </h2>
              <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                Personal Assistant •{' '}
                {voiceEngine === 'inworld'
                  ? 'Inworld TTS-2 Voice'
                  : voiceEngine === 'sarvam'
                  ? 'Sarvam Bulbul v2 Voice'
                  : 'Browser Voice'}{' '}
                • Live DB
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Live Hands-Free Voice Mode */}
            <button
              onClick={toggleLiveVoiceMode}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                liveVoiceMode
                  ? 'bg-emerald-500 text-white border-emerald-400 shadow-lg shadow-emerald-500/30 animate-pulse'
                  : isDark
                  ? 'bg-white/5 text-cyan-200 border-cyan-400/30 hover:bg-cyan-500/15'
                  : 'bg-cyan-50 text-cyan-700 border-cyan-300 hover:bg-cyan-100'
              }`}
              title="Hands-free continuous conversation: speak, auto-reply, and keep listening"
            >
              <Headphones className="w-3.5 h-3.5" />
              <span>{liveVoiceMode ? 'Live Voice ON' : 'Live Voice'}</span>
            </button>

            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className={`text-xs rounded-xl px-2.5 py-1.5 border outline-none ${
                isDark
                  ? 'bg-slate-900/70 text-cyan-200 border-white/15'
                  : 'bg-white/80 text-slate-800 border-slate-300'
              }`}
              title="AI Model"
            >
              {OPENROUTER_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>

            <select
              value={selectedInfra}
              onChange={(e) => setSelectedInfra(e.target.value)}
              className={`text-xs rounded-xl px-2.5 py-1.5 border outline-none ${
                isDark
                  ? 'bg-slate-900/70 text-indigo-200 border-white/15'
                  : 'bg-white/80 text-slate-800 border-slate-300'
              }`}
              title="Infrastructure Provider"
            >
              {INFRA_PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>

            <select
              value={selectedVoice}
              onChange={(e) => setSelectedVoice(e.target.value)}
              className={`text-xs rounded-xl px-2.5 py-1.5 border outline-none ${
                isDark
                  ? 'bg-slate-900/70 text-emerald-200 border-white/15'
                  : 'bg-white/80 text-slate-800 border-slate-300'
              }`}
              title="Select JARVIS Voice"
            >
              {voices.map((v) => (
                <option key={v.id} value={v.id}>
                  Voice: {v.name}
                </option>
              ))}
            </select>

            <select
              value={ttsLanguage}
              onChange={(e) => setTtsLanguage(e.target.value as 'AUTO' | 'en-US' | 'hi-IN')}
              className={`text-xs rounded-xl px-2 py-1.5 border outline-none ${
                isDark
                  ? 'bg-slate-900/70 text-cyan-200 border-white/15'
                  : 'bg-white/80 text-slate-800 border-slate-300'
              }`}
              title="Voice Language"
            >
              <option value="AUTO">Lang: Auto</option>
              <option value="en-US">Lang: EN</option>
              <option value="hi-IN">Lang: HI</option>
            </select>

            <button
              onClick={() => {
                if (speechToSpeechEnabled) stopSpeaking();
                setSpeechToSpeechEnabled(!speechToSpeechEnabled);
              }}
              className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                speechToSpeechEnabled
                  ? isDark
                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400/30'
                    : 'bg-cyan-50 text-cyan-700 border-cyan-300'
                  : isDark
                  ? 'bg-white/5 text-slate-400 border-white/10'
                  : 'bg-slate-100 text-slate-500 border-slate-200'
              }`}
              title={speechToSpeechEnabled ? 'Mute voice replies' : 'Enable voice replies'}
            >
              {speechToSpeechEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            </button>

            {isSpeaking && (
              <button
                onClick={stopSpeaking}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-rose-500/20 text-rose-300 border border-rose-500/30 cursor-pointer"
              >
                <Square className="w-3 h-3 fill-current" /> Stop
              </button>
            )}

            <select
              value={speechRate}
              onChange={(e) => setSpeechRate(Number(e.target.value))}
              className={`text-xs rounded-xl px-2 py-1.5 border outline-none ${
                isDark
                  ? 'bg-slate-900/70 text-slate-300 border-white/10'
                  : 'bg-white/80 text-slate-700 border-slate-300'
              }`}
              title="Voice speed"
            >
              <option value={0.9}>0.9x</option>
              <option value={1.05}>1.0x</option>
              <option value={1.2}>1.2x</option>
            </select>

            <button
              onClick={() => setProviders(resetAllProviderStates())}
              className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                isDark
                  ? 'bg-white/5 hover:bg-white/10 text-slate-300 border-white/10'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
              }`}
              title="Reset N-1 provider quotas"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={handleClearChat}
              className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                isDark
                  ? 'bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 border-white/10'
                  : 'bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 border-slate-200'
              }`}
              title="Clear conversation"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Compact N-1 Provider Status Pills */}
        <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            onClick={() => setPreferredProvider('auto')}
            className={`px-2.5 py-0.5 rounded-full text-[10px] font-medium border whitespace-nowrap transition-all cursor-pointer ${
              preferredProvider === 'auto'
                ? 'bg-cyan-500 text-white border-cyan-400'
                : isDark
                ? 'bg-white/5 text-slate-400 border-white/10'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            Auto N-1
          </button>
          {providers.map((p) => {
            const dotColor =
              p.status === 'ready'
                ? 'bg-emerald-400'
                : p.status === 'cooldown'
                ? 'bg-amber-400'
                : p.status === 'exhausted'
                ? 'bg-rose-400'
                : 'bg-slate-400';
            return (
              <button
                key={p.id}
                onClick={() => setPreferredProvider(p.id)}
                className={`flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-medium border whitespace-nowrap transition-all cursor-pointer ${
                  preferredProvider === p.id
                    ? isDark
                      ? 'bg-white/15 text-white border-white/30'
                      : 'bg-slate-800 text-white border-slate-800'
                    : isDark
                    ? 'bg-white/5 text-slate-400 border-white/10'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                <span>{p.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Transparent Chat Stream */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <div key={msg.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed backdrop-blur-md ${
                  isUser
                    ? 'bg-gradient-to-br from-cyan-500 to-indigo-600 text-white rounded-br-sm shadow-lg shadow-cyan-500/20'
                    : isDark
                    ? 'bg-white/[0.06] border border-white/10 text-slate-100 rounded-bl-sm'
                    : 'bg-white/85 border border-slate-200 text-slate-800 rounded-bl-sm shadow-sm'
                }`}
              >
                <div className="whitespace-pre-wrap break-words">{msg.content}</div>

                {msg.actionResults && msg.actionResults.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {msg.actionResults.map((ar, idx) => (
                      <div
                        key={idx}
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border ${
                          ar.ok
                            ? isDark
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : isDark
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        {ar.ok ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{ar.label}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div
                  className={`mt-1.5 pt-1 border-t flex items-center justify-between gap-4 text-[10px] ${
                    isUser
                      ? 'border-white/15 text-cyan-100'
                      : isDark
                      ? 'border-white/10 text-slate-400'
                      : 'border-slate-200 text-slate-500'
                  }`}
                >
                  <span>
                    {msg.timestamp}
                    {!isUser && msg.providerName ? ` • ${msg.providerName}` : ''}
                  </span>

                  {!isUser && (
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => speakText(msg.content)}
                        className="hover:opacity-100 opacity-75 transition-opacity cursor-pointer"
                        title="Read aloud"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleCopy(msg.id, msg.content)}
                        className="hover:opacity-100 opacity-75 transition-opacity cursor-pointer"
                        title="Copy"
                      >
                        {copiedId === msg.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {isLoading && (
          <div className="flex justify-start">
            <div
              className={`rounded-2xl px-4 py-2 text-xs flex items-center gap-2 border ${
                isDark
                  ? 'bg-white/5 border-white/10 text-cyan-300'
                  : 'bg-white/80 border-slate-200 text-cyan-700'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 animate-spin" />
              <span>JARVIS is thinking...</span>
            </div>
          </div>
        )}

        {isListening && (
          <div className="flex justify-end">
            <div className="bg-emerald-500/15 border border-emerald-400/40 rounded-2xl px-4 py-2 text-xs text-emerald-300 flex items-center gap-2 animate-pulse">
              <Radio className="w-3.5 h-3.5 text-emerald-400" />
              <span>{interimTranscript || 'Listening... speak naturally'}</span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Quick Prompts */}
      <div className={`px-4 py-2 border-t flex items-center gap-2 overflow-x-auto ${isDark ? 'border-white/5' : 'border-slate-200/70'}`}>
        {QUICK_PROMPTS.map((qp) => (
          <button
            key={qp}
            onClick={() => handleSend(qp)}
            disabled={isLoading}
            className={`px-3 py-1 rounded-full text-[11px] border whitespace-nowrap transition-colors cursor-pointer ${
              isDark
                ? 'bg-white/5 hover:bg-cyan-500/20 text-slate-300 hover:text-cyan-200 border-white/10'
                : 'bg-white/80 hover:bg-cyan-50 text-slate-700 hover:text-cyan-700 border-slate-200'
            }`}
          >
            {qp}
          </button>
        ))}
      </div>

      {/* Input Bar */}
      <div
        className={`p-3 border-t flex items-center gap-2 backdrop-blur-xl ${
          isDark ? 'border-white/10 bg-slate-900/40' : 'border-slate-200/80 bg-white/60'
        }`}
      >
        <button
          onClick={() => {
            if (isListening && recognitionRef.current) {
              recognitionRef.current.stop();
              setIsListening(false);
            } else {
              stopSpeaking();
              startVoiceListener();
            }
          }}
          disabled={isLoading}
          className={`p-3 rounded-xl border transition-all cursor-pointer ${
            isListening
              ? 'bg-emerald-500 text-white border-emerald-400 animate-pulse shadow-lg shadow-emerald-500/30'
              : isDark
              ? 'bg-white/5 hover:bg-white/10 text-cyan-300 border-white/10'
              : 'bg-white hover:bg-slate-100 text-cyan-700 border-slate-200'
          }`}
          title="Single voice command (or use Live Voice in header for hands-free)"
        >
          <Mic className="w-4 h-4" />
        </button>

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          placeholder="Talk to JARVIS or type a command..."
          className={`flex-1 border rounded-xl px-4 py-2.5 text-sm outline-none transition-colors ${
            isDark
              ? 'bg-white/5 border-white/10 text-white placeholder-slate-400 focus:border-cyan-400/60'
              : 'bg-white/90 border-slate-300 text-slate-900 placeholder-slate-400 focus:border-cyan-500'
          }`}
        />

        <button
          onClick={() => handleSend()}
          disabled={isLoading || !input.trim()}
          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 disabled:opacity-40 text-white text-sm font-medium flex items-center gap-1.5 shadow-lg shadow-cyan-500/20 transition-all cursor-pointer"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </div>
    </div>
  );
};
