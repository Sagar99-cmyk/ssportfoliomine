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

function createPortalVortexTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 512);

  // Medium balanced crimson & warm ember ring (not harsh white blowout)
  const rad = ctx.createRadialGradient(256, 256, 24, 256, 256, 252);
  rad.addColorStop(0.0, 'rgba(30, 3, 7, 0.88)');
  rad.addColorStop(0.46, 'rgba(115, 10, 24, 0.78)');
  rad.addColorStop(0.74, 'rgba(215, 32, 58, 0.88)');
  rad.addColorStop(0.84, 'rgba(245, 130, 80, 0.85)');
  rad.addColorStop(0.94, 'rgba(190, 24, 56, 0.48)');
  rad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 512, 512);

  ctx.save();
  ctx.translate(256, 256);
  for (let i = 0; i < 64; i++) {
    const ang = (i / 64) * Math.PI * 2;
    const inner = i % 4 === 0 ? 190 : 198;
    const outer = 212 + (i % 3) * 6;
    ctx.strokeStyle = i % 5 === 0 ? 'rgba(255, 185, 130, 0.55)' : 'rgba(244, 63, 94, 0.35)';
    ctx.lineWidth = i % 4 === 0 ? 2.2 : 1.0;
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

function createSoftGlowTexture(innerRgba: string, midRgba: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0.0, innerRgba);
  g.addColorStop(0.42, midRgba);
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

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x09090c);
    scene.fog = new THREE.FogExp2(0x09090c, 0.042);

    // Steady, calm camera perspective (does NOT aggressively zoom forward on click)
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 60);
    camera.position.set(0, 1.55, 4.9);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.5, -2.8);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.enableZoom = false;
    controls.enablePan = false;
    controls.minAzimuthAngle = -0.35;
    controls.maxAzimuthAngle = 0.35;
    controls.minPolarAngle = 1.18;
    controls.maxPolarAngle = 1.62;
    controls.update();

    // =========================================================================
    // MEDIUM-BALANCED ARCHITECTURAL & PORTAL LIGHTING (Not too bright, not too dim)
    // =========================================================================
    const ambientLight = new THREE.AmbientLight(0xdbe2ee, 0.68);
    scene.add(ambientLight);

    // Soft overhead architectural bounce so Sagar's charcoal suit, glasses & red tie stay legible
    const heroKeyLight = new THREE.DirectionalLight(0xf1f5f9, 1.05);
    heroKeyLight.position.set(2.5, 4.8, 3.2);
    heroKeyLight.castShadow = true;
    heroKeyLight.shadow.mapSize.set(1024, 1024);
    heroKeyLight.shadow.bias = -0.0005;
    scene.add(heroKeyLight);

    // Balanced medium crimson portal backlight
    const portalCoreLight = new THREE.PointLight(0xe11d48, 9.5, 20, 1.5);
    portalCoreLight.position.set(0, 2.55, -7.2);
    scene.add(portalCoreLight);

    const portalInnerFlare = new THREE.PointLight(0xf97316, 3.6, 10, 1.6);
    portalInnerFlare.position.set(0, 2.3, -6.3);
    scene.add(portalInnerFlare);

    const coolWallRim = new THREE.SpotLight(0x7dd3fc, 2.8, 15, Math.PI / 4, 0.7, 1.5);
    coolWallRim.position.set(4.0, 4.0, 1.5);
    coolWallRim.target.position.set(3.0, 1.0, -3.5);
    scene.add(coolWallRim);
    scene.add(coolWallRim.target);

    // Soft medium floor reflection sheen
    const floorGlowTex = createSoftGlowTexture('rgba(225, 35, 65, 0.36)', 'rgba(150, 18, 38, 0.10)');
    const floorPoolGeo = new THREE.PlaneGeometry(6.8, 11.2);
    const floorPoolMat = new THREE.MeshBasicMaterial({
      map: floorGlowTex,
      transparent: true,
      opacity: 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const floorPool = new THREE.Mesh(floorPoolGeo, floorPoolMat);
    floorPool.rotation.x = -Math.PI / 2;
    floorPool.position.set(0, 0.014, -2.6);
    scene.add(floorPool);

    // =========================================================================
    // LOAD BLENDER RED PORTAL CORRIDOR & SAGAR'S NEW EXECUTIVE AVATAR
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

    const vortexTex = createPortalVortexTexture();
    const vortexGeo = new THREE.PlaneGeometry(5.5, 5.5);
    const vortexMat = new THREE.MeshBasicMaterial({
      map: vortexTex,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const vortexPlane = new THREE.Mesh(vortexGeo, vortexMat);
    vortexPlane.position.set(0, 2.55, -7.62);
    scene.add(vortexPlane);

    const outerVortexMat = new THREE.MeshBasicMaterial({
      map: vortexTex,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerVortex = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 6.6), outerVortexMat);
    outerVortex.position.set(0, 2.55, -7.70);
    scene.add(outerVortex);

    // Sagar's New Custom Blender Executive Avatar standing calmly in front of the portal
    const avatarRig = createSagarHumanoid(loader, { castShadow: true });
    // Slight angled pose so visitor sees face/glasses/red tie cleanly before turning to enter
    avatarRig.root.position.set(0, 0, -1.65);
    avatarRig.root.rotation.y = Math.PI * 0.84;
    scene.add(avatarRig.root);

    // Subtle Embers
    const emberCount = 26;
    const emberGeo = new THREE.BufferGeometry();
    const emberPositions = new Float32Array(emberCount * 3);
    for (let i = 0; i < emberCount; i++) {
      emberPositions[i * 3 + 0] = (Math.random() - 0.5) * 6.0;
      emberPositions[i * 3 + 1] = Math.random() * 4.0 + 0.15;
      emberPositions[i * 3 + 2] = -7.0 + Math.random() * 9.0;
    }
    emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPositions, 3));
    const emberTex = createSoftGlowTexture('rgba(255, 180, 130, 0.8)', 'rgba(225, 29, 72, 0.32)');
    const emberMat = new THREE.PointsMaterial({
      size: 0.10,
      map: emberTex,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const embers = new THREE.Points(emberGeo, emberMat);
    scene.add(embers);

    // =========================================================================
    // NO CAMERA ZOOM-IN — NEW AVATAR WALKS CLEANLY INSIDE THE RED PORTAL
    // =========================================================================
    let isWalkingToPortal = false;
    const avatarAlphaObj = { opacity: 1.0 };

    triggerEnterFnRef.current = () => {
      if (reducedMotion) {
        onTransitionComplete?.();
        return;
      }

      controls.enabled = false;
      isWalkingToPortal = true;

      const tl = gsap.timeline({
        onComplete: () => {
          onTransitionComplete?.();
        },
      });

      // Turn avatar smoothly toward the glowing red portal gateway
      tl.to(
        avatarRig.root.rotation,
        {
          y: Math.PI,
          duration: 0.28,
          ease: 'power2.out',
        },
        0
      );

      // Avatar walks cleanly into the red portal threshold while camera remains steady (zero zoom)
      tl.to(
        avatarRig.root.position,
        {
          z: -7.55,
          duration: 1.45,
          ease: 'power1.inOut',
        },
        0.12
      );

      // Gentle portal pulse & smooth avatar dissolve inside portal ring
      tl.to(
        portalCoreLight,
        {
          intensity: 13.5,
          duration: 0.9,
          ease: 'power2.out',
        },
        0.35
      );

      tl.to(
        avatarAlphaObj,
        {
          opacity: 0.0,
          duration: 0.45,
          ease: 'power2.in',
          onUpdate: () => avatarRig.setOpacity(avatarAlphaObj.opacity),
        },
        1.10
      );
    };

    const handleResize = () => {
      if (!container) return;
      width = container.clientWidth || window.innerWidth;
      height = container.clientHeight || window.innerHeight;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    };
    window.addEventListener('resize', handleResize);

    let pointerX = 0;
    let pointerY = 0;
    const handlePointerMove = (e: PointerEvent) => {
      pointerX = (e.clientX / window.innerWidth) * 2 - 1;
      pointerY = -(e.clientY / window.innerHeight) * 2 + 1;
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    const clock = new THREE.Clock();
    let animId = 0;

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();

      if (!reducedMotion) {
        const speedBoost = isEnteringRef.current ? 1.85 : isHoveringRef.current ? 1.35 : 1.0;
        vortexPlane.rotation.z -= 0.003 * speedBoost;
        outerVortex.rotation.z += 0.002 * speedBoost;

        if (portalOuterRing) portalOuterRing.rotation.y += 0.0014 * speedBoost;
        if (portalMidRing) portalMidRing.rotation.y -= 0.0022 * speedBoost;
        if (portalInnerRing) portalInnerRing.rotation.y += 0.0032 * speedBoost;
        if (portalDisc) portalDisc.rotation.y -= 0.0016 * speedBoost;

        if (!isEnteringRef.current) {
          const pulse = Math.sin(elapsed * 1.9) * 0.10;
          const hoverBoost = isHoveringRef.current ? 1.12 : 1.0;
          portalCoreLight.intensity = (9.5 + pulse * 6.0) * hoverBoost;
          floorPoolMat.opacity = 0.42 + pulse * 0.10 + (isHoveringRef.current ? 0.08 : 0);

          // Gently tilt camera target without zooming in
          controls.target.x = THREE.MathUtils.lerp(controls.target.x, pointerX * 0.28, 0.03);
          controls.target.y = THREE.MathUtils.lerp(controls.target.y, 1.50 + pointerY * 0.14, 0.03);
          controls.update();
        } else {
          camera.lookAt(controls.target);
        }

        const posArr = emberGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < emberCount; i++) {
          let ey = posArr.getY(i) + 0.0028;
          if (ey > 4.2) ey = 0.15;
          posArr.setY(i, ey);
        }
        posArr.needsUpdate = true;

        updateHumanoidPose(avatarRig, {
          elapsed,
          speedNorm: isWalkingToPortal ? 0.56 : 0,
          isRunning: false,
          headYawTarget: isEnteringRef.current ? 0 : isHoveringRef.current ? -0.35 : pointerX * 0.18,
          headPitchTarget: isHoveringRef.current ? 0.06 : pointerY * 0.06,
        });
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
