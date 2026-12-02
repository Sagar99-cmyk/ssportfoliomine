import React, { useState, useCallback } from 'react';
import { ArrowRight, Compass } from 'lucide-react';
import { motion } from 'motion/react';
import { SoundButton } from './BackgroundMusic';
import { Welcome3DRedWave } from './Welcome3DRedWave';

interface WelcomeScreenProps {
  onEnter: () => void;
  onOpenAdmin?: () => void;
}

const InteractiveLetter: React.FC<{ char: string; className?: string; style?: React.CSSProperties }> = ({ char, className, style }) => {
  const [clicked, setClicked] = useState(false);

  return (
    <motion.span
      className={`inline-block pointer-events-auto cursor-pointer select-none ${className || ''}`}
      style={style}
      whileHover={{ y: -6, scale: 1.12, transition: { type: 'spring', stiffness: 450, damping: 12 } }}
      whileTap={{ y: 5, scale: 0.9, rotate: -3 }}
      animate={clicked ? { y: [-12, 5, -2, 0], rotate: [-6, 6, -2, 0], scale: [1.25, 0.95, 1.05, 1] } : {}}
      transition={{ duration: 0.45, ease: 'easeOut' }}
      onClick={(e) => {
        e.stopPropagation();
        setClicked(true);
        setTimeout(() => setClicked(false), 450);
      }}
    >
      {char === ' ' ? '\u00A0' : char}
    </motion.span>
  );
};

