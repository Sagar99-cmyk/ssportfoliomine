import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

/**
 * Pure slow-moving, scroll-reactive 3D wave backdrop (zero boxy objects or geometric shapes).
 * Supports distinct wave topologies & palettes for Dark Mode (`isDark = true`) and Light Mode (`isDark = false`).
 */
export const ThreeDataBackground: React.FC<{ isDark?: boolean }> = ({ isDark = true }) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [hasWebGlError, setHasWebGlError] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let scene: THREE.Scene;
    let camera: THREE.PerspectiveCamera;
    let renderer: THREE.WebGLRenderer;
    let animFrameId = 0;

    try {
      const width = container.clientWidth || window.innerWidth;
      const height = container.clientHeight || window.innerHeight;

      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 200);
      camera.position.set(0, 10.5, 29);
      camera.lookAt(0, -1.5, 0);

      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(width, height);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      container.appendChild(renderer.domElement);

      const waveGroup = new THREE.Group();
      scene.add(waveGroup);

      // Clean sculpted wave geometry — NO cubes, NO chart bars, NO floating cards
      const segX = 64;
      const segY = 38;
      const waveGeom = new THREE.PlaneGeometry(78, 46, segX, segY);
      const posAttr = waveGeom.attributes.position;
      const vertexCount = posAttr.count;

      // Distinct subtle wave palette & aesthetics per mode
      const primaryColor = new THREE.Color(isDark ? 0xe11d48 : 0xbe123c);
      const secondaryColor = new THREE.Color(isDark ? 0x38bdf8 : 0xd97706);

      // 1. Primary Silk Wireframe Wave Ribbon
      const waveMat = new THREE.MeshBasicMaterial({
        color: isDark ? 0xe11d48 : 0xbe123c,
        wireframe: true,
        transparent: true,
        opacity: isDark ? 0.12 : 0.14,
      });
      const waveMesh = new THREE.Mesh(waveGeom, waveMat);
      waveMesh.rotation.x = -Math.PI / 2.25;
      waveMesh.position.set(0, -3.5, -2);
      waveGroup.add(waveMesh);

      // 2. Soft Crest Particle Field riding directly atop the wave vertices (no standalone shapes)
      const ptGeom = new THREE.BufferGeometry();
      const ptPositions = new Float32Array(vertexCount * 3);
      const ptColors = new Float32Array(vertexCount * 3);

      for (let i = 0; i < vertexCount; i++) {
        const u = posAttr.getX(i);
        const v = posAttr.getY(i);
        ptPositions[i * 3] = u;
        ptPositions[i * 3 + 1] = v;
        ptPositions[i * 3 + 2] = 0;

        const blend = (u / 78 + 0.5);
        const mixed = primaryColor.clone().lerp(secondaryColor, Math.max(0, Math.min(1, blend)));
        ptColors[i * 3] = mixed.r;
        ptColors[i * 3 + 1] = mixed.g;
        ptColors[i * 3 + 2] = mixed.b;
      }

      ptGeom.setAttribute('position', new THREE.BufferAttribute(ptPositions, 3));
      ptGeom.setAttribute('color', new THREE.BufferAttribute(ptColors, 3));

      const ptMat = new THREE.PointsMaterial({
        size: isDark ? 0.16 : 0.14,
        vertexColors: true,
        transparent: true,
        opacity: isDark ? 0.45 : 0.36,
      });

      const wavePoints = new THREE.Points(ptGeom, ptMat);
      wavePoints.rotation.copy(waveMesh.rotation);
      wavePoints.position.copy(waveMesh.position);
      waveGroup.add(wavePoints);

      // 3. Light Mode adds an alternate gentle opposing wave crest layer ("another wave")
      let secondWaveMesh: THREE.Mesh | null = null;
      let secondWaveGeom: THREE.PlaneGeometry | null = null;
      let secondWaveMat: THREE.MeshBasicMaterial | null = null;
      if (!isDark) {
        secondWaveGeom = new THREE.PlaneGeometry(76, 44, 48, 28);
        secondWaveMat = new THREE.MeshBasicMaterial({
          color: 0xd97706, // Warm Amber / Champagne Gold
          wireframe: true,
          transparent: true,
          opacity: 0.10,
        });
        secondWaveMesh = new THREE.Mesh(secondWaveGeom, secondWaveMat);
        secondWaveMesh.rotation.x = -Math.PI / 2.25;
        secondWaveMesh.position.set(0, -4.4, -4);
        waveGroup.add(secondWaveMesh);
      }

      // Smooth Scroll & Subtle Mouse Parallax Trackers
      let targetScrollRatio = 0;
      let currentScrollRatio = 0;
      let targetMouseX = 0;
      let targetMouseY = 0;
      let currentMouseX = 0;
      let currentMouseY = 0;

      const updateScroll = () => {
        const docHeight = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        targetScrollRatio = window.scrollY / docHeight;
      };
      updateScroll();

      const handlePointerMove = (e: PointerEvent) => {
        targetMouseX = (e.clientX / (window.innerWidth || 1)) * 2 - 1;
        targetMouseY = -(e.clientY / (window.innerHeight || 1)) * 2 + 1;
      };

      window.addEventListener('scroll', updateScroll, { passive: true });
      window.addEventListener('pointermove', handlePointerMove, { passive: true });

      const handleResize = () => {
        if (!container) return;
        const w = container.clientWidth || window.innerWidth;
        const h = container.clientHeight || window.innerHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      window.addEventListener('resize', handleResize);

      const clock = new THREE.Clock();

      const animate = () => {
        animFrameId = requestAnimationFrame(animate);
        const elapsed = clock.getElapsedTime();

        // Smooth damping of scroll position & subtle mouse parallax
        currentScrollRatio += (targetScrollRatio - currentScrollRatio) * 0.06;
        currentMouseX += (targetMouseX - currentMouseX) * 0.04;
        currentMouseY += (targetMouseY - currentMouseY) * 0.04;

        // Scroll drives graceful vertical flow, camera elevation & wave phase progression
        const scrollPhase = currentScrollRatio * 5.2;
        const scrollShiftY = (0.5 - currentScrollRatio) * 3.8;

        camera.position.x = currentMouseX * 2.2;
        camera.position.y = 10.5 + scrollShiftY * 0.65 + currentMouseY * 1.1;
        camera.lookAt(0, -1.5 + scrollShiftY * 0.25, 0);

        waveGroup.rotation.y = currentMouseX * 0.06 + (currentScrollRatio - 0.5) * 0.14;
        waveGroup.position.y = scrollShiftY * 0.4;

        if (!prefersReducedMotion) {
          // Very calm, slow organic wave undulation
          const timePhase = elapsed * (isDark ? 0.22 : 0.20);
          const ptArr = ptGeom.attributes.position as THREE.BufferAttribute;

          for (let i = 0; i < vertexCount; i++) {
            const u = posAttr.getX(i);
            const v = posAttr.getY(i);

            let h: number;
            if (isDark) {
              // Dark Mode Wave: sweeping crimson ocean swell + scroll-linked ripple
              h =
                Math.sin(u * 0.09 + timePhase + scrollPhase) * 1.65 +
                Math.cos(v * 0.12 - timePhase * 0.75 + scrollPhase * 0.6) * 1.25 +
                Math.sin((u + v) * 0.05 + timePhase * 0.5) * 0.7;
            } else {
              // Light Mode Alternate Wave: flowing radial / diagonal silk harmonic wave
              const dist = Math.hypot(u * 0.06, v * 0.08);
              h =
                Math.sin(dist * 2.4 - timePhase * 1.15 - scrollPhase) * 1.55 +
                Math.cos(u * 0.07 - v * 0.09 + timePhase * 0.65 + scrollPhase * 0.5) * 1.1;
            }

            posAttr.setZ(i, h);
            ptArr.setZ(i, h);
          }
          posAttr.needsUpdate = true;
          ptArr.needsUpdate = true;

          if (secondWaveMesh && secondWaveGeom) {
            const sAttr = secondWaveGeom.attributes.position;
            for (let i = 0; i < sAttr.count; i++) {
              const u = sAttr.getX(i);
              const v = sAttr.getY(i);
              const z =
                Math.cos(u * 0.08 - timePhase * 0.9 + scrollPhase * 0.8) * 1.25 +
                Math.sin(v * 0.10 + timePhase * 0.6 - scrollPhase * 0.4) * 0.9;
              sAttr.setZ(i, z);
            }
            sAttr.needsUpdate = true;
          }
        }

        renderer.render(scene, camera);
      };

      animate();

      return () => {
        cancelAnimationFrame(animFrameId);
        window.removeEventListener('scroll', updateScroll);
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('resize', handleResize);
        waveGeom.dispose();
        waveMat.dispose();
        ptGeom.dispose();
        ptMat.dispose();
        secondWaveGeom?.dispose();
        secondWaveMat?.dispose();
        renderer.dispose();
        if (container && renderer.domElement && container.contains(renderer.domElement)) {
          container.removeChild(renderer.domElement);
        }
      };
    } catch {
      setHasWebGlError(true);
    }
  }, [isDark]);

  if (hasWebGlError) {
    return (
      <div
        className={`fixed inset-0 pointer-events-none z-0 ${
          isDark
            ? 'bg-gradient-to-br from-[#09090b] via-[#13080d] to-[#09090b]'
            : 'bg-gradient-to-br from-[#faf9f6] via-[#f8efe9] to-[#f2ede4]'
        }`}
      />
    );
  }

  return (
    <div
      ref={mountRef}
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden transition-opacity duration-700"
      aria-hidden="true"
    />
  );
};
export default ThreeDataBackground;
