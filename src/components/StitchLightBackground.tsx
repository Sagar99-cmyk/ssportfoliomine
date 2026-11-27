import React from 'react';
import { ThreeDataBackground } from './ThreeDataBackground';

/**
 * Light Mode 3D Background — smoothly adapts the calm scroll-reactive wave architecture
 * using the alternate champagne-gold & warm-crimson daylight wave shader over #faf9f6.
 */
export const StitchLightBackground: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 w-full h-full pointer-events-none z-0 overflow-hidden select-none"
      style={{
        background: 'linear-gradient(180deg, #faf9f6 0%, #f6f3ed 55%, #f2ede4 100%)',
      }}
    >
      <ThreeDataBackground isDark={false} />
    </div>
  );
};
