import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import gsap from 'gsap';
import {
  ArrowLeft,
  Compass,
  Eye,
  Footprints,
  HelpCircle,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Laptop,
  Smartphone,
  BookOpen,
  Monitor,
  GraduationCap,
  Image as ImageIcon,
  Sun,
  Moon,
  Armchair,
  Hand,
  RefreshCw,
} from 'lucide-react';
import { Profile, Skill, Project, Education, Achievement } from '../../types';
import { useTheme } from '../../context/ThemeContext';
import { createSagarHumanoid, updateHumanoidPose } from './AvatarBuilder';
import {
  INTERACTION_ZONES,
  DESK_SURFACE_BOUNDS,
  OfficeInteractableId,
  MovablePropId,
  InteractiveZoneSpec,
  findNearestZone,
  resolveOfficeCollision,
} from './interactionSystem';
import { createOfficeInteractiveProps, InteractivePropsRig } from './officeProps';
import { officeAudio } from './officeAudio';
import { StationScreens } from './StationScreens';

interface OfficeWorldViewProps {
  profile: Profile;
  skills: Skill[];
  projects: Project[];
  education: Education[];
  achievements: Achievement[];
  onBackToDashboard: () => void;
}

const WAYPOINTS: { id: Exclude<OfficeInteractableId, 'lamp' | 'chair'>; label: string; icon: any }[] = [
  { id: 'laptop', label: 'Laptop', icon: Laptop },
  { id: 'phone', label: 'Phone', icon: Smartphone },
  { id: 'resume', label: 'Resume Book', icon: BookOpen },
  { id: 'monitors', label: 'Monitors', icon: Monitor },
  { id: 'bookshelf', label: 'Bookshelf', icon: GraduationCap },
  { id: 'photo', label: 'Photo Frame', icon: ImageIcon },
];

