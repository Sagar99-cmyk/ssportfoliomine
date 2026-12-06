import React, { useEffect, useRef } from 'react';
import type { Theme } from '../../context/ThemeContext';

/**
 * Simple image-based backgrounds for dark and light modes with subtle motion.
 *
 * Replaces the previous Three.js 5-layer parallax engine with lightweight CSS
 * background images plus a slow CSS drift so the page still feels alive without
 * the heavy WebGL runtime.
 *
 * Dark mode  → carbon texture with slow diagonal drift
 * Light mode → clean light Figma-style SVG with slow opposite drift
 */
const DARK_BG = '/admin-carbon-bg.jpg';
const LIGHT_BG = '/light-figma-bg.svg';

interface CinematicParallaxProps {
  theme: Theme;
  /** Suspend the render loop (welcome video, auth screens). Kept for API compat. */
  paused?: boolean;
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    backgroundSize: 'cover',
    backgroundPosition: 'center center',
    backgroundRepeat: 'no-repeat',
    backgroundAttachment: 'fixed',
  },
  dark: {
    animation: 'darkBgDrift 40s linear infinite',
  },
  light: {
    animation: 'lightBgDrift 45s linear infinite reverse',
  },
};

const keyframes = `
  @keyframes darkBgDrift {
    0%   { background-position: 0% 0%; }
    50%  { background-position: 15% 10%; }
    100% { background-position: 0% 0%; }
  }
  @keyframes lightBgDrift {
    0%   { background-position: 100% 100%; }
    50%  { background-position: 85% 90%; }
    100% { background-position: 100% 100%; }
  }
`;

/* Inject keyframes once on module load. */
if (typeof document !== 'undefined' && !document.getElementById('cinematic-parallax-keyframes')) {
  const styleEl = document.createElement('style');
  styleEl.id = 'cinematic-parallax-keyframes';
  styleEl.textContent = keyframes;
  document.head.appendChild(styleEl);
}

export const CinematicParallax: React.FC<CinematicParallaxProps> = ({
  theme,
  paused = false,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    host.dataset.theme = theme;
  }, [theme]);

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      data-theme={theme}
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden transition-[background] duration-700"
      style={{
        ...styles.container,
        ...(theme === 'light' ? styles.light : styles.dark),
        background:
          theme === 'light'
            ? `linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%), url(${LIGHT_BG})`
            : `linear-gradient(135deg, #0b0c10 0%, #1a1a2e 100%), url(${DARK_BG})`,
      }}
    />
  );
};

export default CinematicParallax;
