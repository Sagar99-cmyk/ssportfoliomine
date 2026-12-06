import React, { useEffect, useRef } from 'react';
import type { Theme } from '../../context/ThemeContext';

/**
 * Simple image-based backgrounds for dark and light modes.
 *
 * Replaces the previous Three.js 5-layer parallax engine with lightweight CSS
 * background images so the portfolio loads instantly on every device.
 *
 * Dark mode  → carbon texture (dark, moody, portfolio-appropriate)
 * Light mode → clean light Figma-style SVG (bright, minimal)
 */
const DARK_BG = '/admin-carbon-bg.jpg';
const LIGHT_BG = '/light-figma-bg.svg';

interface CinematicParallaxProps {
  theme: Theme;
  /** Suspend the render loop (welcome video, auth screens). Kept for API compat. */
  paused?: boolean;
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
        background:
          theme === 'light'
            ? `linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%), url(${LIGHT_BG})`
            : `linear-gradient(135deg, #0b0c10 0%, #1a1a2e 100%), url(${DARK_BG})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center center',
        backgroundRepeat: 'no-repeat',
        backgroundAttachment: 'fixed',
      }}
    />
  );
};

export default CinematicParallax;
