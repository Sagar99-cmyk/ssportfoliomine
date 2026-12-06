import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { CinematicParallax } from './components/parallax/CinematicParallax';
import { useSmoothScroll } from './hooks/useSmoothScroll';
import { Navbar } from './components/Navbar';
import { Hero } from './components/Hero';
import { SkillsSection } from './components/SkillsSection';
import { ProjectsGallery } from './components/ProjectsGallery';
import { AboutSection } from './components/AboutSection';
import { EducationAchievements } from './components/EducationAchievements';
import { ResumeSection } from './components/ResumeSection';
import { ContactSection } from './components/ContactSection';
import { Footer } from './components/Footer';
import { AdminDashboard } from './components/admin/AdminDashboard';
import JarvisAssistant from './components/JarvisAssistant';
import { LoginPage } from './components/LoginPage';
import { WelcomeScreen } from './components/WelcomeScreen';
import { ExecutiveLightPortfolio } from './components/ExecutiveLightPortfolio';
import { Home, Cpu, FolderGit2, FileText, Send } from 'lucide-react';
import { api, broadcastPortfolioSync, subscribePortfolioSync } from './services/api';
import { Profile, Skill, Project, Education, Achievement } from './types';
import {
  DEFAULT_PROFILE,
  DEFAULT_SKILLS,
  DEFAULT_PROJECTS,
  DEFAULT_EDUCATION,
  DEFAULT_ACHIEVEMENTS,
} from './data/defaultData';

// Global Error Boundary to prevent any unhandled component crash from blanking the screen
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean; error: any }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }
  componentDidCatch(error: any, errorInfo: any) {
    console.error('Unhandled UI exception in component tree:', error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#09090b] text-[#f5f0eb] p-6 text-center">
          <div className="max-w-md p-6 rounded-2xl bg-stone-900 border border-rose-500/30 space-y-4">
            <h2 className="text-xl font-bold text-rose-400">Display Refresh Needed</h2>
            <p className="text-xs text-stone-300">
              {this.state.error?.message || 'A visual component encountered an initialization glitch.'}
            </p>
            <button
              onClick={() => {
                this.setState({ hasError: false, error: null });
                window.location.reload();
              }}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-mono text-xs cursor-pointer font-bold"
            >
              Reload Portfolio
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const isAdminPortalEnvironment = (): boolean => {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname;
  const hash = window.location.hash;
  const host = window.location.hostname;
  const port = window.location.port;

  // 1. Port 3001 (local dedicated admin dev) or URL query parameter (?admin=true)
  if (port === '3001' || window.location.search.includes('admin=true')) return true;

  // 2. Explicit paths or hashes
  if (path === '/admin' || path === '/login' || hash === '#admin') return true;

  // 3. Hosted on Netlify (e.g. *.netlify.app or admin subdomain)
  if (host.includes('netlify.app') || host.includes('admin.')) return true;

  // 4. Vite environment flag
  if (typeof import.meta !== 'undefined' && Boolean((import.meta as any).env?.VITE_IS_ADMIN)) return true;

  return false;
};

const getUserPortfolioUrl = (): string => {
  if (typeof window === 'undefined') return '/';
  if (window.location.port === '3001') return 'http://localhost:5175/';
  if (window.location.hostname.includes('netlify.app') || window.location.hostname.startsWith('admin.')) {
    return 'https://ssportfoliomines.vercel.app/';
  }
  return '/';
};

// ==============================================================================
// Dedicated Admin Portal (Runs on http://localhost:3001 or /admin)
// Landing Page: Directly the Login Form -> Admin Dashboard upon authentication
// ==============================================================================
const AdminPortalApp: React.FC = () => {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [checkingAuth, setCheckingAuth] = useState<boolean>(true);

  useEffect(() => {
    const token = api.getAuthToken();
    if (token) {
      api.verifyAdminAuth()
        .then(res => {
          if (res.valid) {
            setIsAuthenticated(true);
          } else {
            api.adminLogout();
            setIsAuthenticated(false);
          }
        })
        .catch(() => {
          api.adminLogout();
          setIsAuthenticated(false);
        })
        .finally(() => {
          setCheckingAuth(false);
        });
    } else {
      setCheckingAuth(false);
    }
  }, []);

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#060810] flex items-center justify-center text-white font-mono text-xs">
        <div className="flex items-center gap-3 p-4 rounded-2xl bg-stone-900/80 border border-white/[0.08] shadow-2xl">
          <div className="w-4 h-4 border-2 border-rose-500 border-t-transparent rounded-full animate-spin" />
          <span>Verifying Admin Authorization...</span>
        </div>
      </div>
    );
  }

  // Not authenticated: Landing page is directly the Login Form!
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen relative bg-[#060810] flex items-center justify-center select-none overflow-hidden p-4">
        {/* Ambient background matching admin styling */}
        <div
          className="absolute inset-0 z-0 bg-cover bg-center pointer-events-none opacity-20"
          style={{ backgroundImage: "url('/red-welcome-bg.jpg')" }}
        />
        <div
          className="absolute inset-0 z-0 pointer-events-none"
          style={{ background: 'radial-gradient(circle at 50% 40%, rgba(225,29,72,0.18) 0%, rgba(6,8,16,0.95) 85%)' }}
        />
        <LoginPage
          isOpen={true}
          isStandalone={true}
          onClose={() => {}}
          onLoginSuccess={() => {
            setIsAuthenticated(true);
          }}
        />
      </div>
    );
  }

  // Authenticated: Show the full AdminDashboard!
  return (
    <AdminDashboard
      onClose={() => {
        api.adminLogout();
        setIsAuthenticated(false);
      }}
      onDataChanged={() => {
        broadcastPortfolioSync('all');
      }}
    />
  );
};

