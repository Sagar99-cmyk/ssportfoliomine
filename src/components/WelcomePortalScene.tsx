import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import gsap from 'gsap';
import { createSagarHumanoid, updateHumanoidPose } from './3d/AvatarBuilder';

interface WelcomePortalSceneProps {
  isEntering: boolean;
  isHoveringEnter: boolean;
  reducedMotion: boolean;
  onLoadProgress?: (pct: number) => void;
  onLoadReady?: () => void;
  onTransitionComplete?: () => void;
  onWebGLError?: () => void;
}

/**
 * Generates an atmospheric radial portal energy texture on an offscreen 512x512 canvas.
 * Avoids large external image downloads and loads with zero latency.
 */
function createPortalVortexTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 512, 512);

  // Outer crimson haze -> molten amber-white core ring -> deep red center
  const rad = ctx.createRadialGradient(256, 256, 20, 256, 256, 252);
  rad.addColorStop(0.0, 'rgba(35, 2, 6, 0.92)');
  rad.addColorStop(0.42, 'rgba(135, 8, 24, 0.85)');
  rad.addColorStop(0.72, 'rgba(244, 35, 62, 0.96)');
  rad.addColorStop(0.84, 'rgba(255, 196, 120, 1.0)');
  rad.addColorStop(0.93, 'rgba(225, 29, 72, 0.65)');
  rad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle concentric HUD ticks for cinematic energy depth
  ctx.save();
  ctx.translate(256, 256);
  for (let i = 0; i < 64; i++) {
    const ang = (i / 64) * Math.PI * 2;
    const inner = i % 4 === 0 ? 188 : 196;
    const outer = 212 + (i % 3) * 8;
    ctx.strokeStyle = i % 5 === 0 ? 'rgba(255, 220, 160, 0.72)' : 'rgba(255, 65, 95, 0.45)';
    ctx.lineWidth = i % 4 === 0 ? 2.5 : 1.2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * inner, Math.sin(ang) * inner);
    ctx.lineTo(Math.cos(ang) * outer, Math.sin(ang) * outer);
    ctx.stroke();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates soft circular glow texture for floor reflection sheen & sparse motes.
 */
