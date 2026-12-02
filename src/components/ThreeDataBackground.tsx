import React, { useEffect, useRef } from 'react';

/**
 * Full-viewport fitted studio backgrounds:
 * - Dark Mode: Clean text-free metallic steel & amber-gold blocks backdrop
 *   (`/dark-amber-blocks-bg.jpg`) with ultra-smooth slow-motion cursor & scroll parallax.
 * - Light Mode: Dreamy Figma/Canva pastel mesh & editorial paper grain (`/light-figma-bg.svg`).
 */
export const ThreeDataBackground: React.FC<{ isDark?: boolean }> = ({ isDark = true }) => {
  const layerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isDark) return;
    const el = layerRef.current;
    if (!el) return;

    let targetX = 0;
    let targetY = 0;
    let smoothX = 0;
    let smoothY = 0;
    let targetScroll = 0;
    let smoothScroll = 0;
    let rafId = 0;
    const start = performance.now();

    const updateScroll = () => {
      const maxScroll = Math.max(
        document.documentElement.scrollHeight - window.innerHeight,
        1
      );
      targetScroll = Math.min(Math.max(window.scrollY / maxScroll, 0), 1);
    };
    updateScroll();

    const onPointerMove = (e: PointerEvent) => {
      targetX = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      targetY = (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('scroll', updateScroll, { passive: true });

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const t = (now - start) * 0.001;

      smoothX += (targetX - smoothX) * 0.035;
      smoothY += (targetY - smoothY) * 0.035;
      smoothScroll += (targetScroll - smoothScroll) * 0.04;

      const floatY = Math.sin(t * 0.35) * 3;
      const scrollShiftY = (smoothScroll - 0.5) * -8;
      const tx = smoothX * -5;
      const ty = smoothY * -4 + floatY + scrollShiftY;
      const rx = smoothY * -0.5;
      const ry = smoothX * 0.6;

      el.style.transform = `perspective(1200px) scale(1.015) translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('scroll', updateScroll);
    };
  }, [isDark]);

  if (!isDark) {
    return (
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-0 overflow-hidden bg-[#fcfaf7] transition-opacity duration-500"
      >
        <div
          className="absolute inset-0 w-full h-full"
          style={{
            backgroundImage: "url('/light-figma-bg.svg')",
            backgroundSize: 'cover',
            backgroundPosition: 'center center',
            backgroundRepeat: 'no-repeat',
          }}
        />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden bg-[#060709]"
    >
      {/* Clean text-free metallic & amber-gold blocks backdrop with soft blur & slow-motion parallax */}
      <div
        ref={layerRef}
        className="absolute inset-0 w-full h-full will-change-transform"
        style={{
          backgroundImage: "url('/dark-amber-blocks-bg.jpg')",
          backgroundSize: 'cover',
          backgroundPosition: 'center center',
          backgroundRepeat: 'no-repeat',
          filter: 'blur(3.5px) brightness(0.74) saturate(0.92)',
          transform: 'perspective(1200px) scale(1.015)',
        }}
      />

      {/* Balanced dark-obsidian dimming veil so foreground text stays razor-sharp */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 88% 78% at 50% 45%, rgba(6,7,10,0.34) 0%, rgba(6,7,10,0.48) 68%, rgba(4,4,6,0.68) 100%)',
        }}
      />
    </div>
  );
};

export default ThreeDataBackground;
