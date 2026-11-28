import React, { useState, useEffect, useCallback, Suspense } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { SoundButton } from './BackgroundMusic';

const WelcomePortalScene = React.lazy(() => import('./WelcomePortalScene'));

interface PortalWelcomeScreenProps {
  onEnter: () => void;
  onBack?: () => void;
}

/**
 * 3D Red Portal Gateway Screen shown when clicking "Explore 3D Portfolio".
 * Features Sagar's Blender Executive Avatar walking into the crimson portal before opening the 3D Office.
 */
export const PortalWelcomeScreen: React.FC<PortalWelcomeScreenProps> = ({ onEnter, onBack }) => {
  const [isEntering, setIsEntering] = useState(false);
  const [isHoveringEnter, setIsHoveringEnter] = useState(false);
  const [loadProgress, setLoadProgress] = useState(0);
  const [sceneReady, setSceneReady] = useState(false);
  const [useFallback, setUseFallback] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  // Detect reduced-motion preference & hardware constraints + preload 3D Office chunk in background
  useEffect(() => {
    if (typeof window === 'undefined') return;
    import('./3d/OfficeWorldView').catch(() => {});

    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (mq?.matches) {
      setReducedMotion(true);
    }
    const lowMemory =
      typeof navigator !== 'undefined' &&
      'deviceMemory' in navigator &&
      (navigator as unknown as { deviceMemory?: number }).deviceMemory !== undefined &&
      ((navigator as unknown as { deviceMemory?: number }).deviceMemory || 8) < 2;

    if (lowMemory) {
      setUseFallback(true);
      setSceneReady(true);
    }

    const timer = window.setTimeout(() => {
      setSceneReady(true);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, []);

  const handleEnter = useCallback(() => {
    if (isEntering) return;
    setIsEntering(true);

    if (useFallback || reducedMotion) {
      window.setTimeout(() => {
        onEnter();
      }, 650);
    }
  }, [isEntering, useFallback, reducedMotion, onEnter]);

  const handleTransitionComplete = useCallback(() => {
    onEnter();
  }, [onEnter]);

  return (
    <div
      className="fixed inset-0 z-[100] flex flex-col justify-between overflow-hidden select-none"
      style={{ background: '#050507', color: '#f5f0eb' }}
    >
      {/* 3D Red Portal Corridor & Avatar (Lazy-Loaded) OR Static Crimson Fallback */}
      {!useFallback ? (
        <Suspense fallback={null}>
          <WelcomePortalScene
            isEntering={isEntering}
            isHoveringEnter={isHoveringEnter}
            reducedMotion={reducedMotion}
            onLoadProgress={setLoadProgress}
            onLoadReady={() => setSceneReady(true)}
            onTransitionComplete={handleTransitionComplete}
            onWebGLError={() => {
              setUseFallback(true);
              setSceneReady(true);
            }}
          />
        </Suspense>
      ) : (
        <div className="absolute inset-0 pointer-events-none">
          <img
            src="/red-welcome-bg.jpg"
            alt=""
            className="w-full h-full object-cover opacity-50"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 45%, rgba(225,29,72,0.28) 0%, rgba(5,5,7,0.92) 70%)',
            }}
          />
        </div>
      )}

      {/* Subtle Vignette Framing */}
      <div
        className="absolute inset-0 pointer-events-none z-10"
        style={{
          background:
            'radial-gradient(circle at 50% 48%, transparent 38%, rgba(4,4,6,0.68) 100%)',
        }}
      />

      {/* Gentle Crimson Veil Transition as Avatar Enters the Portal */}
      <AnimatePresence>
        {isEntering && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{
              delay: useFallback || reducedMotion ? 0.15 : 1.15,
              duration: 0.45,
              ease: [0.16, 1, 0.3, 1],
            }}
            className="fixed inset-0 z-[120] pointer-events-none"
            style={{
              background:
                'radial-gradient(circle at 50% 48%, rgba(159,18,57,0.85) 0%, rgba(12,6,10,0.96) 68%, rgba(9,9,11,1) 100%)',
            }}
          />
        )}
      </AnimatePresence>

      {/* Top Bar: Return to Dashboard + Sound Toggle */}
      <header className="relative z-30 w-full px-6 sm:px-10 pt-6 flex items-center justify-between pointer-events-none">
        <div className="pointer-events-auto">
          {onBack && (
            <button
              onClick={onBack}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-stone-900/80 hover:bg-stone-900 text-stone-200 border border-white/15 backdrop-blur-md text-xs font-mono font-semibold shadow-lg transition-all cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-rose-400" />
              <span>Dashboard</span>
            </button>
          )}
        </div>
        <div className="pointer-events-auto">
          <SoundButton />
        </div>
      </header>

      {/* Subtle Loading Indicator While Scene Initializes */}
      <AnimatePresence>
        {!sceneReady && !useFallback && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="relative z-30 flex flex-col items-center justify-center pointer-events-none my-auto"
          >
            <div className="w-40 h-[2px] bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-rose-500 transition-all duration-200"
                style={{ width: `${Math.max(12, loadProgress)}%` }}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Single Clear Interactive ENTER Button */}
      <footer className="relative z-30 w-full pb-10 sm:pb-14 flex items-center justify-center pointer-events-none">
        <button
          onClick={handleEnter}
          onMouseEnter={() => setIsHoveringEnter(true)}
          onMouseLeave={() => setIsHoveringEnter(false)}
          disabled={isEntering}
          aria-label="Enter 3D Portfolio Office"
          className="pointer-events-auto group relative px-10 py-3.5 rounded-full font-mono text-xs sm:text-sm font-bold tracking-[0.35em] uppercase text-white border border-rose-500/60 bg-black/55 hover:bg-rose-600/25 hover:border-rose-400 backdrop-blur-md shadow-[0_0_32px_rgba(225,29,72,0.35)] hover:shadow-[0_0_48px_rgba(244,63,94,0.65)] transition-all duration-300 flex items-center gap-3 cursor-pointer active:scale-95 disabled:opacity-60"
        >
          <span className="pl-1">ENTER 3D WORLD</span>
          <ArrowRight className="w-4 h-4 text-rose-400 group-hover:translate-x-1 transition-transform duration-300" />
        </button>
      </footer>
    </div>
  );
};

export default PortalWelcomeScreen;
