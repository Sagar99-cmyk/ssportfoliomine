import React from 'react';

/**
 * Clean, lightweight ambient studio backdrop for Dark Mode & Light Mode dashboards.
 * No heavy 3D meshes, shapes, or distracting waves — keeps focus razor-sharp on portfolio content.
 */
export const ThreeDataBackground: React.FC<{ isDark?: boolean }> = ({ isDark = true }) => {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden transition-colors duration-700"
      style={{
        background: isDark
          ? 'radial-gradient(ellipse 85% 60% at 50% -10%, rgba(190, 18, 60, 0.14) 0%, rgba(18, 16, 22, 0.4) 55%, #09090b 100%)'
          : 'radial-gradient(ellipse 80% 55% at 50% -10%, rgba(225, 29, 72, 0.06) 0%, rgba(245, 158, 11, 0.04) 45%, #faf9f6 100%)',
      }}
    >
      {/* Subtle Architectural Micro-Dot Surface Texture */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: isDark
            ? 'radial-gradient(rgba(255, 255, 255, 0.045) 1px, transparent 1px)'
            : 'radial-gradient(rgba(15, 23, 42, 0.045) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />
      {/* Gentle bottom vignette fade */}
      <div
        className="absolute inset-0"
        style={{
          background: isDark
            ? 'radial-gradient(circle at 82% 85%, rgba(225, 29, 72, 0.06) 0%, transparent 45%)'
            : 'radial-gradient(circle at 82% 85%, rgba(217, 119, 6, 0.05) 0%, transparent 45%)',
        }}
      />
    </div>
  );
};

export default ThreeDataBackground;
