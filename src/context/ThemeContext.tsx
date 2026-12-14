import React, { createContext, useContext, useEffect, useState } from 'react';

export type Theme = 'dark' | 'light';

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<Theme>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('sagar_portfolio_theme');
      if (saved === 'light' || saved === 'dark') return saved;
    }
    return 'dark'; // Default to dark mode as user loves the dark UI
  });

  const [transitionTo, setTransitionTo] = useState<Theme | null>(null);

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
    }
    localStorage.setItem('sagar_portfolio_theme', theme);
  }, [theme]);

  const triggerTransition = (nextTheme: Theme) => {
    setTransitionTo(nextTheme);
    window.setTimeout(() => setTransitionTo(null), 950);
  };

  const toggleTheme = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    triggerTransition(next);
    setThemeState(next);
  };

  const setTheme = (t: Theme) => {
    if (t !== theme) triggerTransition(t);
    setThemeState(t);
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, setTheme }}>
      {children}
      {transitionTo && (
        <div
          aria-hidden="true"
          className={`fixed inset-0 z-[9998] pointer-events-none flex items-center justify-center transition-opacity duration-500 ${
            transitionTo === 'light'
              ? 'bg-gradient-to-b from-amber-200/35 via-orange-100/20 to-transparent backdrop-blur-[2px]'
              : 'bg-gradient-to-b from-slate-950/55 via-indigo-950/35 to-transparent backdrop-blur-[2px]'
          }`}
        >
          {transitionTo === 'light' ? (
            <div className="relative flex flex-col items-center gap-3 animate-bounce">
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-gradient-to-tr from-amber-400 via-yellow-300 to-orange-200 shadow-[0_0_60px_rgba(251,191,36,0.85)] flex items-center justify-center">
                <svg className="w-11 h-11 text-amber-900" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="4" fill="currentColor" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" strokeLinecap="round" />
                </svg>
              </div>
              <span className="px-3 py-1 rounded-full text-[11px] font-mono font-semibold uppercase tracking-widest bg-white/85 text-amber-900 shadow-sm">
                Day Mode
              </span>
            </div>
          ) : (
            <div className="relative flex flex-col items-center gap-3 animate-pulse">
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-gradient-to-tr from-indigo-950 via-slate-900 to-cyan-950 border border-cyan-400/35 shadow-[0_0_60px_rgba(56,189,248,0.45)] flex items-center justify-center">
                <svg className="w-10 h-10 text-cyan-200" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" />
                </svg>
              </div>
              <span className="px-3 py-1 rounded-full text-[11px] font-mono font-semibold uppercase tracking-widest bg-slate-900/90 text-cyan-200 border border-cyan-400/30 shadow-sm">
                Night Mode
              </span>
            </div>
          )}
        </div>
      )}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