const PortfolioContent: React.FC = () => {
  const { theme } = useTheme();

  // Lenis smooth scrolling drives every parallax layer through ScrollTrigger.
  useSmoothScroll();

  // State
  const [hasEntered, setHasEntered] = useState<boolean>(false);
  const [aiOpen, setAiOpen] = useState<boolean>(false);
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
  const [skills, setSkills] = useState<Skill[]>(DEFAULT_SKILLS);
  const [projects, setProjects] = useState<Project[]>(DEFAULT_PROJECTS);
  const [education, setEducation] = useState<Education[]>(DEFAULT_EDUCATION);
  const [achievements, setAchievements] = useState<Achievement[]>(DEFAULT_ACHIEVEMENTS);

  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchPortfolioData();

    let lastSyncAt = Date.now();
    const triggerSilentSync = () => {
      const now = Date.now();
      if (now - lastSyncAt < 2000) return;
      lastSyncAt = now;
      fetchPortfolioData(true);
    };

    const unsubscribeSync = subscribePortfolioSync(() => {
      lastSyncAt = Date.now();
      fetchPortfolioData(true);
    });

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        triggerSilentSync();
      }
    };
    window.addEventListener('focus', triggerSilentSync);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    // Global shortcut Ctrl+Shift+A or Cmd+Shift+A to open dedicated admin panel
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'A' || e.key === 'a')) {
        e.preventDefault();
        const adminUrl = `${window.location.origin}/admin`;
        window.open(adminUrl, '_blank');
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      unsubscribeSync();
      window.removeEventListener('focus', triggerSilentSync);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const fetchPortfolioData = async (silent = false) => {
    if (!silent && !profile) {
      setLoading(true);
    }
    setError(null);
    try {
      const results = await Promise.allSettled([
        api.getProfile(),
        api.getSkills(),
        api.getProjects(),
        api.getEducation(),
        api.getAchievements(),
      ]);

      if (results[0].status === 'fulfilled' && results[0].value) {
        setProfile(results[0].value);
      }
      if (results[1].status === 'fulfilled' && Array.isArray(results[1].value) && results[1].value.length > 0) {
        const seen = new Set<string>();
        const unique = results[1].value.filter(s => {
          const key = (s.name || '').trim().toLowerCase();
          if (!key || seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        setSkills(unique.length > 0 ? unique : DEFAULT_SKILLS);
      } else {
        setSkills(DEFAULT_SKILLS);
      }
      if (results[2].status === 'fulfilled' && Array.isArray(results[2].value) && results[2].value.length > 0) {
        setProjects(results[2].value);
      } else {
        setProjects(DEFAULT_PROJECTS);
      }
      if (results[3].status === 'fulfilled' && Array.isArray(results[3].value) && results[3].value.length > 0) {
        setEducation(results[3].value);
      } else {
        setEducation(DEFAULT_EDUCATION);
      }
      if (results[4].status === 'fulfilled' && Array.isArray(results[4].value) && results[4].value.length > 0) {
        setAchievements(results[4].value);
      } else {
        setAchievements(DEFAULT_ACHIEVEMENTS);
      }
    } catch (err: any) {
      console.warn('Portfolio sync note:', err?.message || err);
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  };

  const handleDownloadResume = async () => {
    try {
      api.trackResumeDownload().catch(() => {});
      const link = document.createElement('a');
      link.href = '/api/resume/download-file';
      link.download = 'Sagar_Singh_Resume.pdf';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      window.open('/api/resume/download-file', '_blank');
    }
  };

  if (loading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ background: '#09090b', color: '#94a3b8' }}
      >
        <div className="space-y-4 text-center">
          <div
            className="w-10 h-10 rounded-full border-2 animate-spin mx-auto"
            style={{ borderColor: '#e11d48', borderTopColor: 'transparent' }}
          />
          <p className="font-mono text-xs">Loading Portfolio...</p>
        </div>
      </div>
    );
  }

  // Keep portfolio mounted underneath while WelcomeScreen is visible so entering has zero 0.1s mount/fade glitch
  const welcomeOverlay = !hasEntered ? (
    <WelcomeScreen onEnter={() => setHasEntered(true)} />
  ) : null;

  // One shared WebGL scene for both themes: switching theme only re-lights and
  // re-colours it, so scroll position, camera and layer speeds never reset.
  const parallax = <CinematicParallax theme={theme} paused={!hasEntered} />;

  // Embedded user-side JARVIS: grounded portfolio answers, general knowledge
  // with Wikipedia sources, multi-voice speech and a live bridge to the admin.
  const isLight = theme === 'light';

  const assistant = (
    <>
      <button
        type="button"
        onClick={() => setAiOpen(true)}
        aria-label="Open JARVIS assistant"
        title="Ask JARVIS"
        className={`fixed bottom-5 right-5 z-40 w-16 h-16 rounded-full flex items-center justify-center hover:scale-110 active:scale-95 transition-all duration-300 group relative overflow-hidden ${
          isLight
            ? 'bg-stone-900/90 backdrop-blur-md border border-stone-700 shadow-2xl shadow-black/60'
            : 'bg-white/15 backdrop-blur-md border border-white/25 shadow-2xl shadow-black/40'
        }`}
      >
        {/* ambient glow ring */}
        <span
          className={`absolute inset-0 rounded-full border transition-colors duration-300 ${
            isLight ? 'border-stone-600/40 group-hover:border-rose-400/60' : 'border-white/10 group-hover:border-rose-400/60'
          }`}
        />
        {/* shimmer sweep on hover */}
        <span
          className="absolute inset-0 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-300"
          style={{
            background: `linear-gradient(90deg, transparent, ${isLight ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.35)'}, transparent)`,
          }}
        />
        {/* robot chatbot icon */}
        <svg
          className={`w-8 h-8 group-hover:animate-ping transition-all duration-300 ${
            isLight ? 'drop-shadow-[0_0_12px_rgba(255,255,255,0.4)]' : 'drop-shadow-[0_0_12px_rgba(255,255,255,0.6)]'
          }`}
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* robot head */}
          <rect
            x="6" y="3" width="12" height="8" rx="2"
            fill={isLight ? '#E2E8F0' : '#E2E8F0'}
            stroke={isLight ? '#94A3B8' : '#CBD5E1'} strokeWidth="1"
          />
          {/* face screen */}
          <rect x="7.5" y="5" width="9" height="5" rx="1" fill={isLight ? '#334155' : '#0F172A'}/>
          {/* eyes */}
          <circle cx="10" cy="7.5" r="0.8" fill="#38BDF8"/>
          <circle cx="14" cy="7.5" r="0.8" fill="#38BDF8"/>
          {/* antennae */}
          <line x1="9" y1="3" x2="9" y2="1" stroke={isLight ? '#64748B' : '#94A3B8'} strokeWidth="0.8"/>
          <line x1="15" y1="3" x2="15" y2="1" stroke={isLight ? '#64748B' : '#94A3B8'} strokeWidth="0.8"/>
          {/* body */}
          <rect x="7" y="12" width="10" height="7" rx="1.5" fill={isLight ? '#F8FAFC' : '#F1F5F9'} stroke={isLight ? '#94A3B8' : '#CBD5E1'} strokeWidth="1"/>
          {/* chest circle */}
          <circle cx="12" cy="14.5" r="1.2" fill={isLight ? '#E2E8F0' : '#E2E8F0'} stroke={isLight ? '#94A3B8' : '#CBD5E1'} strokeWidth="0.8"/>
          {/* wheels */}
          <circle cx="9" cy="20" r="2.5" fill={isLight ? '#FFFFFF' : '#F8FAFC'} stroke={isLight ? '#94A3B8' : '#CBD5E1'} strokeWidth="1"/>
          <circle cx="15" cy="20" r="2.5" fill={isLight ? '#FFFFFF' : '#F8FAFC'} stroke={isLight ? '#94A3B8' : '#CBD5E1'} strokeWidth="1"/>
          <circle cx="9" cy="20" r="1" fill="#38BDF8"/>
          <circle cx="15" cy="20" r="1" fill="#38BDF8"/>
          {/* arms */}
          <path d="M7 15 L5 16 L5 18" stroke={isLight ? '#64748B' : '#94A3B8'} strokeWidth="1.2" fill="none" strokeLinecap="round"/>
          <path d="M17 15 L19 16 L19 18" stroke={isLight ? '#64748B' : '#94A3B8'} strokeWidth="1.2" fill="none" strokeLinecap="round"/>
          {/* speech bubble */}
          <path d="M4 7 L7 7 L7 4 C7 3 9 3 10 4 L10 7 L12 7 L12 10" fill="#38BDF8" opacity="0.9"/>
          <rect x="5.5" y="5" width="2" height="0.5" fill={isLight ? '#FFFFFF' : 'white'} rx="0.25"/>
          <rect x="5.5" y="6" width="2" height="0.5" fill={isLight ? '#FFFFFF' : 'white'} rx="0.25"/>
          <rect x="5.5" y="7" width="2" height="0.5" fill={isLight ? '#FFFFFF' : 'white'} rx="0.25"/>
        </svg>
      </button>
      <JarvisAssistant isOpen={aiOpen} onClose={() => setAiOpen(false)} />
    </>
  );

  // When Light Mode is active, render the dedicated Stitch Light Portfolio matching screen c46cca94309749f090e872abba44ee83
  if (theme === 'light') {
    return (
      <>
        {parallax}
        {welcomeOverlay}
        <div
          key="executive-light-root"
          className="relative z-10 w-full overflow-x-hidden"
        >
          <ExecutiveLightPortfolio
            profile={profile || DEFAULT_PROFILE}
            skills={skills.length > 0 ? skills : DEFAULT_SKILLS}
            projects={projects.length > 0 ? projects : DEFAULT_PROJECTS}
            education={education.length > 0 ? education : DEFAULT_EDUCATION}
            achievements={achievements.length > 0 ? achievements : DEFAULT_ACHIEVEMENTS}
            onDownloadResume={handleDownloadResume}
          />
        </div>
        {assistant}
      </>
    );
  }

  return (
    <>
      {parallax}
      {welcomeOverlay}
      <div
        key="executive-dark-root"
        className="min-h-screen relative overflow-x-hidden pb-16 md:pb-0"
        style={{
          background: 'transparent',
          color: '#f4f1e8',
        }}
      >
      {/* Main Content */}
      <div className="relative z-10 flex flex-col min-h-screen">

        {/* Navbar */}
        <Navbar />

        {/* Page Sections */}
        <main className="flex-1 space-y-2">
          {profile && (
            <Hero
              profile={profile}
              skills={skills}
              projects={projects}
              education={education}
              onDownloadResume={handleDownloadResume}
            />
          )}
          <SkillsSection skills={skills.length > 0 ? skills : DEFAULT_SKILLS} />
          <ProjectsGallery projects={projects.length > 0 ? projects : DEFAULT_PROJECTS} />
          {profile && <AboutSection profile={profile} />}
          <EducationAchievements
            education={education.length > 0 ? education : DEFAULT_EDUCATION}
            achievements={achievements.length > 0 ? achievements : DEFAULT_ACHIEVEMENTS}
          />
          {profile && (
            <ResumeSection
              profile={profile}
              education={education}
              achievements={achievements}
              onDownloadResume={handleDownloadResume}
            />
          )}
          {profile && <ContactSection profile={profile} />}
        </main>

        {/* Footer with Newsletter and Live Links */}
        <Footer profile={profile} />
      </div>

      {/* Fast Mobile Quick Navigation Dock (matches Light Mode ease of tapping) */}
      <nav
        aria-label="Mobile quick navigation"
        className="fixed bottom-0 inset-x-0 z-40 px-4 py-2 flex items-center justify-around md:hidden backdrop-blur-2xl border-t bg-black/35 border-white/15 text-stone-300"
        style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}
      >
        {[
          { href: '#', icon: <Home className="w-4 h-4" />, label: 'Top' },
          { href: '#skills', icon: <Cpu className="w-4 h-4" />, label: 'Skills' },
          { href: '#projects', icon: <FolderGit2 className="w-4 h-4" />, label: 'Projects', highlight: true },
          { href: '#resume', icon: <FileText className="w-4 h-4" />, label: 'Resume' },
          { href: '#contact', icon: <Send className="w-4 h-4" />, label: 'Contact' },
        ].map((item) => (
          <a
            key={item.label}
            href={item.href}
            className={`flex flex-col items-center gap-0.5 text-[10px] font-mono font-semibold py-1 px-2 touch-manipulation transition-colors ${
              item.highlight ? 'text-rose-400' : 'hover:text-white'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
          </a>
        ))}
      </nav>
    </div>
    {assistant}
    </>
  );
};

export default function App() {
  const isAdmin = isAdminPortalEnvironment();

  return (
    <ErrorBoundary>
      <ThemeProvider>
        {isAdmin ? <AdminPortalApp /> : <PortfolioContent />}
      </ThemeProvider>
    </ErrorBoundary>
  );
}