function createSoftGlowTexture(innerRgba: string, midRgba: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0.0, innerRgba);
  g.addColorStop(0.38, midRgba);
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export const WelcomePortalScene: React.FC<WelcomePortalSceneProps> = ({
  isEntering,
  isHoveringEnter,
  reducedMotion,
  onLoadProgress,
  onLoadReady,
  onTransitionComplete,
  onWebGLError,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const isHoveringRef = useRef(isHoveringEnter);
  const isEnteringRef = useRef(isEntering);
  isHoveringRef.current = isHoveringEnter;
  isEnteringRef.current = isEntering;

  const transitionStartedRef = useRef(false);
  const triggerEnterFnRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (isEntering && !transitionStartedRef.current && triggerEnterFnRef.current) {
      transitionStartedRef.current = true;
      triggerEnterFnRef.current();
    }
  }, [isEntering]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Verify WebGL availability safely
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl') || probe.getContext('experimental-webgl');
      if (!gl) {
        onWebGLError?.();
        return;
      }
    } catch {
      onWebGLError?.();
      return;
    }

    let width = container.clientWidth || window.innerWidth;
    let height = container.clientHeight || window.innerHeight;

    // Scene & Atmospheric Fog
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050507);
    scene.fog = new THREE.FogExp2(0x050507, 0.055);

    // Camera framed at natural eye/hero height behind avatar looking into corridor portal
    const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 60);
    camera.position.set(0, 1.55, 5.2);

    // Renderer capped at DPR 1.5 for smooth 60 FPS on integrated GPUs & 8 GB RAM laptops
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // Subtle Interactive Camera Controls (constrained so corridor composition stays intact)
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.65, -2.5);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.enableZoom = false;
    controls.enablePan = false;
    controls.minAzimuthAngle = -0.38;
    controls.maxAzimuthAngle = 0.38;
    controls.minPolarAngle = 1.15;
    controls.maxPolarAngle = 1.66;
    controls.update();

    // =========================================================================
    // ARCHITECTURAL & VOLUMETRIC LIGHTING
    // =========================================================================
    const ambientLight = new THREE.AmbientLight(0x161922, 0.55);
    scene.add(ambientLight);

    // Main Portal Crimson Backlight casting dramatic avatar silhouette & corridor floor reflections
    const portalCoreLight = new THREE.PointLight(0xff1e38, 22.0, 22, 1.5);
    portalCoreLight.position.set(0, 2.55, -7.2);
    portalCoreLight.castShadow = true;
    portalCoreLight.shadow.mapSize.set(1024, 1024);
    portalCoreLight.shadow.bias = -0.0005;
    scene.add(portalCoreLight);

    // Warm inner orange/crimson flare light for depth
    const portalInnerFlare = new THREE.PointLight(0xff7733, 8.5, 10, 1.6);
    portalInnerFlare.position.set(0, 2.4, -6.4);
    scene.add(portalInnerFlare);

    // Subtle cool cyan/slate architectural rim light on right wall (echoing atmospheric steam contrast)
    const coolWallRim = new THREE.SpotLight(0x64b5f6, 5.5, 16, Math.PI / 4, 0.65, 1.4);
    coolWallRim.position.set(4.2, 4.2, 1.5);
    coolWallRim.target.position.set(3.2, 1.0, -3.5);
    scene.add(coolWallRim);
    scene.add(coolWallRim.target);

    // Floor Crimson Reflection Pool (Zero-cost realistic ground bounce sheen)
    const floorGlowTex = createSoftGlowTexture('rgba(255, 45, 70, 0.55)', 'rgba(180, 15, 35, 0.16)');
    const floorPoolGeo = new THREE.PlaneGeometry(7.0, 11.5);
    const floorPoolMat = new THREE.MeshBasicMaterial({
      map: floorGlowTex,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const floorPool = new THREE.Mesh(floorPoolGeo, floorPoolMat);
    floorPool.rotation.x = -Math.PI / 2;
    floorPool.position.set(0, 0.014, -2.6);
    scene.add(floorPool);

    // =========================================================================
    // LOAD BLENDER RED PORTAL CORRIDOR (`welcome-portal.glb`)
    // =========================================================================
    const loadingManager = new THREE.LoadingManager();
    loadingManager.onProgress = (_url, loaded, total) => {
      onLoadProgress?.(Math.min(100, Math.round((loaded / Math.max(1, total)) * 100)));
    };
    loadingManager.onLoad = () => {
      onLoadReady?.();
    };

    const loader = new GLTFLoader(loadingManager);
    let portalOuterRing: THREE.Object3D | null = null;
    let portalMidRing: THREE.Object3D | null = null;
    let portalInnerRing: THREE.Object3D | null = null;
    let portalDisc: THREE.Object3D | null = null;

    loader.load(
      '/models/welcome-portal.glb',
      (gltf) => {
        const portalScene = gltf.scene;
        portalScene.traverse((child) => {
          if (child.name === 'PortalEnergyRing_Outer') portalOuterRing = child;
          if (child.name === 'PortalEnergyRing_Mid') portalMidRing = child;
          if (child.name === 'PortalEnergyRing_Inner') portalInnerRing = child;
          if (child.name === 'PortalEnergyDisc') portalDisc = child;

          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            if (mesh.name.includes('Floor') || mesh.name.includes('Track') || mesh.name.includes('Threshold')) {
              mesh.receiveShadow = true;
            } else if (mesh.name.includes('Column')) {
              mesh.castShadow = true;
              mesh.receiveShadow = true;
            }
          }
        });
        scene.add(portalScene);
      },
      undefined,
      () => {
        onLoadReady?.();
      }
    );

    // Procedural Energy Vortex Plane positioned cleanly inside the Blender portal frame (Z = -7.65)
    const vortexTex = createPortalVortexTexture();
    const vortexGeo = new THREE.PlaneGeometry(5.6, 5.6);
    const vortexMat = new THREE.MeshBasicMaterial({
      map: vortexTex,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const vortexPlane = new THREE.Mesh(vortexGeo, vortexMat);
    vortexPlane.position.set(0, 2.55, -7.62);
    scene.add(vortexPlane);

    // Secondary counter-rotating subtle outer aura
    const outerVortexMat = new THREE.MeshBasicMaterial({
      map: vortexTex,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerVortex = new THREE.Mesh(new THREE.PlaneGeometry(6.9, 6.9), outerVortexMat);
    outerVortex.position.set(0, 2.55, -7.70);
    scene.add(outerVortex);

    // =========================================================================
    // REUSE BLENDER AVATAR STANDING BEFORE THE PORTAL
    // =========================================================================
    const avatarRig = createSagarHumanoid(loader, { castShadow: true, silhouetteRim: true });
    // Stand in foreground of portal looking away toward gateway (exact match to visual reference)
    avatarRig.root.position.set(0, 0, -2.2);
    avatarRig.root.rotation.y = Math.PI;
    scene.add(avatarRig.root);

    // =========================================================================
    // SUBTLE FLOATING ATMOSPHERIC EMBERS (Clean, Sparse, Zero Spam)
    // =========================================================================
    const emberCount = 38;
    const emberGeo = new THREE.BufferGeometry();
    const emberPositions = new Float32Array(emberCount * 3);
    for (let i = 0; i < emberCount; i++) {
      emberPositions[i * 3 + 0] = (Math.random() - 0.5) * 6.4;
      emberPositions[i * 3 + 1] = Math.random() * 4.2 + 0.15;
      emberPositions[i * 3 + 2] = -7.2 + Math.random() * 9.5;
    }
    emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPositions, 3));
    const emberTex = createSoftGlowTexture('rgba(255, 190, 140, 0.95)', 'rgba(225, 29, 72, 0.45)');
    const emberMat = new THREE.PointsMaterial({
      size: 0.12,
      map: emberTex,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const embers = new THREE.Points(emberGeo, emberMat);
    scene.add(embers);

    // =========================================================================
    // GSAP CINEMATIC ENTRANCE SEQUENCE (Triggers on "ENTER" click)
    // =========================================================================
    let isWalkingForward = false;

    triggerEnterFnRef.current = () => {
      if (reducedMotion) {
        onTransitionComplete?.();
        return;
      }

      controls.enabled = false;
      isWalkingForward = true;

      const tl = gsap.timeline({
        onComplete: () => {
          onTransitionComplete?.();
        },
      });

      // Avatar walks confidently toward portal while portal intensifies & camera pushes smoothly past
      tl.to(
        avatarRig.root.position,
        {
          z: -5.4,
          duration: 1.05,
          ease: 'power2.in',
        },
        0
      );

      tl.to(
        portalCoreLight,
        {
          intensity: 58,
          distance: 32,
          duration: 0.9,
          ease: 'power2.in',
        },
        0.1
      );

      tl.to(
        vortexPlane.scale,
        {
          x: 1.38,
          y: 1.38,
          duration: 0.95,
          ease: 'power2.inOut',
        },
        0.1
      );

      tl.to(
        camera.position,
        {
          x: 0,
          y: 2.25,
          z: -7.1,
          duration: 1.15,
          ease: 'power3.inOut',
        },
        0.05
      );

      tl.to(
        controls.target,
        {
          x: 0,
          y: 2.55,
          z: -9.0,
          duration: 1.1,
          ease: 'power2.inOut',
        },
        0.05
      );
    };

    // Resize listener
    const handleResize = () => {
      if (!container) return;
      width = container.clientWidth || window.innerWidth;
      height = container.clientHeight || window.innerHeight;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    };
    window.addEventListener('resize', handleResize);

    // Subtle Mouse Parallax Offset
    let pointerX = 0;
    let pointerY = 0;
    const handlePointerMove = (e: PointerEvent) => {
      pointerX = (e.clientX / window.innerWidth) * 2 - 1;
      pointerY = -(e.clientY / window.innerHeight) * 2 + 1;
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    // =========================================================================
    // 60 FPS ANIMATION LOOP
    // =========================================================================
    const clock = new THREE.Clock();
    let animId = 0;

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();

      if (!reducedMotion) {
        // Gentle portal ring counter-rotation & atmospheric pulse
        const speedBoost = isEnteringRef.current ? 3.2 : isHoveringRef.current ? 1.55 : 1.0;
        vortexPlane.rotation.z -= 0.004 * speedBoost;
        outerVortex.rotation.z += 0.0025 * speedBoost;

        if (portalOuterRing) portalOuterRing.rotation.y += 0.0018 * speedBoost;
        if (portalMidRing) portalMidRing.rotation.y -= 0.0028 * speedBoost;
        if (portalInnerRing) portalInnerRing.rotation.y += 0.0045 * speedBoost;
        if (portalDisc) portalDisc.rotation.y -= 0.002 * speedBoost;

        if (!isEnteringRef.current) {
          const pulse = Math.sin(elapsed * 2.1) * 0.14;
          const hoverBoost = isHoveringRef.current ? 1.16 : 1.0;
          portalCoreLight.intensity = (22.0 + pulse * 14.0) * hoverBoost;
          floorPoolMat.opacity = 0.65 + pulse * 0.18 + (isHoveringRef.current ? 0.12 : 0);
        }

        // Sparse floating embers
        const posArr = emberGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < emberCount; i++) {
          let ey = posArr.getY(i) + 0.0035;
          if (ey > 4.4) ey = 0.15;
          posArr.setY(i, ey);
        }
        posArr.needsUpdate = true;

        // Subtle camera mouse-drift when idle
        if (!isEnteringRef.current) {
          controls.target.x = THREE.MathUtils.lerp(controls.target.x, pointerX * 0.35, 0.03);
          controls.target.y = THREE.MathUtils.lerp(controls.target.y, 1.65 + pointerY * 0.18, 0.03);
          controls.update();
        } else {
          camera.lookAt(controls.target);
        }

        // Avatar idle / hover reaction / forward walk animation
        const headLook = isHoveringRef.current && !isEnteringRef.current ? 0.25 : 0;
        updateHumanoidPose(
          avatarRig,
          elapsed,
          isWalkingForward ? 0.65 : 0,
          false,
          headLook,
          isHoveringRef.current ? 0.05 : 0
        );
      } else {
        controls.update();
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointermove', handlePointerMove);
      controls.dispose();
      avatarRig.dispose();
      vortexGeo.dispose();
      vortexMat.dispose();
      outerVortex.geometry.dispose();
      outerVortexMat.dispose();
      floorPoolGeo.dispose();
      floorPoolMat.dispose();
      emberGeo.dispose();
      emberMat.dispose();
      vortexTex.dispose();
      floorGlowTex.dispose();
      emberTex.dispose();
      renderer.dispose();
      if (container && renderer.domElement && container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [reducedMotion]);

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
    />
  );
};

export default WelcomePortalScene;
