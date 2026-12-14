import React, { useEffect, useRef } from 'react';
import { VoiceOrbVisualizer, VoiceOrbState } from './admin/VoiceOrbVisualizer';

interface JarvisVoiceStageProps {
  /** Live orb state — listens to the same store as the header orb. */
  state: VoiceOrbState;
  /** Real analyser energy from the assistant (0 → 1). */
  getEnergy: () => number;
  isDark: boolean;
  /** Shown under the orb, e.g. "Listening" / "Speaking". */
  caption: string;
  /** Collapses the stage when the assistant is idle. */
  active: boolean;
}

const BAR_COUNT = 27;

const THEME = {
  dark: {
    shell: 'border-white/10',
    shellBg: 'linear-gradient(160deg, rgba(13,16,26,0.90) 0%, rgba(9,11,18,0.85) 100%)',
    ring: 'rgba(56,189,248,0.28)',
    halo: 'rgba(56,189,248,0.22)',
    bar: 'linear-gradient(180deg, #38bdf8 0%, #6366f1 100%)',
    caption: 'text-cyan-200',
    hairline: 'rgba(255,255,255,0.08)',
  },
  light: {
    shell: 'border-[#E6DDD0]',
    shellBg: 'linear-gradient(160deg, rgba(252,249,244,0.94) 0%, rgba(246,240,231,0.88) 100%)',
    ring: 'rgba(180,35,58,0.20)',
    halo: 'rgba(180,35,58,0.16)',
    bar: 'linear-gradient(180deg, #d2566b 0%, #b4233a 100%)',
    caption: 'text-[#8e1b2d]',
    hairline: 'rgba(120,100,80,0.12)',
  },
} as const;

/**
 * Cinematic "speaking" stage for the user-side JARVIS.
 *
 * Reuses the existing VoiceOrbVisualizer (one shared Three.js implementation)
 * and adds a CSS-only depth treatment around it: two halo rings, an orbit
 * hairline and an energy-driven waveform. No second rendering engine.
 */
export const JarvisVoiceStage: React.FC<JarvisVoiceStageProps> = ({
  state,
  getEnergy,
  isDark,
  caption,
  active,
}) => {
  const tokens = isDark ? THEME.dark : THEME.light;
  const barsRef = useRef<(HTMLSpanElement | null)[]>([]);
  const glowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!active) {
      barsRef.current.forEach((bar) => {
        if (bar) bar.style.transform = 'scaleY(0.16)';
      });
      return;
    }

    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (reduceMotion) return;

    let frame = 0;
    const started = performance.now();

    const tick = (now: number) => {
      const time = (now - started) / 1000;
      const energy = Math.max(0, Math.min(1, getEnergy() || 0));
      const boost = state === 'listening' ? 0.9 : 1;

      barsRef.current.forEach((bar, index) => {
        if (!bar) return;
        // Deterministic pseudo-waveform: two detuned sines offset per bar.
        const wave =
          0.5 * Math.abs(Math.sin(time * 3.1 + index * 0.62)) +
          0.5 * Math.abs(Math.sin(time * 1.7 - index * 0.31));
        const scale = 0.14 + Math.min(1, energy * 1.15 * boost) * (0.35 + wave * 0.75);
        bar.style.transform = `scaleY(${scale.toFixed(3)})`;
      });

      if (glowRef.current) {
        glowRef.current.style.opacity = String(0.25 + energy * 0.6);
        glowRef.current.style.transform = `scale(${1 + energy * 0.22})`;
      }

      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, getEnergy, state]);

  return (
    <div
      aria-hidden={!active}
      className={`overflow-hidden transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        active ? 'max-h-[220px] opacity-100' : 'max-h-0 opacity-0'
      }`}
    >
      <div
        className={`relative mx-3 mt-3 mb-1 rounded-2xl border ${tokens.shell} overflow-hidden`}
        style={{
          background: tokens.shellBg,
          backdropFilter: 'blur(18px) saturate(130%)',
          WebkitBackdropFilter: 'blur(18px) saturate(130%)',
          boxShadow: isDark
            ? '0 18px 44px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.06)'
            : '0 18px 40px rgba(15,23,42,0.10), inset 0 1px 0 rgba(255,255,255,0.75)',
        }}
      >
        {/* Soft crimson bloom behind the orb */}
        <div
          ref={glowRef}
          className="pointer-events-none absolute left-1/2 top-[46%] -translate-x-1/2 -translate-y-1/2 w-40 h-40 rounded-full opacity-30 transition-transform duration-200"
          style={{ background: `radial-gradient(circle, ${tokens.halo} 0%, transparent 68%)` }}
        />

        {/* Orbit hairline + expanding halos */}
        <svg
          className="pointer-events-none absolute left-1/2 top-[46%] -translate-x-1/2 -translate-y-1/2"
          width="168"
          height="168"
          viewBox="0 0 168 168"
          fill="none"
        >
          <ellipse cx="84" cy="84" rx="82" ry="34" stroke={tokens.ring} strokeWidth="0.75" />
          <ellipse
            cx="84"
            cy="84"
            rx="82"
            ry="34"
            stroke={tokens.ring}
            strokeWidth="0.75"
            transform="rotate(60 84 84)"
            opacity="0.55"
          />
          <ellipse
            cx="84"
            cy="84"
            rx="82"
            ry="34"
            stroke={tokens.ring}
            strokeWidth="0.75"
            transform="rotate(120 84 84)"
            opacity="0.35"
          />
        </svg>
        {active && (
          <>
            <span
              className="jarvis-halo pointer-events-none absolute left-1/2 top-[46%] w-24 h-24 -translate-x-1/2 -translate-y-1/2 rounded-full border"
              style={{ borderColor: tokens.ring }}
            />
            <span
              className="jarvis-halo-delayed pointer-events-none absolute left-1/2 top-[46%] w-24 h-24 -translate-x-1/2 -translate-y-1/2 rounded-full border"
              style={{ borderColor: tokens.ring }}
            />
          </>
        )}

        <div className="relative flex flex-col items-center pt-3 pb-3.5">
          <div
            className="relative w-[118px] h-[118px] rounded-full overflow-hidden"
            style={{
              boxShadow: isDark
                ? '0 0 42px rgba(194,38,63,0.28), inset 0 0 22px rgba(0,0,0,0.55)'
                : '0 0 34px rgba(180,35,58,0.16), inset 0 0 18px rgba(255,255,255,0.6)',
            }}
          >
            <VoiceOrbVisualizer
              state={state}
              getEnergy={getEnergy}
              isDark={isDark}
              className="w-full h-full"
            />
          </div>

          <div className="mt-2.5 text-[9px] font-mono uppercase tracking-[0.34em] transition-colors duration-500" style={{ color: isDark ? '#ffb3bf' : '#8e1b2d' }}>
            {caption}
          </div>

          <div className="mt-2.5 flex items-center justify-center gap-[3px] h-7 w-[62%]">
            {Array.from({ length: BAR_COUNT }).map((_, index) => (
              <span
                key={index}
                ref={(node) => {
                  barsRef.current[index] = node;
                }}
                className="w-[3px] rounded-full origin-center"
                style={{
                  height: '26px',
                  transform: 'scaleY(0.16)',
                  background: tokens.bar,
                  opacity: 0.85,
                  transition: 'transform 90ms linear',
                }}
              />
            ))}
          </div>
        </div>

        <div className="pointer-events-none absolute inset-x-6 bottom-0 h-px" style={{ background: tokens.hairline }} />
      </div>
    </div>
  );
};

export default JarvisVoiceStage;
