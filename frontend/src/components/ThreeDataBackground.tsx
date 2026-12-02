import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

/**
 * Full-viewport fitted studio backgrounds:
 * - Dark Mode: Renders `/dark-amber-blocks-bg.jpg` onto a Three.js 3D depth-displaced
 *   perspective mesh with soft blur & dimming veil, creating genuine 3D parallax
 *   as the user moves the mouse and scrolls up/down.
 * - Light Mode: Dreamy Figma/Canva pastel mesh & editorial paper grain (`/light-figma-bg.svg`).
 */
export const ThreeDataBackground: React.FC<{ isDark?: boolean }> = ({ isDark = true }) => {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isDark) return;
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    const getSize = () => ({
      w: Math.max(container.clientWidth || window.innerWidth, 1),
      h: Math.max(container.clientHeight || window.innerHeight, 1),
    });

    const { w, h } = getSize();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(w, h);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#060709');

    const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 100);
    const camDist = 11.5;
    camera.position.set(0, 0, camDist);

    const texLoader = new THREE.TextureLoader();
    const bgTex = texLoader.load('/dark-amber-blocks-bg.jpg');
    bgTex.minFilter = THREE.LinearFilter;
    bgTex.magFilter = THREE.LinearFilter;

    // Subdivided 16:9 mesh for smooth 3D luminance depth relief
    const geo = new THREE.PlaneGeometry(16, 9, 56, 32);

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTex: { value: bgTex },
        uTime: { value: 0 },
        uScroll: { value: 0 },
        uBlur: { value: 0.0011 },
        uBrightness: { value: 0.92 },
      },
      vertexShader: `
        uniform sampler2D uTex;
        uniform float uTime;
        uniform float uScroll;
        varying vec2 vUv;

        void main() {
          vUv = uv;
          vec3 pos = position;

          vec3 texSample = texture2D(uTex, uv).rgb;
          float lum = dot(texSample, vec3(0.299, 0.587, 0.114));

          // Darker foreground steel blocks sit closer (+Z), bright amber core recedes (-Z)
          float depthRelief = (0.55 - lum) * 1.45;
          float slowWave = sin(uTime * 0.42 + uv.x * 3.2 + uv.y * 2.1 + uScroll * 2.5) * 0.12;
          pos.z += depthRelief + slowWave;

          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uTex;
        uniform float uBlur;
        uniform float uBrightness;
        varying vec2 vUv;

        void main() {
          // Soft 9-tap blur so foreground text remains effortlessly readable
          vec3 col = vec3(0.0);
          col += texture2D(uTex, vUv + vec2(-uBlur, -uBlur)).rgb * 0.08;
          col += texture2D(uTex, vUv + vec2(0.0,   -uBlur)).rgb * 0.12;
          col += texture2D(uTex, vUv + vec2(uBlur, -uBlur)).rgb * 0.08;
          col += texture2D(uTex, vUv + vec2(-uBlur, 0.0)).rgb   * 0.12;
          col += texture2D(uTex, vUv).rgb                       * 0.20;
          col += texture2D(uTex, vUv + vec2(uBlur,  0.0)).rgb   * 0.12;
          col += texture2D(uTex, vUv + vec2(-uBlur, uBlur)).rgb * 0.08;
          col += texture2D(uTex, vUv + vec2(0.0,    uBlur)).rgb * 0.12;
          col += texture2D(uTex, vUv + vec2(uBlur,  uBlur)).rgb * 0.08;

          gl_FragColor = vec4(col * uBrightness, 1.0);
        }
      `,
    });

    const mesh = new THREE.Mesh(geo, mat);
    scene.add(mesh);

    // Cover-fit the 16:9 mesh to any screen aspect ratio with slight margin for 3D tilt
    const fitPlaneToViewport = (vw: number, vh: number) => {
      const aspect = vw / Math.max(vh, 1);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();

      const vFovRad = (camera.fov * Math.PI) / 180;
      const visibleH = 2 * Math.tan(vFovRad / 2) * camDist;
      const visibleW = visibleH * aspect;

      const planeAspect = 16 / 9;
      let scale = 1;
      if (aspect > planeAspect) {
        scale = visibleW / 16;
      } else {
        scale = visibleH / 9;
      }
      mesh.scale.setScalar(scale * 1.03);
    };

    fitPlaneToViewport(w, h);

    let targetMouseX = 0;
    let targetMouseY = 0;
    let smoothMouseX = 0;
    let smoothMouseY = 0;
    let targetScroll = 0;
    let smoothScroll = 0;

    const updateScroll = () => {
      const maxScroll = Math.max(
        document.documentElement.scrollHeight - window.innerHeight,
        1
      );
      targetScroll = Math.min(Math.max(window.scrollY / maxScroll, 0), 1);
    };
    updateScroll();

    const onPointerMove = (e: PointerEvent) => {
      targetMouseX = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      targetMouseY = (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
    };

    const onResize = () => {
      if (!renderer) return;
      const next = getSize();
      renderer.setSize(next.w, next.h);
      fitPlaneToViewport(next.w, next.h);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('scroll', updateScroll, { passive: true });
    window.addEventListener('resize', onResize);

    const clock = new THREE.Clock();
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();

      smoothMouseX += (targetMouseX - smoothMouseX) * 0.045;
      smoothMouseY += (targetMouseY - smoothMouseY) * 0.045;
      smoothScroll += (targetScroll - smoothScroll) * 0.05;

      const scrollWave = (smoothScroll - 0.5) * 2.0; // -1 to +1

      mat.uniforms.uTime.value = t;
      mat.uniforms.uScroll.value = smoothScroll;

      // Real 3D camera orbit + vertical scroll glide
      camera.position.x = smoothMouseX * 0.85;
      camera.position.y = -smoothMouseY * 0.55 - scrollWave * 0.65;
      camera.position.z = camDist - Math.abs(scrollWave) * 0.45;
      camera.lookAt(smoothMouseX * 0.15, -scrollWave * 0.2, 0);

      // Subtle counter-tilt on the 3D relief plane for rich depth
      mesh.rotation.y = smoothMouseX * 0.045;
      mesh.rotation.x = smoothMouseY * 0.035 + scrollWave * 0.03;

      renderer?.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('scroll', updateScroll);
      window.removeEventListener('resize', onResize);
      geo.dispose();
      mat.dispose();
      bgTex.dispose();
      renderer?.dispose();
      if (container) container.innerHTML = '';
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
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Light edge vignette so the 3D background image stays vivid and clearly visible */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 88% 78% at 50% 45%, rgba(6,7,10,0.06) 0%, rgba(6,7,10,0.20) 68%, rgba(4,4,6,0.42) 100%)',
        }}
      />
    </div>
  );
};

export default ThreeDataBackground;