// Smooth Real-Time Typing Text Animator with Pre-Reserved Layout (Zero Reflow / Zero Vertical Shift)
const WelcomeTypewriter: React.FC<{
  line1?: string;
  line2?: string;
  speed?: number;
  className?: string;
  style?: React.CSSProperties;
}> = ({
  line1 = 'Welcome to our',
  line2 = 'portfolio',
  speed = 55,
  className = '',
  style,
}) => {
  const [ticks, setTicks] = useState(0);
  const pauseTicks = 3;
  const totalTicks = line1.length + pauseTicks + line2.length;

  React.useEffect(() => {
    setTicks(0);
    let count = 0;
    const timer = setInterval(() => {
      count++;
      setTicks(count);
      if (count >= totalTicks) {
        clearInterval(timer);
      }
    }, speed);

    return () => clearInterval(timer);
  }, [line1, line2, totalTicks, speed]);

  const displayedLine1 = line1.slice(0, Math.min(ticks, line1.length));
  const isLine1Active = ticks <= line1.length + pauseTicks;

  const line2Chars = ticks > line1.length + pauseTicks
    ? Math.min(ticks - (line1.length + pauseTicks), line2.length)
    : 0;
  const displayedLine2 = line2.slice(0, line2Chars);
  const isLine2Active = !isLine1Active;

  return (
    <div
      className={`relative inline-flex flex-col items-center justify-center text-center ${className}`}
      style={style}
    >
      {/* 
        PRE-EXISTING OCCUPIED LAYOUT (GHOST SIZER)
        Renders both line 1 ("Welcome to our") and line 2 ("portfolio") in standard document flow
        with invisible opacity. This reserves the complete 2-line height and spacing right from mount,
        ensuring zero layout shift so 'Data Analytics & BI Engineering' below never moves down!
      */}
      <div
        className="invisible pointer-events-none select-none flex flex-col items-center leading-[1.08] text-center"
        aria-hidden="true"
      >
        <span className="block whitespace-nowrap">{line1}</span>
        <span className="block whitespace-nowrap">{line2}</span>
      </div>

      {/* 
        ACTIVE TYPEWRITER OVERLAY
        Positioned absolutely over the ghost layout.
        Line 1 types first with cursor, then Line 2 types on its dedicated second line.
      */}
      <div className="absolute inset-0 flex flex-col items-center justify-start leading-[1.08] pointer-events-auto text-center">
        {/* Line 1: Welcome to our */}
        <div className="h-1/2 flex items-center justify-center whitespace-nowrap">
          <span>{displayedLine1}</span>
          {isLine1Active && (
            <span className="inline-block w-1 sm:w-1.5 h-[0.85em] ml-1.5 bg-amber-400 animate-pulse align-middle rounded-xs" />
          )}
        </div>

        {/* Line 2: portfolio (Word goes second on its own line) */}
        <div className="h-1/2 flex items-center justify-center whitespace-nowrap">
          <span>{displayedLine2}</span>
          {isLine2Active && (
            <span className="inline-block w-1 sm:w-1.5 h-[0.85em] ml-1.5 bg-amber-400 animate-pulse align-middle rounded-xs" />
          )}
        </div>
      </div>
    </div>
  );
};

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({ onEnter }) => {
  const [isEntering, setIsEntering] = useState(false);

  // 4.5s Slow-Motion Snow & Smooth Glide Transition (No Black Screen)
  const handleEnter = useCallback(() => {
    if (isEntering) return;
    setIsEntering(true);
    setTimeout(() => {
      onEnter();
    }, 4500);
  }, [onEnter, isEntering]);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag !== 'BUTTON' && tag !== 'A') {
          e.preventDefault();
          handleEnter();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleEnter]);

  return (
    <motion.div
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 h-[100dvh] z-[100] flex flex-col justify-between overflow-hidden select-none"
      style={{
        background: '#09090b',
        color: '#f5f0eb',
      }}
    >
      {/* 3D Hybrid Milky Way Universe (4.5s slow-motion snow glide directly into portfolio, no black screen) */}
      <Welcome3DRedWave isEntering={isEntering} />

      {/* Subtle warm atmospheric radial glow without dimming the surrounding stars */}
      <div
        className="absolute inset-0 pointer-events-none z-10"
        style={{
          background: 'radial-gradient(circle at 50% 45%, rgba(225,29,72,0.06) 0%, rgba(5,6,12,0.18) 65%, rgba(5,6,12,0.45) 100%)',
        }}
      />

      {/* TOP HEADER - Icon-only Ambient Music Control (Zero text) */}
      <motion.header
        animate={isEntering ? { opacity: 0, y: -16 } : { opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className="relative z-30 w-full px-5 sm:px-12 pt-5 sm:pt-8 flex items-center justify-end max-w-7xl mx-auto pointer-events-none"
        style={{ paddingTop: 'max(1.25rem, env(safe-area-inset-top))' }}
      >
        <div className="pointer-events-auto">
          <SoundButton tone="dark" />
        </div>
      </motion.header>

      {/* Open 3D Cosmic Viewport (Zero Center Text) */}
      <div className="flex-1 pointer-events-none" />

      {/* BOTTOM CONTROL (Stylish Climax Reveal of Enter Portfolio Button) */}
      <motion.footer
        initial={{ opacity: 0, y: 24, scale: 0.92 }}
        animate={
          isEntering
            ? { opacity: 0, y: 18, scale: 0.96 }
            : { opacity: 1, y: 0, scale: 1 }
        }
        transition={{
          duration: isEntering ? 0.2 : 0.75,
          delay: isEntering ? 0 : 1.65,
          ease: [0.16, 1, 0.3, 1],
        }}
        className="relative z-30 w-full px-5 sm:px-12 pb-8 sm:pb-12 flex items-center justify-center max-w-6xl mx-auto pointer-events-none"
        style={{ paddingBottom: 'max(2rem, env(safe-area-inset-bottom))' }}
      >
        {/* Stylish Shimmering Enter Portfolio Button */}
        <button
          onClick={handleEnter}
          className="pointer-events-auto group relative px-10 py-4 rounded-full font-semibold text-sm sm:text-base tracking-widest uppercase overflow-hidden flex items-center gap-3.5 transition-all duration-200 cursor-pointer shadow-2xl active:scale-95 text-white border border-white/25 backdrop-blur-xl"
          style={{
            background: 'linear-gradient(135deg, rgba(225,29,72,0.88) 0%, rgba(159,18,57,0.92) 55%, rgba(56,189,248,0.38) 100%)',
            boxShadow: '0 8px 36px rgba(225,29,72,0.45), 0 0 24px rgba(56,189,248,0.22)',
          }}
          onMouseEnter={e => {
            (e.currentTarget as HTMLButtonElement).style.boxShadow = '0 12px 44px rgba(225,29,72,0.65), 0 0 32px rgba(56,189,248,0.35)';
          }}
          onMouseLeave={e => {
            (e.currentTarget as HTMLButtonElement).style.boxShadow = '0 8px 36px rgba(225,29,72,0.45), 0 0 24px rgba(56,189,248,0.22)';
          }}
        >
          <span
            aria-hidden="true"
            className="absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-700 bg-gradient-to-r from-transparent via-white/25 to-transparent pointer-events-none"
          />
          <span className="relative font-bold tracking-[0.18em]">
            Enter Portfolio
          </span>
          <ArrowRight className="relative w-4 h-4 group-hover:translate-x-1.5 transition-transform duration-200" />
        </button>
      </motion.footer>
    </motion.div>
  );
};