export const OfficeWorldView: React.FC<OfficeWorldViewProps> = ({
  profile,
  skills,
  projects,
  education,
  achievements,
  onBackToDashboard,
}) => {
  const { theme, toggleTheme } = useTheme();
  const isNight = theme === 'dark';

  const mountRef = useRef<HTMLDivElement>(null);

  // Loading & Hardware State
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [webGLSupported, setWebGLSupported] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);

  // Interaction & Environment States
  const [nearbyZone, setNearbyZone] = useState<InteractiveZoneSpec | null>(null);
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);
  const [activeObject, setActiveObject] = useState<Exclude<OfficeInteractableId, 'lamp' | 'chair'> | null>(null);
  const [bookSpread, setBookSpread] = useState(0);
  const [lampOn, setLampOn] = useState(true);
  const [soundOn, setSoundOn] = useState(false);
  const [cameraMode, setCameraMode] = useState<'walk' | 'overview'>('walk');
  const [isSitting, setIsSitting] = useState(false);
  const [isMoveMode, setIsMoveMode] = useState(false);
  const [draggedItemName, setDraggedItemName] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);

  // Synced Refs for RequestAnimationFrame Loop
  const activeObjectRef = useRef<Exclude<OfficeInteractableId, 'lamp' | 'chair'> | null>(null);
  activeObjectRef.current = activeObject;
  const cameraModeRef = useRef<'walk' | 'overview'>('walk');
  cameraModeRef.current = cameraMode;
  const isPausedRef = useRef(false);
  isPausedRef.current = isPaused;
  const isSittingRef = useRef(false);
  isSittingRef.current = isSitting;
  const isMoveModeRef = useRef(false);
  isMoveModeRef.current = isMoveMode;
  const lampOnRef = useRef(true);
  lampOnRef.current = lampOn;
  const reducedMotionRef = useRef(false);
  reducedMotionRef.current = reducedMotion;
  const isNightRef = useRef(isNight);
  isNightRef.current = isNight;

  const avatarPosRef = useRef(new THREE.Vector3(0, 0, 2.2));
  const avatarYawRef = useRef(Math.PI);
  const cameraOrbitRef = useRef({ azimuth: 0, polar: 0.34 });
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const camLookAtRef = useRef(new THREE.Vector3(0, 1.35, -1.65));
  const propsRigRef = useRef<InteractivePropsRig | null>(null);
  const sceneEnvRefs = useRef<{
    scene?: THREE.Scene;
    hemi?: THREE.HemisphereLight;
    sun?: THREE.DirectionalLight;
    fill?: THREE.DirectionalLight;
    skyMat?: THREE.MeshStandardMaterial;
  }>({});
  const inFocusTransitionRef = useRef(false);
  const joystickDeltaRef = useRef({ x: 0, y: 0 });
  const teleportTargetRef = useRef<THREE.Vector3 | null>(null);

  const latestDataRef = useRef({ profile, skills, projects, education, achievements });
  latestDataRef.current = { profile, skills, projects, education, achievements };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (mq?.matches) setReducedMotion(true);
  }, []);

  // Dynamically apply Balanced Medium Day / Night Atmosphere when `theme` toggles
  const applyDayNightAtmosphere = useCallback((nightMode: boolean) => {
    const refs = sceneEnvRefs.current;
    if (refs.scene) {
      const targetBg = new THREE.Color(nightMode ? 0x0b1220 : 0xd5e3ef);
      refs.scene.background = targetBg;
      if (refs.scene.fog instanceof THREE.Fog) {
        refs.scene.fog.color.copy(targetBg);
      }
    }
    if (refs.hemi) {
      gsap.to(refs.hemi, { intensity: nightMode ? 0.42 : 0.78, duration: 0.55 });
    }
    if (refs.sun) {
      gsap.to(refs.sun, { intensity: nightMode ? 0.38 : 1.55, duration: 0.55 });
      refs.sun.color.setHex(nightMode ? 0x8fb8ff : 0xfff4e0);
    }
    if (refs.fill) {
      gsap.to(refs.fill, { intensity: nightMode ? 0.28 : 0.55, duration: 0.55 });
    }
    if (refs.skyMat) {
      refs.skyMat.color.setHex(nightMode ? 0x0a1326 : 0xbcd8f2);
      refs.skyMat.emissive.setHex(nightMode ? 0x0b152c : 0xcbe3f8);
      refs.skyMat.emissiveIntensity = nightMode ? 0.42 : 0.95;
    }
    propsRigRef.current?.setNightLighting(nightMode);
  }, []);

  useEffect(() => {
    applyDayNightAtmosphere(isNight);
  }, [isNight, applyDayNightAtmosphere]);

  useEffect(() => {
    if (propsRigRef.current) {
      propsRigRef.current.renderBookSpreadTextures(
        bookSpread,
        profile,
        skills,
        projects,
        education,
        achievements
      );
    }
  }, [bookSpread, profile, skills, projects, education, achievements]);

  const handleToggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    officeAudio.setEnabled(next);
  };

  // Toggle Sitting in the High-Back Executive Leather Chair (or Standing Up)
  const toggleSitChair = useCallback((forceSit?: boolean) => {
    const wantSit = forceSit !== undefined ? forceSit : !isSittingRef.current;
    if (wantSit) {
      teleportTargetRef.current = null;
      setIsSitting(true);
      isSittingRef.current = true;
      officeAudio.playWoodDrop();

      // Position Sagar cleanly inside the leather armchair cushion (-0.35, 0, -2.44) facing South (+Z)
      gsap.to(avatarPosRef.current, {
        x: -0.35,
        y: 0,
        z: -2.44,
        duration: 0.45,
        ease: 'power2.out',
      });
      avatarYawRef.current = 0; // Face +Z across desk just like Sagar's photo
      cameraOrbitRef.current = { azimuth: 0.38, polar: 0.22 };
    } else {
      setIsSitting(false);
      isSittingRef.current = false;
      officeAudio.playSwitchClick();
      gsap.to(avatarPosRef.current, {
        x: -0.35,
        y: 0,
        z: -2.88,
        duration: 0.35,
        ease: 'power2.out',
      });
    }
  }, []);

  const openInteractable = useCallback(
    (id: OfficeInteractableId) => {
      const rig = propsRigRef.current;
      if (id === 'lamp') {
        const nextLamp = !lampOnRef.current;
        setLampOn(nextLamp);
        rig?.setLampOn(nextLamp);
        officeAudio.playSwitchClick();
        return;
      }

      if (id === 'chair') {
        toggleSitChair();
        return;
      }

      if (activeObjectRef.current !== null) return;

      const spec = INTERACTION_ZONES.find((z) => z.id === id);
      if (!spec) return;

      setActiveObject(id);
      inFocusTransitionRef.current = true;

      if (id === 'laptop') {
        rig?.setLaptopOpen(true);
        officeAudio.playLaptopOpen();
      } else if (id === 'phone') {
        rig?.setPhonePickedUp(true);
        officeAudio.playPhoneWake();
      } else if (id === 'resume') {
        rig?.renderBookSpreadTextures(
          0,
          latestDataRef.current.profile,
          latestDataRef.current.skills,
          latestDataRef.current.projects,
          latestDataRef.current.education,
          latestDataRef.current.achievements
        );
        setBookSpread(0);
        rig?.setBookOpen(true, 0);
        officeAudio.playPageTurn();
      } else if (id === 'monitors') {
        rig?.setMonitorsAwake(true);
        officeAudio.playLaptopOpen();
      } else if (id === 'bookshelf') {
        officeAudio.playPageTurn();
      } else if (id === 'photo') {
        officeAudio.playSwitchClick();
      }

      const cam = cameraRef.current;
      if (cam) {
        const dur = reducedMotionRef.current ? 0.01 : 0.78;
        gsap.to(cam.position, {
          x: spec.cameraPos.x,
          y: spec.cameraPos.y,
          z: spec.cameraPos.z,
          duration: dur,
          ease: 'power2.inOut',
        });
        gsap.to(camLookAtRef.current, {
          x: spec.cameraLookAt.x,
          y: spec.cameraLookAt.y,
          z: spec.cameraLookAt.z,
          duration: dur,
          ease: 'power2.inOut',
          onUpdate: () => cam.lookAt(camLookAtRef.current),
        });
      }
    },
    [toggleSitChair]
  );

  const closeInteractable = useCallback(() => {
    const prev = activeObjectRef.current;
    if (!prev) return;
    const rig = propsRigRef.current;

    if (prev === 'laptop') rig?.setLaptopOpen(false);
    else if (prev === 'phone') rig?.setPhonePickedUp(false);
    else if (prev === 'resume') rig?.setBookOpen(false, 0);
    else if (prev === 'monitors') rig?.setMonitorsAwake(false);

    setActiveObject(null);
    const cam = cameraRef.current;
    if (cam) {
      const p = avatarPosRef.current;
      const orb = cameraOrbitRef.current;
      const dist = 3.05;
      const tx = p.x + Math.sin(orb.azimuth) * Math.cos(orb.polar) * dist;
      const ty = 1.42 + Math.sin(orb.polar) * dist;
      const tz = p.z + Math.cos(orb.azimuth) * Math.cos(orb.polar) * dist;
      const dur = reducedMotionRef.current ? 0.01 : 0.65;

      gsap.to(cam.position, {
        x: Math.max(-4.1, Math.min(4.1, tx)),
        y: Math.max(0.85, Math.min(3.2, ty)),
        z: Math.max(-3.7, Math.min(3.7, tz)),
        duration: dur,
        ease: 'power2.out',
        onComplete: () => {
          inFocusTransitionRef.current = false;
        },
      });
    } else {
      inFocusTransitionRef.current = false;
    }
  }, []);

  const handleFlipBook = useCallback(
    (dir: 'next' | 'prev') => {
      const nextSpread = dir === 'next' ? Math.min(1, bookSpread + 1) : Math.max(0, bookSpread - 1);
      if (nextSpread === bookSpread) return;

      officeAudio.playPageTurn();
      const rig = propsRigRef.current;
      if (rig) {
        rig.animateBookPageFlip(dir, () => {
          setBookSpread(nextSpread);
          rig.renderBookSpreadTextures(
            nextSpread,
            latestDataRef.current.profile,
            latestDataRef.current.skills,
            latestDataRef.current.projects,
            latestDataRef.current.education,
            latestDataRef.current.achievements
          );
        });
      } else {
        setBookSpread(nextSpread);
      }
    },
    [bookSpread]
  );

  const handleJumpToStation = (id: Exclude<OfficeInteractableId, 'lamp' | 'chair'>) => {
    const spec = INTERACTION_ZONES.find((z) => z.id === id);
    if (!spec) return;
    if (isSittingRef.current) toggleSitChair(false);
    if (activeObjectRef.current) closeInteractable();

    const resolved = resolveOfficeCollision(spec.zoneCenter.clone());
    teleportTargetRef.current = resolved;
    window.setTimeout(() => {
      openInteractable(id);
    }, 340);
  };

  const handleResetCamera = () => {
    closeInteractable();
    if (isSittingRef.current) toggleSitChair(false);
    cameraOrbitRef.current = { azimuth: 0, polar: 0.34 };
    avatarPosRef.current.set(0, 0, 2.2);
    avatarYawRef.current = Math.PI;
    setCameraMode('walk');
  };

  // ===========================================================================
  // THREE.JS PHOTOREALISTIC PERSONAL OFFICE ENGINE
  // ===========================================================================
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    try {
      const test = document.createElement('canvas');
      const gl = test.getContext('webgl2') || test.getContext('webgl') || test.getContext('experimental-webgl');
      if (!gl) {
        setWebGLSupported(false);
        setIsLoading(false);
        return;
      }
    } catch {
      setWebGLSupported(false);
      setIsLoading(false);
      return;
    }

    let width = container.clientWidth || window.innerWidth;
    let height = container.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();
    const initNight = isNightRef.current;
    scene.background = new THREE.Color(initNight ? 0x0b1220 : 0xd5e3ef);
    scene.fog = new THREE.Fog(initNight ? 0x0b1220 : 0xd5e3ef, 11, 28);

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.08, 45);
    camera.position.set(0, 2.15, 5.1);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // Medium-Calibrated Day & Night Lighting Setup
    const hemiLight = new THREE.HemisphereLight(0xf6fbff, 0x7a5c40, initNight ? 0.42 : 0.78);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(
      initNight ? 0x8fb8ff : 0xfff4e0,
      initNight ? 0.38 : 1.55
    );
    sunLight.position.set(-2.5, 4.4, -7.2);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 1.0;
    sunLight.shadow.camera.far = 20.0;
    sunLight.shadow.camera.left = -5.5;
    sunLight.shadow.camera.right = 5.5;
    sunLight.shadow.camera.top = 5.0;
    sunLight.shadow.camera.bottom = -4.0;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.radius = 2.6;
    scene.add(sunLight);

    const interiorFill = new THREE.DirectionalLight(0xf4eee6, initNight ? 0.28 : 0.55);
    interiorFill.position.set(3.2, 3.0, 4.0);
    scene.add(interiorFill);

    const portalThresholdGlow = new THREE.PointLight(0xe11d48, 0.75, 4.2, 1.8);
    portalThresholdGlow.position.set(0, 1.4, 3.6);
    scene.add(portalThresholdGlow);

    sceneEnvRefs.current = { scene, hemi: hemiLight, sun: sunLight, fill: interiorFill };

    // Load Blender Personal Office & Extract Biological Plants + Sky Backdrop
    const plantMeshes: THREE.Object3D[] = [];
    const loadingManager = new THREE.LoadingManager();
    loadingManager.onProgress = (_url, loaded, total) => {
      setLoadingProgress(Math.min(100, Math.round((loaded / Math.max(1, total)) * 100)));
    };
    loadingManager.onLoad = () => {
      window.setTimeout(() => setIsLoading(false), 200);
    };

    const loader = new GLTFLoader(loadingManager);
    loader.load(
      '/models/personal-office.glb',
      (gltf) => {
        const office = gltf.scene;
        office.traverse((child) => {
          if (child.name.startsWith('BioFoliage_')) {
            plantMeshes.push(child);
          }
          if (child.name === 'ExteriorBackdrop' && (child as THREE.Mesh).isMesh) {
            const m = (child as THREE.Mesh).material as THREE.MeshStandardMaterial;
            sceneEnvRefs.current.skyMat = m;
            if (isNightRef.current) {
              m.color.setHex(0x0a1326);
              m.emissive.setHex(0x0b152c);
              m.emissiveIntensity = 0.42;
            }
          }

          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            const n = mesh.name;
            if (
              n.includes('Floor') ||
              n.includes('Rug') ||
              n.includes('Wall') ||
              n.includes('Desk_Top') ||
              n.includes('WorkstationDesk_Top') ||
              n.includes('Credenza')
            ) {
              mesh.receiveShadow = true;
            }
            if (
              n.includes('Mullion') ||
              n.includes('MainDesk') ||
              n.includes('ExecChair') ||
              n.includes('Plant') ||
              n.includes('Trophy') ||
              n.includes('Lamp') ||
              n.includes('Bookshelf_Side') ||
              n.includes('OutTree')
            ) {
              mesh.castShadow = true;
            }
          }
        });
        scene.add(office);
      },
      undefined,
      () => {
        setIsLoading(false);
      }
    );

    // Mount Interactive & Movable Props
    const propsRig = createOfficeInteractiveProps(
      latestDataRef.current.profile,
      latestDataRef.current.skills,
      latestDataRef.current.projects,
      latestDataRef.current.education,
      latestDataRef.current.achievements
    );
    propsRig.setNightLighting(initNight);
    propsRigRef.current = propsRig;
    scene.add(propsRig.group);

    // Sagar's New Blender Executive Avatar
    const avatarRig = createSagarHumanoid(loader, { castShadow: true });
    avatarRig.root.position.copy(avatarPosRef.current);
    avatarRig.root.rotation.y = avatarYawRef.current;
    scene.add(avatarRig.root);

    // =========================================================================
    // INPUTS: WALK, SIT [F], INTERACT [E], REARRANGE / MOVE OBJECTS [G]
    // =========================================================================
    const keysPressed: Record<string, boolean> = {};
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const hitArray = Array.from(propsRig.hitMeshes.keys());
    const movableArray = Array.from(propsRig.movableHitMeshes.keys());
    const deskDragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -DESK_SURFACE_BOUNDS.surfaceY);
    const deskIntersectPt = new THREE.Vector3();

    let isDraggingCamera = false;
    let activeDragPropId: MovablePropId | null = null;
    let dragDistance = 0;
    let prevPointerX = 0;
    let prevPointerY = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      keysPressed[e.code] = true;

      if (e.code === 'KeyE') {
        if (activeObjectRef.current) return;
        const near = findNearestZone(avatarPosRef.current);
        if (near) openInteractable(near.id);
      } else if (e.code === 'KeyF') {
        if (activeObjectRef.current) return;
        const nearChair =
          Math.hypot(avatarPosRef.current.x - -0.35, avatarPosRef.current.z - -2.55) <= 1.6;
        if (isSittingRef.current || nearChair) {
          toggleSitChair();
        }
      } else if (e.code === 'KeyG') {
        if (activeObjectRef.current === null) {
          setIsMoveMode((m) => !m);
        }
      } else if (e.code === 'Escape') {
        if (activeObjectRef.current) {
          closeInteractable();
        } else if (isMoveModeRef.current) {
          setIsMoveMode(false);
        } else {
          setIsPaused((p) => !p);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysPressed[e.code] = false;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.target !== renderer.domElement || activeObjectRef.current !== null || isPausedRef.current) return;

      // In Move Mode: pick up movable desk props first
      if (isMoveModeRef.current) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(movableArray, false);
        if (hits.length > 0) {
          const item = propsRig.movableHitMeshes.get(hits[0].object);
          if (item) {
            activeDragPropId = item.id;
            setDraggedItemName(item.label);
            propsRig.pickUpProp(item.id);
            renderer.domElement.style.cursor = 'grabbing';
            return;
          }
        }
      }

      isDraggingCamera = true;
      dragDistance = 0;
      prevPointerX = e.clientX;
      prevPointerY = e.clientY;
    };

    const onPointerMove = (e: PointerEvent) => {
      // Slide held prop along walnut desktop plane
      if (activeDragPropId) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);
        if (raycaster.ray.intersectPlane(deskDragPlane, deskIntersectPt)) {
          propsRig.movePropTo(activeDragPropId, deskIntersectPt.x, deskIntersectPt.z);
        }
        return;
      }

      if (isDraggingCamera && activeObjectRef.current === null && !isPausedRef.current) {
        const dx = e.clientX - prevPointerX;
        const dy = e.clientY - prevPointerY;
        dragDistance += Math.abs(dx) + Math.abs(dy);
        prevPointerX = e.clientX;
        prevPointerY = e.clientY;

        cameraOrbitRef.current.azimuth -= dx * 0.0055;
        cameraOrbitRef.current.polar = Math.max(
          0.12,
          Math.min(1.05, cameraOrbitRef.current.polar + dy * 0.0045)
        );
        return;
      }

      // Hover Label Feedback
      if (activeObjectRef.current === null && e.target === renderer.domElement) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);

        if (isMoveModeRef.current) {
          const mHits = raycaster.intersectObjects(movableArray, false);
          if (mHits.length > 0 && mHits[0].distance < 10) {
            const mItem = propsRig.movableHitMeshes.get(mHits[0].object);
            setHoveredLabel(mItem ? `[Drag] Move ${mItem.label} on desk` : null);
            renderer.domElement.style.cursor = 'grab';
            return;
          }
        }

        const hits = raycaster.intersectObjects(hitArray, false);
        if (hits.length > 0 && hits[0].distance < 10) {
          const hitId = propsRig.hitMeshes.get(hits[0].object);
          const spec = INTERACTION_ZONES.find((z) => z.id === hitId);
          setHoveredLabel(spec ? `[${spec.objectLabel}] Click to interact` : null);
          renderer.domElement.style.cursor = 'pointer';
        } else {
          setHoveredLabel(null);
          renderer.domElement.style.cursor = isDraggingCamera ? 'grabbing' : 'grab';
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (activeDragPropId) {
        propsRig.dropProp(activeDragPropId);
        activeDragPropId = null;
        setDraggedItemName(null);
        renderer.domElement.style.cursor = 'grab';
        return;
      }

      const wasClick = isDraggingCamera && dragDistance < 6;
      isDraggingCamera = false;
      if (wasClick && e.target === renderer.domElement && activeObjectRef.current === null && !isPausedRef.current && !isMoveModeRef.current) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(hitArray, false);
        if (hits.length > 0 && hits[0].distance < 10) {
          const hitId = propsRig.hitMeshes.get(hits[0].object);
          if (hitId) openInteractable(hitId);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      if (!container) return;
      width = container.clientWidth || window.innerWidth;
      height = container.clientHeight || window.innerHeight;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    };
    window.addEventListener('resize', onResize);

    // =========================================================================
    // MAIN 60 FPS PHYSICS, BIOLOGY, CHEMISTRY & CAMERA LOOP
    // =========================================================================
    const clock = new THREE.Clock();
    let animId = 0;
    let currentSpeed = 0;

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();

      // Update Chemistry (Hot Coffee Steam) & Biology (Plant Leaf Sway)
      if (!reducedMotionRef.current) {
        propsRig.updateScienceEffects(elapsed, plantMeshes);
      }

      if (!isPausedRef.current && activeObjectRef.current === null) {
        if (teleportTargetRef.current) {
          avatarPosRef.current.lerp(teleportTargetRef.current, 0.14);
          if (avatarPosRef.current.distanceTo(teleportTargetRef.current) < 0.08) {
            teleportTargetRef.current = null;
          }
        }

        let inX = 0;
        let inZ = 0;
        if (keysPressed['KeyW'] || keysPressed['ArrowUp']) inZ -= 1;
        if (keysPressed['KeyS'] || keysPressed['ArrowDown']) inZ += 1;
        if (keysPressed['KeyA'] || keysPressed['ArrowLeft']) inX -= 1;
        if (keysPressed['KeyD'] || keysPressed['ArrowRight']) inX += 1;

        if (Math.abs(joystickDeltaRef.current.x) > 0.08 || Math.abs(joystickDeltaRef.current.y) > 0.08) {
          inX += joystickDeltaRef.current.x;
          inZ += joystickDeltaRef.current.y;
        }

        const hasInput = Math.hypot(inX, inZ) > 0.05;

        // If seated & user presses movement keys, stand up automatically cleanly!
        if (hasInput && isSittingRef.current) {
          toggleSitChair(false);
        }

        const isSprinting = Boolean(keysPressed['ShiftLeft'] || keysPressed['ShiftRight']);
        const targetSpeed = hasInput && !isSittingRef.current ? (isSprinting ? 3.8 : 2.1) : 0;

        currentSpeed = THREE.MathUtils.lerp(currentSpeed, targetSpeed, 1 - Math.exp(-10 * dt));

        if (hasInput && !isSittingRef.current && !teleportTargetRef.current) {
          const norm = new THREE.Vector2(inX, inZ).normalize();
          const az = cameraOrbitRef.current.azimuth;
          const camForward = new THREE.Vector3(-Math.sin(az), 0, -Math.cos(az));
          const camRight = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az));

          const moveDir = new THREE.Vector3()
            .addScaledVector(camForward, -norm.y)
            .addScaledVector(camRight, norm.x)
            .normalize();

          const candidate = avatarPosRef.current.clone().addScaledVector(moveDir, currentSpeed * dt);
          const resolved = resolveOfficeCollision(candidate, 0.34);
          avatarPosRef.current.copy(resolved);

          const targetYaw = Math.atan2(moveDir.x, moveDir.z);
          let deltaYaw = targetYaw - avatarYawRef.current;
          while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;
          while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
          avatarYawRef.current += deltaYaw * Math.min(1, 10 * dt);
        }

        avatarRig.root.position.copy(avatarPosRef.current);
        avatarRig.root.rotation.y = avatarYawRef.current;

        updateHumanoidPose(avatarRig, {
          elapsed,
          speedNorm: Math.min(1, currentSpeed / 3.8),
          isRunning: isSprinting,
          isSitting: isSittingRef.current,
        });

        const near = findNearestZone(avatarPosRef.current);
        setNearbyZone(near);
      } else {
        updateHumanoidPose(avatarRig, {
          elapsed,
          speedNorm: 0,
          isRunning: false,
          isSitting: isSittingRef.current,
        });
      }

      // Camera Tracking
      if (!inFocusTransitionRef.current && activeObjectRef.current === null) {
        const orb = cameraOrbitRef.current;
        if (isMoveModeRef.current) {
          // Comfortable Desk Rearrange Angle framing all movable desk items
          camera.position.lerp(new THREE.Vector3(-0.35, 1.52, -0.58), 0.10);
          camLookAtRef.current.lerp(new THREE.Vector3(-0.35, 0.78, -1.65), 0.12);
          camera.lookAt(camLookAtRef.current);
        } else if (cameraModeRef.current === 'walk') {
          const dist = isSittingRef.current ? 2.45 : 3.05;
          const baseLookY = isSittingRef.current ? 1.05 : 1.32;
          const targetCamX = avatarPosRef.current.x + Math.sin(orb.azimuth) * Math.cos(orb.polar) * dist;
          const targetCamY = (isSittingRef.current ? 1.18 : 1.42) + Math.sin(orb.polar) * dist;
          const targetCamZ = avatarPosRef.current.z + Math.cos(orb.azimuth) * Math.cos(orb.polar) * dist;

          const clampedCam = new THREE.Vector3(
            Math.max(-4.1, Math.min(4.1, targetCamX)),
            Math.max(0.85, Math.min(3.2, targetCamY)),
            Math.max(-3.7, Math.min(3.7, targetCamZ))
          );
          camera.position.lerp(clampedCam, 0.12);
          camLookAtRef.current.lerp(
            new THREE.Vector3(avatarPosRef.current.x, baseLookY, avatarPosRef.current.z),
            0.14
          );
          camera.lookAt(camLookAtRef.current);
        } else {
          const ovX = Math.sin(orb.azimuth) * 4.2;
          const ovZ = Math.cos(orb.azimuth) * 4.2;
          camera.position.lerp(new THREE.Vector3(ovX, 3.15, ovZ), 0.08);
          camLookAtRef.current.lerp(new THREE.Vector3(0, 0.9, -0.4), 0.08);
          camera.lookAt(camLookAtRef.current);
        }
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(animId);
      officeAudio.stopAmbience();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('resize', onResize);
      propsRig.dispose();
      avatarRig.dispose();
      renderer.dispose();
      if (container && renderer.domElement && container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [openInteractable, closeInteractable, toggleSitChair]);

  return (
    <div className="relative w-screen h-screen overflow-hidden select-none font-sans">
      <div ref={mountRef} className="w-full h-full" />

      {/* LOADING SCREEN */}
      {isLoading && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#090b10] text-white">
          <div className="w-12 h-12 rounded-full border-2 border-rose-500 border-t-transparent animate-spin mb-5" />
          <h2 className="text-base sm:text-lg font-bold tracking-tight mb-1">
            Preparing Personal Office...
          </h2>
          <p className="text-xs font-mono text-stone-400 mb-5">
            Loading custom avatar, furniture & desk props
          </p>
          <div className="w-56 h-1.5 bg-stone-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-rose-500 transition-all duration-200"
              style={{ width: `${Math.max(10, loadingProgress)}%` }}
            />
          </div>
        </div>
      )}

      {/* TOP HUD BAR */}
      <header className="absolute top-0 left-0 right-0 p-3 sm:p-5 z-20 flex items-center justify-between gap-2 pointer-events-none">
        <button
          onClick={onBackToDashboard}
          className="pointer-events-auto flex items-center gap-2 px-3.5 py-2 rounded-xl bg-stone-900/85 hover:bg-stone-900 text-white border border-white/15 backdrop-blur-md text-xs font-mono font-semibold shadow-lg transition-all cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 text-rose-400" />
          <span>Back to Dashboard</span>
        </button>

        {/* Station Waypoints */}
        <nav className="hidden xl:flex items-center gap-1 p-1 rounded-full bg-stone-900/80 border border-white/15 backdrop-blur-md shadow-lg pointer-events-auto">
          {WAYPOINTS.map((wp) => {
            const Icon = wp.icon;
            const active = nearbyZone?.id === wp.id || activeObject === wp.id;
            return (
              <button
                key={wp.id}
                onClick={() => handleJumpToStation(wp.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                  active ? 'bg-rose-600 text-white shadow-sm' : 'text-stone-200 hover:text-white hover:bg-white/10'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{wp.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right HUD Controls: Day/Night, Sit, Move Objects, Reset, Audio, Camera, Help */}
        <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2 pointer-events-auto">
          {/* Day / Night Mode Toggle */}
          <button
            onClick={toggleTheme}
            title={isNight ? 'Switch to Daytime Natural Sunlight' : 'Switch to Calm Night Office'}
            className="px-2.5 py-2 rounded-xl bg-stone-900/85 hover:bg-stone-900 text-stone-200 border border-white/15 backdrop-blur-md shadow-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer"
          >
            {isNight ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden sm:inline">Day</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-sky-400" />
                <span className="hidden sm:inline">Night</span>
              </>
            )}
          </button>

          {/* Sit / Stand Executive Chair Toggle */}
          <button
            onClick={() => toggleSitChair()}
            title="Sit in Executive Leather Chair [F]"
            className={`px-2.5 py-2 rounded-xl border backdrop-blur-md shadow-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-all ${
              isSitting
                ? 'bg-amber-600 text-white border-amber-400'
                : 'bg-stone-900/85 hover:bg-stone-900 text-stone-200 border-white/15'
            }`}
          >
            <Armchair className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isSitting ? 'Stand Up' : 'Sit'}</span>
          </button>

          {/* Move / Rearrange Objects Mode */}
          <button
            onClick={() => setIsMoveMode((m) => !m)}
            title="Pick Up & Rearrange Desk Items Here & There [G]"
            className={`px-2.5 py-2 rounded-xl border backdrop-blur-md shadow-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-all ${
              isMoveMode
                ? 'bg-rose-600 text-white border-rose-400'
                : 'bg-stone-900/85 hover:bg-stone-900 text-stone-200 border-white/15'
            }`}
          >
            <Hand className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isMoveMode ? 'Done Moving' : 'Move Items'}</span>
          </button>

          {isMoveMode && (
            <button
              onClick={() => propsRigRef.current?.resetAllProps()}
              title="Reset Desk Arrangement"
              className="px-2.5 py-2 rounded-xl bg-stone-900/90 hover:bg-stone-800 text-amber-300 border border-amber-500/40 backdrop-blur-md shadow-lg text-xs font-mono flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reset Desk</span>
            </button>
          )}

          <button
            onClick={handleToggleSound}
            title={soundOn ? 'Mute Audio' : 'Enable Office Audio'}
            className="p-2 rounded-xl bg-stone-900/85 hover:bg-stone-900 text-stone-200 border border-white/15 backdrop-blur-md shadow-lg cursor-pointer"
          >
            {soundOn ? <Volume2 className="w-4 h-4 text-emerald-400" /> : <VolumeX className="w-4 h-4 text-stone-400" />}
          </button>

          <button
            onClick={() => setCameraMode((m) => (m === 'walk' ? 'overview' : 'walk'))}
            title="Switch Walk vs Overview Mode"
            className="px-2.5 py-2 rounded-xl bg-stone-900/85 hover:bg-stone-900 text-stone-200 border border-white/15 backdrop-blur-md shadow-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer"
          >
            {cameraMode === 'walk' ? <Footprints className="w-3.5 h-3.5 text-amber-400" /> : <Eye className="w-3.5 h-3.5 text-sky-400" />}
            <span className="hidden md:inline">{cameraMode === 'walk' ? 'Walk' : 'Overview'}</span>
          </button>

          <button
            onClick={handleResetCamera}
            title="Reset Avatar & Camera"
            className="p-2 rounded-xl bg-stone-900/85 hover:bg-stone-900 text-stone-200 border border-white/15 backdrop-blur-md shadow-lg cursor-pointer"
          >
            <RotateCcw className="w-4 h-4 text-stone-300" />
          </button>

          <button
            onClick={() => setIsPaused(true)}
            title="Controls & Pause [ESC]"
            className="p-2 rounded-xl bg-stone-900/85 hover:bg-stone-900 text-stone-200 border border-white/15 backdrop-blur-md shadow-lg cursor-pointer"
          >
            <HelpCircle className="w-4 h-4 text-stone-300" />
          </button>
        </div>
      </header>

      {/* ACTIVE MOVE MODE BANNER */}
      {isMoveMode && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 px-4 py-1.5 rounded-full bg-rose-600/95 text-white text-xs font-mono shadow-lg pointer-events-none">
          {draggedItemName
            ? `Moving ${draggedItemName} — Release to place on desk`
            : 'Rearrange Desk Mode: Drag Laptop, Mug, Phone, Resume Book, Pen Cup, or Plant'}
        </div>
      )}

      {/* MINIMAL INTERACTION HINT */}
      {(nearbyZone || hoveredLabel) && activeObject === null && !isPaused && !isMoveMode && (
        <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-30 pointer-events-auto">
          <button
            onClick={() => nearbyZone && openInteractable(nearbyZone.id)}
            className="flex items-center gap-2.5 px-4 py-2 rounded-xl bg-stone-950/90 hover:bg-stone-900 border border-white/20 backdrop-blur-md text-white shadow-xl text-xs font-mono cursor-pointer transition-all"
          >
            <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-bold text-[10px]">
              {nearbyZone?.id === 'chair' ? 'F' : 'E'}
            </span>
            <span>
              {nearbyZone
                ? nearbyZone.id === 'chair' && isSitting
                  ? '[Executive Chair] Press F or WASD to Stand Up'
                  : `[${nearbyZone.objectLabel}] ${nearbyZone.hintAction}`
                : hoveredLabel}
            </span>
          </button>
        </div>
      )}

      {/* MOBILE TOUCH CONTROLS */}
      {activeObject === null && !isPaused && !isMoveMode && (
        <div className="md:hidden absolute bottom-6 left-4 right-4 z-20 flex items-end justify-between pointer-events-none">
          <div className="pointer-events-auto grid grid-cols-3 gap-1 w-28 bg-stone-950/75 p-1.5 rounded-2xl border border-white/15 backdrop-blur-md">
            <div />
            <button
              onTouchStart={() => (joystickDeltaRef.current = { x: 0, y: -1 })}
              onTouchEnd={() => (joystickDeltaRef.current = { x: 0, y: 0 })}
              className="h-8 rounded-lg bg-white/10 active:bg-rose-600 text-white text-xs font-bold"
            >
              ▲
            </button>
            <div />
            <button
              onTouchStart={() => (joystickDeltaRef.current = { x: -1, y: 0 })}
              onTouchEnd={() => (joystickDeltaRef.current = { x: 0, y: 0 })}
              className="h-8 rounded-lg bg-white/10 active:bg-rose-600 text-white text-xs font-bold"
            >
              ◀
            </button>
            <div className="h-8 rounded-lg bg-white/5" />
            <button
              onTouchStart={() => (joystickDeltaRef.current = { x: 1, y: 0 })}
              onTouchEnd={() => (joystickDeltaRef.current = { x: 0, y: 0 })}
              className="h-8 rounded-lg bg-white/10 active:bg-rose-600 text-white text-xs font-bold"
            >
              ▶
            </button>
            <div />
            <button
              onTouchStart={() => (joystickDeltaRef.current = { x: 0, y: 1 })}
              onTouchEnd={() => (joystickDeltaRef.current = { x: 0, y: 0 })}
              className="h-8 rounded-lg bg-white/10 active:bg-rose-600 text-white text-xs font-bold"
            >
              ▼
            </button>
            <div />
          </div>

          {nearbyZone && (
            <button
              onClick={() => openInteractable(nearbyZone.id)}
              className="pointer-events-auto px-4 py-3 rounded-2xl bg-rose-600 text-white font-bold text-xs shadow-xl"
            >
              {nearbyZone.id === 'chair' ? (isSitting ? 'Stand Up' : 'Sit') : `Inspect ${nearbyZone.objectLabel}`}
            </button>
          )}
        </div>
      )}

      {/* DESKTOP BOTTOM WHISPER */}
      {activeObject === null && !isPaused && (
        <div className="hidden md:flex items-center gap-3 absolute bottom-4 left-5 z-20 px-3 py-1.5 rounded-xl bg-stone-950/75 border border-white/10 backdrop-blur-md text-[11px] font-mono text-stone-300 pointer-events-none">
          <span>WASD Move</span>
          <span className="text-stone-600">·</span>
          <span>Shift Run</span>
          <span className="text-stone-600">·</span>
          <span>F Sit</span>
          <span className="text-stone-600">·</span>
          <span>G Move Items</span>
          <span className="text-stone-600">·</span>
          <span>E / Click Open</span>
        </div>
      )}

      {/* PHYSICAL OBJECT OVERLAYS */}
      <StationScreens
        activeObject={activeObject}
        profile={profile}
        skills={skills}
        projects={projects}
        education={education}
        achievements={achievements}
        bookSpread={bookSpread}
        onFlipBook={handleFlipBook}
        onClose={closeInteractable}
      />

      {/* PAUSE & HELP OVERLAY */}
      {isPaused && (
        <div className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-md">
          <div className="w-full max-w-md p-6 rounded-3xl bg-stone-900 border border-white/15 shadow-2xl text-stone-100 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Pause className="w-4 h-4 text-rose-400" />
                <h3 className="text-base font-bold">Office Guide & Controls</h3>
              </div>
              <button onClick={() => setIsPaused(false)} className="text-xs font-mono text-stone-400 hover:text-white cursor-pointer">
                Resume [ESC]
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between p-2 rounded-xl bg-white/[0.03]">
                <span className="font-mono text-stone-400">W A S D / Arrows</span>
                <span className="font-semibold">Walk cleanly around office</span>
              </div>
              <div className="flex justify-between p-2 rounded-xl bg-white/[0.03]">
                <span className="font-mono text-stone-400">F or Click Chair</span>
                <span className="font-semibold">Sit / Stand at Executive Desk</span>
              </div>
              <div className="flex justify-between p-2 rounded-xl bg-white/[0.03]">
                <span className="font-mono text-stone-400">G or Move Items</span>
                <span className="font-semibold">Rearrange objects on desk</span>
              </div>
              <div className="flex justify-between p-2 rounded-xl bg-white/[0.03]">
                <span className="font-mono text-stone-400">E or Click Object</span>
                <span className="font-semibold">Open Laptop, Phone, Book...</span>
              </div>
              <div className="flex justify-between p-2 rounded-xl bg-white/[0.03]">
                <span className="font-mono text-stone-400">Day / Night Button</span>
                <span className="font-semibold">Toggle Sunlight ↔ Warm Night</span>
              </div>
            </div>

            <div className="pt-2 flex flex-col gap-2">
              <button
                onClick={() => setIsPaused(false)}
                className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
              >
                Continue Exploring
              </button>
              <button
                onClick={onBackToDashboard}
                className="w-full py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-stone-300 text-xs font-mono cursor-pointer"
              >
                Return to Standard Dashboard
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WEBGL FALLBACK */}
      {!webGLSupported && (
        <div className="absolute inset-0 z-50 flex items-center justify-center p-6 bg-stone-950 text-white">
          <div className="max-w-md p-6 rounded-2xl bg-stone-900 border border-rose-500/40 text-center space-y-4">
            <Compass className="w-8 h-8 text-rose-400 mx-auto" />
            <h3 className="text-lg font-bold">3D Office Requires Hardware Acceleration</h3>
            <p className="text-xs text-stone-300">
              Return to the standard portfolio dashboard to view all projects, analytics work, and CV.
            </p>
            <button onClick={onBackToDashboard} className="px-5 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-mono font-bold cursor-pointer">
              Back to Dashboard
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default OfficeWorldView;
