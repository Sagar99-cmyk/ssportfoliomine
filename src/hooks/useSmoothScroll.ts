import { useEffect } from 'react';
import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import 'lenis/dist/lenis.css';

/**
 * Lenis smooth scrolling wired into the GSAP ticker.
 *
 * ScrollTrigger is updated from Lenis' own scroll event so every parallax
 * layer stays perfectly in sync with the smoothed scroll position instead of
 * the raw browser scroll. A single shared instance is exposed through
 * `getLenis` so overlays (chat, dialogs) can pause it while they are open.
 */

let activeLenis: Lenis | null = null;

export const getLenis = (): Lenis | null => activeLenis;

export function scrollToSection(target: string | number, offset = -72): void {
  if (activeLenis) {
    activeLenis.scrollTo(target, { offset, duration: 1.15 });
    return;
  }
  if (typeof target === 'number') {
    window.scrollTo({ top: target, behavior: 'smooth' });
    return;
  }
  document.querySelector(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export function useSmoothScroll(enabled = true): void {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const isMobile = window.matchMedia?.('(max-width: 768px)').matches ?? false;

    const lenis = new Lenis({
      // Slightly softer lerp on desktop reads more cinematic, mobile stays snappy.
      lerp: isMobile ? 0.1 : 0.082,
      wheelMultiplier: isMobile ? 1 : 1.02,
      touchMultiplier: 1.35,
      smoothWheel: true,
      syncTouch: false,
      anchors: { offset: -72 },
      autoRaf: false,
    });

    activeLenis = lenis;

    const onScroll = () => ScrollTrigger.update();
    lenis.on('scroll', onScroll);

    // Drive Lenis from GSAP's ticker so scroll, ScrollTrigger and the parallax
    // render loop share one frame clock (no jitter between them).
    const raf = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(raf);
    gsap.ticker.lagSmoothing(0);

    // Layout settles after fonts/media load; refresh so trigger ranges are exact.
    const refreshTimer = window.setTimeout(() => ScrollTrigger.refresh(), 350);

    return () => {
      window.clearTimeout(refreshTimer);
      gsap.ticker.remove(raf);
      lenis.off('scroll', onScroll);
      lenis.destroy();
      activeLenis = null;
    };
  }, [enabled]);
}

export default useSmoothScroll;
