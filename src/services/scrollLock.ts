import { getLenis } from '../hooks/useSmoothScroll';

/**
 * Reference-counted page scroll lock.
 *
 * Used by overlays (JARVIS chat, modals) so wheel, touch and keyboard scrolling
 * stay inside the overlay and never move the portfolio behind it. Nested
 * scrollable areas keep working natively because Lenis is stopped instead of
 * swallowing the wheel events.
 */

let lockCount = 0;
const LOCK_CLASS = 'page-scroll-locked';
const SCROLLBAR_VAR = '--page-scrollbar';

function apply(): void {
  if (typeof document === 'undefined') return;
  const html = document.documentElement;
  const scrollbar = window.innerWidth - html.clientWidth;
  html.style.setProperty(SCROLLBAR_VAR, `${Math.max(scrollbar, 0)}px`);
  html.classList.add(LOCK_CLASS);
  getLenis()?.stop();
}

function release(): void {
  if (typeof document === 'undefined') return;
  const html = document.documentElement;
  html.classList.remove(LOCK_CLASS);
  html.style.removeProperty(SCROLLBAR_VAR);
  getLenis()?.start();
}

export function lockPageScroll(): () => void {
  if (typeof document === 'undefined') return () => undefined;
  lockCount += 1;
  if (lockCount === 1) apply();

  let released = false;
  return () => {
    if (released) return;
    released = true;
    lockCount = Math.max(0, lockCount - 1);
    if (lockCount === 0) release();
  };
}

export default lockPageScroll;
