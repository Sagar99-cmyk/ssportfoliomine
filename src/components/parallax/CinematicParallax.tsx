import React, { useEffect, useRef } from 'react';
import type { Theme } from '../../context/ThemeContext';

/**
 * Premium image-based backgrounds for dark and light modes.
 *
 * Replaces the previous Three.js 5-layer parallax engine with lightweight CSS
 * background images plus subtle drift motion and depth overlays for a high-end
 * portfolio feel without the WebGL runtime cost.
 *
 * Dark mode  → luxury carbon texture with crimson vignette overlay
 * Light mode → clean Figma-style SVG with soft pearl gradient overlay
 */
const DARK_BG = '/admin-luxury-bg.jpg';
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
    50%  { background-position: 12% 8%; }
    100% { background-position: 0% 0%; }
  }
  @keyframes lightBgDrift {
    0%   { background-position: 100% 100%; }
    50%  { background-position: 88% 92%; }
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
            ? `linear-gradient(135deg, rgba(248,250,252,0.92) 0%, rgba(241,245,249,0.92) 100%), url(${LIGHT_BG})`
            : `linear-gradient(135deg, rgba(11,12,16,0.90) 0%, rgba(26,26,46,0.92) 60%, rgba(11,12,16,0.96) 100%), radial-gradient(ellipse 60% 40% at 50% 30%, rgba(163,18,40,0.18) 0%, transparent 55%), url(${DARK_BG})`,
      }}
    />
  );
};

export default CinematicParallax;
