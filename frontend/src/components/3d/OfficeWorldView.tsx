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
  Settings,
  Waves,
  Car,
  X,
  Send,
  CheckCircle2,
} from 'lucide-react';
import { Profile, Skill, Project, Education, Achievement } from '../../types';
import { useTheme } from '../../context/ThemeContext';
import { api } from '../../services/api';
import { SoundButton } from '../BackgroundMusic';
import { createSagarHumanoid, updateHumanoidPose } from './AvatarBuilder';
import {
  INTERACTION_ZONES,
  DESK_SURFACE_BOUNDS,
  EXECUTIVE_CHAIR_SIT_POS,
  INITIAL_CAR_POS,
  INITIAL_CAR_HEADING,
  OfficeInteractableId,
  MovablePropId,
  InteractiveZoneSpec,
  findNearestZone,
  resolveOfficeCollision,
  resolveCarCollision,
} from './interactionSystem';
import { createOfficeInteractiveProps, InteractivePropsRig } from './officeProps';
import { officeAudio } from './officeAudio';

interface OfficeWorldViewProps {
  profile: Profile;
  skills: Skill[];
  projects: Project[];
  education: Education[];
  achievements: Achievement[];
  onBackToDashboard: () => void;
}

type PrimaryStationId = Exclude<OfficeInteractableId, 'lamp' | 'chair'>;

const WAYPOINTS: { id: PrimaryStationId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'laptop', label: 'Projects', icon: Laptop },
  { id: 'phone', label: 'Contact', icon: Smartphone },
  { id: 'resume', label: 'CV Book', icon: BookOpen },
  { id: 'monitors', label: 'Analytics', icon: Monitor },
  { id: 'bookshelf', label: 'Credentials', icon: GraduationCap },
  { id: 'photo', label: 'About Me', icon: ImageIcon },
  { id: 'backdoor', label: 'Sea Deck', icon: Waves },
  { id: 'car', label: 'Drive Car', icon: Car },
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

  // Clean Interactive States
  const [nearbyZone, setNearbyZone] = useState<InteractiveZoneSpec | null>(null);
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);
  const [activeObject, setActiveObject] = useState<PrimaryStationId | null>(null);
  const [lampOn, setLampOn] = useState(true);
  const [soundOn, setSoundOn] = useState(false);
  const [cameraMode, setCameraMode] = useState<'walk' | 'overview'>('walk');
  const [isSitting, setIsSitting] = useState(false);
  const [isDriving, setIsDriving] = useState(false);
  const [backDoorOpen, setBackDoorOpen] = useState(false);
  const [isMoveMode, setIsMoveMode] = useState(false);
  const [draggedItemName, setDraggedItemName] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [carSpeedDisplay, setCarSpeedDisplay] = useState(0);

  // Compact Quick Message Composer (opens ONLY when clicking "Write Direct Message" on the 3D Smartphone!)
  const [showMsgComposer, setShowMsgComposer] = useState(false);
  const [msgForm, setMsgForm] = useState({ name: '', email: '', message: '' });
  const [msgSending, setMsgSending] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Refs synced cleanly into 60 FPS RAF loop
  const activeObjectRef = useRef<PrimaryStationId | null>(null);
  activeObjectRef.current = activeObject;
  const cameraModeRef = useRef<'walk' | 'overview'>('walk');
  cameraModeRef.current = cameraMode;
  const isPausedRef = useRef(false);
  isPausedRef.current = isPaused;
  const isSittingRef = useRef(false);
  isSittingRef.current = isSitting;
  const isDrivingRef = useRef(false);
  isDrivingRef.current = isDriving;
  const backDoorOpenRef = useRef(false);
  backDoorOpenRef.current = backDoorOpen;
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
  const cameraOrbitRef = useRef({ azimuth: 0, polar: 0.34, distance: 3.15 });
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const camLookAtRef = useRef(new THREE.Vector3(0, 1.35, -1.65));
  const propsRigRef = useRef<InteractivePropsRig | null>(null);
  const inFocusTransitionRef = useRef(false);
  const joystickDeltaRef = useRef({ x: 0, y: 0 });
  const teleportTargetRef = useRef<THREE.Vector3 | null>(null);
  const reachPulseRef = useRef(0);

  // Door & Car Three.js refs
  const backDoorNodesRef = useRef<{ left?: THREE.Object3D; right?: THREE.Object3D }>({});
  const carStateRef = useRef({
    pos: INITIAL_CAR_POS.clone(),
    heading: INITIAL_CAR_HEADING,
    speed: 0,
    steer: 0,
    wheelSpin: 0,
    group: null as THREE.Group | null,
    chassisTiltGroup: null as THREE.Object3D | null,
    wheels: {} as {
      fl?: THREE.Object3D;
      fr?: THREE.Object3D;
      rl?: THREE.Object3D;
      rr?: THREE.Object3D;
      spinFL?: THREE.Object3D;
      spinFR?: THREE.Object3D;
      spinRL?: THREE.Object3D;
      spinRR?: THREE.Object3D;
      steeringWheel?: THREE.Object3D;
      headlightMats: THREE.MeshStandardMaterial[];
    },
  });

  const sceneEnvRefs = useRef<{
    scene?: THREE.Scene;
    hemi?: THREE.HemisphereLight;
    sun?: THREE.DirectionalLight;
    fill?: THREE.DirectionalLight;
    oceanMat?: THREE.MeshStandardMaterial;
    foamMat?: THREE.MeshBasicMaterial;
  }>({});

  const latestDataRef = useRef({ profile, skills, projects, education, achievements });
  latestDataRef.current = { profile, skills, projects, education, achievements };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (mq?.matches) setReducedMotion(true);
  }, []);

  const showNotice = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  // Day / Night Coastal Ocean Atmosphere Sync
  const applyDayNightAtmosphere = useCallback((nightMode: boolean) => {
    const refs = sceneEnvRefs.current;
    if (refs.scene) {
      const targetBg = new THREE.Color(nightMode ? 0x07101f : 0xcce2f4);
      refs.scene.background = targetBg;
      if (refs.scene.fog instanceof THREE.Fog) {
        refs.scene.fog.color.copy(targetBg);
      }
    }
    if (refs.hemi) {
      gsap.to(refs.hemi, { intensity: nightMode ? 0.44 : 0.82, duration: 0.55 });
    }
    if (refs.sun) {
      gsap.to(refs.sun, { intensity: nightMode ? 0.42 : 1.55, duration: 0.55 });
      refs.sun.color.setHex(nightMode ? 0x9fc2ff : 0xfff3de);
    }
    if (refs.fill) {
      gsap.to(refs.fill, { intensity: nightMode ? 0.30 : 0.52, duration: 0.55 });
    }
    if (refs.oceanMat) {
      refs.oceanMat.color.setHex(nightMode ? 0x061b33 : 0x0d72a8);
      refs.oceanMat.emissive.setHex(nightMode ? 0x041224 : 0x063854);
      refs.oceanMat.emissiveIntensity = nightMode ? 0.28 : 0.16;
    }
    if (refs.foamMat) {
      refs.foamMat.opacity = nightMode ? 0.24 : 0.46;
    }
    carStateRef.current.wheels.headlightMats?.forEach((hm) => {
      hm.emissiveIntensity = nightMode ? 4.8 : 1.4;
    });
    propsRigRef.current?.setNightLighting(nightMode);
  }, []);

  useEffect(() => {
    applyDayNightAtmosphere(isNight);
  }, [isNight, applyDayNightAtmosphere]);

  const handleToggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    officeAudio.setEnabled(next);
  };

  // Toggle Sliding Sea Terrace Glass Door smoothly
  const toggleBackSeaDoor = useCallback((forceOpen?: boolean) => {
    const next = forceOpen !== undefined ? forceOpen : !backDoorOpenRef.current;
    setBackDoorOpen(next);
    backDoorOpenRef.current = next;
    reachPulseRef.current = 1.0;
    officeAudio.playSwitchClick();
    const { left, right } = backDoorNodesRef.current;
    if (left) {
      gsap.to(left.position, { x: next ? -1.14 : 0, duration: 0.72, ease: 'power2.inOut' });
    }
    if (right) {
      gsap.to(right.position, { x: next ? 1.14 : 0, duration: 0.72, ease: 'power2.inOut' });
    }
    showNotice(next ? 'Sea Terrace Door Opened — Walk outside to the ocean' : 'Sea Terrace Door Closed');
  }, [showNotice]);

  // Toggle Executive Armchair Sit / Stand (zero backrest/desk clipping!)
  const toggleSitChair = useCallback((forceSit?: boolean) => {
    if (isDrivingRef.current) return;
    const wantSit = forceSit !== undefined ? forceSit : !isSittingRef.current;
    reachPulseRef.current = 0.7;
    if (wantSit) {
      teleportTargetRef.current = null;
      setIsSitting(true);
      isSittingRef.current = true;
      officeAudio.playWoodDrop();

      gsap.to(avatarPosRef.current, {
        x: EXECUTIVE_CHAIR_SIT_POS.x,
        y: EXECUTIVE_CHAIR_SIT_POS.y,
        z: EXECUTIVE_CHAIR_SIT_POS.z,
        duration: 0.45,
        ease: 'power2.out',
      });
      avatarYawRef.current = 0; // Face +Z across main walnut desk cleanly
      cameraOrbitRef.current = { azimuth: 0.42, polar: 0.24, distance: 2.55 };
    } else {
      setIsSitting(false);
      isSittingRef.current = false;
      officeAudio.playSwitchClick();
      gsap.to(avatarPosRef.current, {
        x: -0.35,
        y: 0,
        z: -2.92,
        duration: 0.35,
        ease: 'power2.out',
      });
    }
  }, []);

  // Toggle Car Driving Mode (Enter Driver Seat / Park & Exit cleanly beside door)
  const toggleDriveCar = useCallback(
    (forceDrive?: boolean) => {
      const wantDrive = forceDrive !== undefined ? forceDrive : !isDrivingRef.current;
      reachPulseRef.current = 0.9;
      if (wantDrive) {
        if (isSittingRef.current) toggleSitChair(false);
        teleportTargetRef.current = null;
        setActiveObject(null);
        setShowMsgComposer(false);
        setIsMoveMode(false);
        setSettingsOpen(false);
        setIsDriving(true);
        isDrivingRef.current = true;
        officeAudio.playSwitchClick();
        cameraOrbitRef.current = {
          azimuth: carStateRef.current.heading + Math.PI,
          polar: 0.28,
          distance: 5.4,
        };
        showNotice('Driving GT Coupe — W/S Throttle · A/D Steer · E/F Exit');
      } else {
        setIsDriving(false);
        isDrivingRef.current = false;
        carStateRef.current.speed = 0;
        setCarSpeedDisplay(0);
        const h = carStateRef.current.heading;
        const exitOffset = new THREE.Vector3(-1.62 * Math.cos(h), 0, -1.62 * Math.sin(h));
        const exitWorld = carStateRef.current.pos.clone().add(exitOffset);
        const safeExit = resolveOfficeCollision(exitWorld, {
          radius: 0.34,
          backDoorOpen: backDoorOpenRef.current,
          carPos: carStateRef.current.pos,
          carHeading: h,
        });
        avatarPosRef.current.copy(safeExit);
        avatarYawRef.current = h;
        cameraOrbitRef.current = { azimuth: h + Math.PI * 0.75, polar: 0.32, distance: 3.2 };
        officeAudio.playWoodDrop();
        showNotice('Car Parked');
      }
    },
    [toggleSitChair, showNotice]
  );

  const openInteractable = useCallback(
    (id: OfficeInteractableId) => {
      const rig = propsRigRef.current;
      if (id === 'lamp') {
        const nextLamp = !lampOnRef.current;
        setLampOn(nextLamp);
        rig?.setLampOn(nextLamp);
        reachPulseRef.current = 0.85;
        officeAudio.playSwitchClick();
        return;
      }
      if (id === 'chair') {
        toggleSitChair();
        return;
      }
      if (id === 'backdoor') {
        toggleBackSeaDoor();
        return;
      }
      if (id === 'car') {
        toggleDriveCar();
        return;
      }

      if (activeObjectRef.current !== null) return;
      const spec = INTERACTION_ZONES.find((z) => z.id === id);
      if (!spec) return;

      setSettingsOpen(false);
      setActiveObject(id);
      inFocusTransitionRef.current = true;
      reachPulseRef.current = 1.0;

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
        const dur = reducedMotionRef.current ? 0.01 : 0.72;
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
    [toggleSitChair, toggleBackSeaDoor, toggleDriveCar]
  );

  const closeInteractable = useCallback(() => {
    const prev = activeObjectRef.current;
    if (!prev) return;
    const rig = propsRigRef.current;
    setShowMsgComposer(false);

    if (prev === 'laptop') rig?.setLaptopOpen(false);
    else if (prev === 'phone') rig?.setPhonePickedUp(false);
    else if (prev === 'resume') rig?.setBookOpen(false, 0);
    else if (prev === 'monitors') rig?.setMonitorsAwake(false);

    setActiveObject(null);
    const cam = cameraRef.current;
    if (cam) {
      const p = avatarPosRef.current;
      const orb = cameraOrbitRef.current;
      const dist = orb.distance;
      const tx = p.x + Math.sin(orb.azimuth) * Math.cos(orb.polar) * dist;
      const ty = 1.42 + Math.sin(orb.polar) * dist;
      const tz = p.z + Math.cos(orb.azimuth) * Math.cos(orb.polar) * dist;
      const dur = reducedMotionRef.current ? 0.01 : 0.60;

      gsap.to(cam.position, {
        x: tx,
        y: Math.max(0.85, Math.min(8.5, ty)),
        z: tz,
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

  const handleJumpToStation = (id: PrimaryStationId) => {
    setSettingsOpen(false);
    if (isDrivingRef.current && id !== 'car') {
      toggleDriveCar(false);
    }
    if (isSittingRef.current) toggleSitChair(false);
    if (activeObjectRef.current) closeInteractable();

    if (id === 'backdoor') {
      toggleBackSeaDoor(true);
      const seaSpot = resolveOfficeCollision(new THREE.Vector3(0, 0, -6.2), {
        radius: 0.34,
        backDoorOpen: true,
        carPos: carStateRef.current.pos,
        carHeading: carStateRef.current.heading,
      });
      teleportTargetRef.current = seaSpot;
      avatarYawRef.current = Math.PI; // Look straight toward the ocean horizon
      cameraOrbitRef.current = { azimuth: 0, polar: 0.25, distance: 3.2 };
      return;
    }

    if (id === 'car') {
      toggleDriveCar(true);
      return;
    }

    const spec = INTERACTION_ZONES.find((z) => z.id === id);
    if (!spec) return;
    const resolved = resolveOfficeCollision(spec.zoneCenter.clone(), {
      radius: 0.34,
      backDoorOpen: backDoorOpenRef.current,
      carPos: carStateRef.current.pos,
      carHeading: carStateRef.current.heading,
    });
    teleportTargetRef.current = resolved;
    window.setTimeout(() => openInteractable(id), 340);
  };

  const handleResetWorld = () => {
    setSettingsOpen(false);
    closeInteractable();
    if (isSittingRef.current) toggleSitChair(false);
    if (isDrivingRef.current) setIsDriving(false);
    isDrivingRef.current = false;
    carStateRef.current.pos.copy(INITIAL_CAR_POS);
    carStateRef.current.heading = INITIAL_CAR_HEADING;
    carStateRef.current.speed = 0;
    carStateRef.current.steer = 0;
    if (carStateRef.current.group) {
      carStateRef.current.group.position.copy(INITIAL_CAR_POS);
      carStateRef.current.group.rotation.y = INITIAL_CAR_HEADING;
    }
    setCarSpeedDisplay(0);
    cameraOrbitRef.current = { azimuth: 0, polar: 0.34, distance: 3.15 };
    avatarPosRef.current.set(0, 0, 2.2);
    avatarYawRef.current = Math.PI;
    setCameraMode('walk');
    showNotice('Position Reset');
  };

  const handleQuickMessageSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgForm.name.trim() || !msgForm.email.trim() || !msgForm.message.trim()) return;
    setMsgSending(true);
    try {
      await api.sendMessage({
        name: msgForm.name.trim(),
        email: msgForm.email.trim(),
        subject: 'Inquiry via 3D Office Smartphone',
        message: msgForm.message.trim(),
      });
      propsRigRef.current?.refreshPhoneSentBanner('Message Sent ✓');
      setShowMsgComposer(false);
      setMsgForm({ name: '', email: '', message: '' });
      showNotice('Direct message sent to Sagar!');
    } catch {
      showNotice('Could not send right now — please retry or use Email card');
    } finally {
      setMsgSending(false);
    }
  };

  // ===========================================================================
  // THREE.JS COASTAL ESTATE, REAL OCEAN WAVES, CAR PHYSICS & 3D DIEGETIC WORLD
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
    const bgHex = initNight ? 0x07101f : 0xcce2f4;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 24, 110);

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.08, 165);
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

    // Medium Balanced Day / Night Lighting
    const hemiLight = new THREE.HemisphereLight(0xf6fbff, 0x5c4f41, initNight ? 0.44 : 0.82);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(initNight ? 0x9fc2ff : 0xfff3de, initNight ? 0.42 : 1.55);
    sunLight.position.set(-8.0, 12.0, -14.0);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 1.0;
    sunLight.shadow.camera.far = 42.0;
    sunLight.shadow.camera.left = -12.0;
    sunLight.shadow.camera.right = 12.0;
    sunLight.shadow.camera.top = 12.0;
    sunLight.shadow.camera.bottom = -12.0;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.radius = 2.4;
    scene.add(sunLight);

    const interiorFill = new THREE.DirectionalLight(0xf4eee6, initNight ? 0.30 : 0.52);
    interiorFill.position.set(5.5, 4.5, 6.5);
    scene.add(interiorFill);

    // Real-Time Animated Coastal Sea Ocean Plane Outside the Back Door (Z: -9.6 .. -115)
    const oceanGeo = new THREE.PlaneGeometry(144, 104, 54, 38);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanBaseY = new Float32Array(oceanGeo.attributes.position.count);
    for (let i = 0; i < oceanBaseY.length; i++) {
      oceanBaseY[i] = oceanGeo.attributes.position.getY(i);
    }
    const oceanMat = new THREE.MeshStandardMaterial({
      color: initNight ? 0x061b33 : 0x0d72a8,
      emissive: initNight ? 0x041224 : 0x063854,
      emissiveIntensity: initNight ? 0.28 : 0.16,
      roughness: 0.16,
      metalness: 0.42,
      flatShading: false,
    });
    const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    oceanMesh.position.set(0, -0.52, -62.0);
    oceanMesh.receiveShadow = true;
    scene.add(oceanMesh);

    // Shoreline Foam Break Strip
    const foamGeo = new THREE.PlaneGeometry(136, 1.35);
    foamGeo.rotateX(-Math.PI / 2);
    const foamMat = new THREE.MeshBasicMaterial({
      color: 0xeaf6ff,
      transparent: true,
      opacity: initNight ? 0.24 : 0.46,
    });
    const foamMesh = new THREE.Mesh(foamGeo, foamMat);
    foamMesh.position.set(0, -0.44, -10.8);
    scene.add(foamMesh);

    sceneEnvRefs.current = { scene, hemi: hemiLight, sun: sunLight, fill: interiorFill, oceanMat, foamMat };

    // Mount Diegetic Interactive 3D Props Rig first so async/cached GLB loaders bind safely
    const propsRig = createOfficeInteractiveProps(
      latestDataRef.current.profile,
      latestDataRef.current.skills,
      latestDataRef.current.projects,
      latestDataRef.current.education,
      latestDataRef.current.achievements,
      {
        onCloseObject: () => closeInteractable(),
        onOpenMessageComposer: () => setShowMsgComposer(true),
        onNotifyToast: (msg) => showNotice(msg),
      }
    );
    propsRig.setNightLighting(initNight);
    propsRigRef.current = propsRig;
    scene.add(propsRig.group);

    // Loading Pipeline
    const plantMeshes: THREE.Object3D[] = [];
    const doorInteractiveMeshes: THREE.Object3D[] = [];
    const carInteractiveMeshes: THREE.Object3D[] = [];

    const loadingManager = new THREE.LoadingManager();
    loadingManager.onProgress = (_url, loaded, total) => {
      setLoadingProgress(Math.min(100, Math.round((loaded / Math.max(1, total)) * 100)));
    };
    loadingManager.onLoad = () => {
      window.setTimeout(() => setIsLoading(false), 180);
    };

    const loader = new GLTFLoader(loadingManager);

    // Load Upgraded Blender Coastal Villa & Office (`personal-office.glb`)
    loader.load(
      '/models/personal-office.glb',
      (gltf) => {
        const office = gltf.scene;
        office.traverse((child) => {
          if (child.name.startsWith('BioFoliage_')) {
            plantMeshes.push(child);
          }
          if (child.name === 'BackSeaDoor_L') backDoorNodesRef.current.left = child;
          if (child.name === 'BackSeaDoor_R') backDoorNodesRef.current.right = child;
          if (child.name.startsWith('BackSeaDoor_L_') || child.name.startsWith('BackSeaDoor_R_')) {
            doorInteractiveMeshes.push(child);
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
              n.includes('Credenza') ||
              n.includes('SeaDeck') ||
              n.includes('Driveway') ||
              n.includes('CoastalRoad') ||
              n.includes('CoastalLawn') ||
              n.includes('FrontWalkway')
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
              n.includes('CoastTree') ||
              n.includes('VillaCorner') ||
              n.includes('FrontCanopy')
            ) {
              mesh.castShadow = true;
            }
          }
        });
        doorInteractiveMeshes.forEach((m) => propsRig.hitMeshes.set(m, 'backdoor'));
        scene.add(office);
      },
      undefined,
      () => setIsLoading(false)
    );

    // Load Sculpted Drivable Luxury Sports Coupe (`luxury-car.glb`)
    const carRootGroup = new THREE.Group();
    carRootGroup.position.copy(INITIAL_CAR_POS);
    carRootGroup.rotation.y = INITIAL_CAR_HEADING;
    carStateRef.current.group = carRootGroup;
    scene.add(carRootGroup);

    const carChassisTiltGroup = new THREE.Group();
    carRootGroup.add(carChassisTiltGroup);
    carStateRef.current.chassisTiltGroup = carChassisTiltGroup;

    loader.load(
      '/models/luxury-car.glb',
      (gltf) => {
        const carModel = gltf.scene;
        carStateRef.current.wheels.headlightMats = [];
        carModel.traverse((child) => {
          if (child.name === 'Wheel_FL') carStateRef.current.wheels.fl = child;
          if (child.name === 'Wheel_FR') carStateRef.current.wheels.fr = child;
          if (child.name === 'Wheel_RL') carStateRef.current.wheels.rl = child;
          if (child.name === 'Wheel_RR') carStateRef.current.wheels.rr = child;
          if (child.name === 'Wheel_FL_Spin') carStateRef.current.wheels.spinFL = child;
          if (child.name === 'Wheel_FR_Spin') carStateRef.current.wheels.spinFR = child;
          if (child.name === 'Wheel_RL_Spin') carStateRef.current.wheels.spinRL = child;
          if (child.name === 'Wheel_RR_Spin') carStateRef.current.wheels.spinRR = child;
          if (child.name === 'Car_SteeringWheel') carStateRef.current.wheels.steeringWheel = child;

          if ((child as THREE.Mesh).isMesh) {
            const m = child as THREE.Mesh;
            m.castShadow = true;
            m.receiveShadow = true;
            carInteractiveMeshes.push(m);
            propsRig.hitMeshes.set(m, 'car');
            if (m.name.includes('Headlight') && m.material instanceof THREE.MeshStandardMaterial) {
              carStateRef.current.wheels.headlightMats.push(m.material);
              m.material.emissiveIntensity = isNightRef.current ? 4.8 : 1.4;
            }
          }
        });
        carChassisTiltGroup.add(carModel);
      },
      undefined,
      () => {}
    );

    // Back Sea Door invisible hit helper spanning center glass doors
    const invisDoorMat = new THREE.MeshBasicMaterial({ visible: false });
    const backDoorHitbox = new THREE.Mesh(new THREE.BoxGeometry(2.45, 2.95, 0.35), invisDoorMat);
    backDoorHitbox.position.set(0, 1.5, -4.11);
    scene.add(backDoorHitbox);
    propsRig.hitMeshes.set(backDoorHitbox, 'backdoor');

    // Sagar's Realistic Blender Sculpted Avatar
    const avatarRig = createSagarHumanoid(loader, { castShadow: true });
    avatarRig.root.position.copy(avatarPosRef.current);
    avatarRig.root.rotation.y = avatarYawRef.current;
    scene.add(avatarRig.root);

    // =========================================================================
    // INPUTS: 360° ORBIT, ZOOM, IN-OBJECT UV RAYCAST CLICKING, WALK & CAR DRIVE
    // =========================================================================
    const keysPressed: Record<string, boolean> = {};
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const movableArray = Array.from(propsRig.movableHitMeshes.keys());
    const deskDragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -DESK_SURFACE_BOUNDS.surfaceY);
    const deskIntersectPt = new THREE.Vector3();

    let isDraggingCamera = false;
    let activeDragPropId: MovablePropId | null = null;
    let dragDistance = 0;
    let prevPointerX = 0;
    let prevPointerY = 0;

    const getInteractiveMeshes = () => [
      ...Array.from(propsRig.hitMeshes.keys()),
      ...doorInteractiveMeshes,
      ...carInteractiveMeshes,
    ];

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      keysPressed[e.code] = true;

      if (e.code === 'KeyE') {
        if (activeObjectRef.current) return;
        if (isDrivingRef.current) {
          toggleDriveCar(false);
          return;
        }
        const near = findNearestZone(avatarPosRef.current, carStateRef.current.pos);
        if (near) openInteractable(near.id);
      } else if (e.code === 'KeyF') {
        if (activeObjectRef.current) return;
        if (isDrivingRef.current) {
          toggleDriveCar(false);
          return;
        }
        const nearChair =
          Math.hypot(avatarPosRef.current.x - -0.35, avatarPosRef.current.z - -2.55) <= 1.6;
        if (isSittingRef.current || nearChair) {
          toggleSitChair();
        }
      } else if (e.code === 'KeyG') {
        if (activeObjectRef.current === null && !isDrivingRef.current) {
          setIsMoveMode((m) => !m);
        }
      } else if (e.code === 'Escape') {
        if (activeObjectRef.current) {
          closeInteractable();
        } else if (isMoveModeRef.current) {
          setIsMoveMode(false);
        } else if (settingsOpen) {
          setSettingsOpen(false);
        } else {
          setIsPaused((p) => !p);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysPressed[e.code] = false;
    };

    const onWheel = (e: WheelEvent) => {
      if (activeObjectRef.current !== null || isPausedRef.current) return;
      const minD = isDrivingRef.current ? 3.5 : 1.75;
      const maxD = isDrivingRef.current ? 11.5 : 9.5;
      cameraOrbitRef.current.distance = Math.max(
        minD,
        Math.min(maxD, cameraOrbitRef.current.distance + e.deltaY * 0.0032)
      );
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.target !== renderer.domElement || isPausedRef.current) return;

      // In Move Mode: pick up movable desk props
      if (activeObjectRef.current === null && isMoveModeRef.current) {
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

        // Unconstrained full 360° horizontal orbit + smooth vertical tilt
        cameraOrbitRef.current.azimuth -= dx * 0.0055;
        cameraOrbitRef.current.polar = Math.max(
          0.08,
          Math.min(1.15, cameraOrbitRef.current.polar + dy * 0.0045)
        );
        return;
      }

      if (e.target !== renderer.domElement || isPausedRef.current) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);

      // Inside focused 3D object -> UV Raycast directly onto 3D Screen / Book Page buttons!
      if (activeObjectRef.current !== null) {
        const surfObjs = Array.from(propsRig.interactiveSurfaces.keys());
        const sHits = raycaster.intersectObjects(surfObjs, false);
        if (sHits.length > 0 && sHits[0].uv) {
          const spotLabel = propsRig.handleSurfaceHover(sHits[0].object, sHits[0].uv);
          setHoveredLabel(spotLabel);
          renderer.domElement.style.cursor = spotLabel ? 'pointer' : 'default';
        } else {
          propsRig.handleSurfaceHover(null);
          setHoveredLabel(null);
          renderer.domElement.style.cursor = 'default';
        }
        return;
      }

      if (isMoveModeRef.current) {
        const mHits = raycaster.intersectObjects(movableArray, false);
        if (mHits.length > 0 && mHits[0].distance < 12) {
          const mItem = propsRig.movableHitMeshes.get(mHits[0].object);
          setHoveredLabel(mItem ? `[Drag] Move ${mItem.label} on desk` : null);
          renderer.domElement.style.cursor = 'grab';
          return;
        }
      }

      const hits = raycaster.intersectObjects(getInteractiveMeshes(), false);
      if (hits.length > 0 && hits[0].distance < 16) {
        const hitId = propsRig.hitMeshes.get(hits[0].object);
        const spec = INTERACTION_ZONES.find((z) => z.id === hitId);
        setHoveredLabel(spec ? `[${spec.objectLabel}] Click to interact` : null);
        renderer.domElement.style.cursor = 'pointer';
      } else {
        setHoveredLabel(null);
        renderer.domElement.style.cursor = isDraggingCamera ? 'grabbing' : 'grab';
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

      const wasClick = isDraggingCamera && dragDistance < 8;
      isDraggingCamera = false;

      if (!wasClick || e.target !== renderer.domElement || isPausedRef.current) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);

      // Inside focused 3D object -> Handle In-Object UV Button Click directly!
      if (activeObjectRef.current !== null) {
        const surfObjs = Array.from(propsRig.interactiveSurfaces.keys());
        const sHits = raycaster.intersectObjects(surfObjs, false);
        if (sHits.length > 0 && sHits[0].uv) {
          propsRig.handleSurfaceClick(sHits[0].object, sHits[0].uv);
        }
        return;
      }

      if (!isMoveModeRef.current) {
        const hits = raycaster.intersectObjects(getInteractiveMeshes(), false);
        if (hits.length > 0 && hits[0].distance < 16) {
          const hitId = propsRig.hitMeshes.get(hits[0].object);
          if (hitId) openInteractable(hitId);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('wheel', onWheel, { passive: true });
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
    // MAIN 60 FPS OCEAN WAVES, CAR ACKERMANN PHYSICS, HUMAN MOTION & 360° LOOP
    // =========================================================================
    const clock = new THREE.Clock();
    let animId = 0;
    let currentSpeed = 0;
    let speedDisplayTimer = 0;

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();

      // 1. Live Sea Ocean Wave Simulation + Chemistry Steam + Plant Breeze
      if (!reducedMotionRef.current) {
        propsRig.updateScienceEffects(elapsed, plantMeshes);

        const posAttr = oceanGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < posAttr.count; i++) {
          const vx = posAttr.getX(i);
          const vz = posAttr.getZ(i);
          const wave =
            Math.sin(vx * 0.22 + elapsed * 1.45) * 0.16 +
            Math.cos(vz * 0.30 - elapsed * 1.15) * 0.14 +
            Math.sin((vx + vz) * 0.42 + elapsed * 2.1) * 0.06;
          posAttr.setY(i, oceanBaseY[i] + wave);
        }
        posAttr.needsUpdate = true;
        oceanGeo.computeVertexNormals();
        foamMesh.position.z = -10.8 + Math.sin(elapsed * 1.15) * 0.45;
      }

      if (reachPulseRef.current > 0) {
        reachPulseRef.current = Math.max(0, reachPulseRef.current - dt * 1.4);
      }
      const smoothReach = Math.sin(reachPulseRef.current * Math.PI);

      // 2. Active World Locomotion (Walking vs Driving Car!)
      if (!isPausedRef.current && activeObjectRef.current === null) {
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

        if (isDrivingRef.current) {
          // Real-time Vehicle Physics & Wheel Steering/Spin
          const car = carStateRef.current;
          const throttle = -inZ; // W (+1), S (-1)
          const steerInput = -inX; // A (+left), D (-right)

          const maxFwd = 13.5;
          const maxRev = -5.0;
          if (Math.abs(throttle) > 0.05) {
            const accel = throttle > 0 ? 7.8 : 6.2;
            car.speed = Math.max(maxRev, Math.min(maxFwd, car.speed + throttle * accel * dt));
          } else {
            // Smooth aerodynamic & rolling friction coasting
            car.speed = THREE.MathUtils.lerp(car.speed, 0, Math.min(1, 2.8 * dt));
            if (Math.abs(car.speed) < 0.04) car.speed = 0;
          }

          car.steer = THREE.MathUtils.lerp(car.steer, steerInput * 0.52, Math.min(1, 7.5 * dt));

          // Turn proportionally to forward displacement / wheelbase (2.66m)
          const turnRate = (car.speed / 2.66) * Math.tan(car.steer);
          car.heading += turnRate * dt;

          const fwdX = Math.sin(car.heading);
          const fwdZ = Math.cos(car.heading);
          const nextCarPos = car.pos.clone().add(new THREE.Vector3(fwdX * car.speed * dt, 0, fwdZ * car.speed * dt));
          const resolvedCar = resolveCarCollision(nextCarPos);
          if (resolvedCar.distanceToSquared(nextCarPos) > 0.01) {
            car.speed *= 0.25;
          }
          car.pos.copy(resolvedCar);

          car.wheelSpin += (car.speed * dt) / 0.33;
          if (car.group) {
            car.group.position.copy(car.pos);
            car.group.rotation.y = car.heading;
          }
          // Subtle suspension pitch & body roll in turns
          if (car.chassisTiltGroup) {
            const targetRoll = THREE.MathUtils.clamp((car.speed / 8) * car.steer * 0.06, -0.05, 0.05);
            const targetPitch = -throttle * 0.016;
            car.chassisTiltGroup.rotation.z = THREE.MathUtils.lerp(car.chassisTiltGroup.rotation.z, targetRoll, 0.14);
            car.chassisTiltGroup.rotation.x = THREE.MathUtils.lerp(car.chassisTiltGroup.rotation.x, targetPitch, 0.14);
          }

          // Animate articulated wheels & interior steering wheel
          const w = car.wheels;
          if (w.fl) w.fl.rotation.y = car.steer;
          if (w.fr) w.fr.rotation.y = car.steer;
          if (w.spinFL) w.spinFL.rotation.x = car.wheelSpin;
          if (w.spinFR) w.spinFR.rotation.x = car.wheelSpin;
          if (w.spinRL) w.spinRL.rotation.x = car.wheelSpin;
          if (w.spinRR) w.spinRR.rotation.x = car.wheelSpin;
          if (w.steeringWheel) w.steeringWheel.rotation.y = -car.steer * 2.2;

          // Position Sagar inside driver seat (-0.36, 0, -0.10 local to car)
          const sinH = Math.sin(car.heading);
          const cosH = Math.cos(car.heading);
          const driverLocalX = -0.36;
          const driverLocalZ = -0.10;
          avatarPosRef.current.set(
            car.pos.x + driverLocalX * cosH + driverLocalZ * sinH,
            0.0,
            car.pos.z - driverLocalX * sinH + driverLocalZ * cosH
          );
          avatarYawRef.current = car.heading;
          avatarRig.root.position.copy(avatarPosRef.current);
          avatarRig.root.rotation.y = avatarYawRef.current;

          updateHumanoidPose(avatarRig, {
            elapsed,
            speedNorm: 0,
            isRunning: false,
            isDriving: true,
            steerAngle: car.steer * 1.8,
            throttleNorm: throttle,
          });

          speedDisplayTimer += dt;
          if (speedDisplayTimer > 0.12) {
            speedDisplayTimer = 0;
            setCarSpeedDisplay(Math.round(Math.abs(car.speed) * 3.6));
          }
        } else {
          // On-foot Natural Locomotion (Office Interior <-> Sea Deck <-> Front Villa Driveway!)
          if (teleportTargetRef.current) {
            avatarPosRef.current.lerp(teleportTargetRef.current, 0.16);
            if (avatarPosRef.current.distanceTo(teleportTargetRef.current) < 0.08) {
              teleportTargetRef.current = null;
            }
          }

          const hasInput = Math.hypot(inX, inZ) > 0.05;
          if (hasInput && isSittingRef.current) {
            toggleSitChair(false);
          }

          const isSprinting = Boolean(keysPressed['ShiftLeft'] || keysPressed['ShiftRight']);
          const targetSpeed = hasInput && !isSittingRef.current ? (isSprinting ? 4.2 : 2.3) : 0;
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
            const resolved = resolveOfficeCollision(candidate, {
              radius: 0.34,
              backDoorOpen: backDoorOpenRef.current,
              carPos: carStateRef.current.pos,
              carHeading: carStateRef.current.heading,
            });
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
            speedNorm: Math.min(1, currentSpeed / 4.2),
            isRunning: isSprinting,
            isSitting: isSittingRef.current,
            reachAmount: smoothReach,
          });

          const near = findNearestZone(avatarPosRef.current, carStateRef.current.pos);
          setNearbyZone(near);
        }
      } else {
        updateHumanoidPose(avatarRig, {
          elapsed,
          speedNorm: 0,
          isRunning: false,
          isSitting: isSittingRef.current || activeObjectRef.current === 'laptop' || activeObjectRef.current === 'phone' || activeObjectRef.current === 'resume',
          isInspectingDesk: activeObjectRef.current === 'laptop' || activeObjectRef.current === 'resume',
          reachAmount: smoothReach,
        });
      }

      // 3. Full 360° Dynamic Follow / Driving / Aerial Overview Camera
      if (!inFocusTransitionRef.current && activeObjectRef.current === null) {
        const orb = cameraOrbitRef.current;
        if (isMoveModeRef.current) {
          camera.position.lerp(new THREE.Vector3(-0.35, 1.54, -0.58), 0.10);
          camLookAtRef.current.lerp(new THREE.Vector3(-0.35, 0.78, -1.65), 0.12);
          camera.lookAt(camLookAtRef.current);
        } else if (isDrivingRef.current) {
          const car = carStateRef.current;
          const dist = Math.max(4.4, Math.min(11.0, orb.distance));
          const chaseX = car.pos.x + Math.sin(orb.azimuth) * Math.cos(orb.polar) * dist;
          const chaseY = 1.15 + Math.sin(orb.polar) * dist;
          const chaseZ = car.pos.z + Math.cos(orb.azimuth) * Math.cos(orb.polar) * dist;
          camera.position.lerp(new THREE.Vector3(chaseX, Math.max(1.2, chaseY), chaseZ), 0.12);
          camLookAtRef.current.lerp(new THREE.Vector3(car.pos.x, 0.85, car.pos.z), 0.16);
          camera.lookAt(camLookAtRef.current);
        } else if (cameraModeRef.current === 'walk') {
          const isInsideInterior =
            Math.abs(avatarPosRef.current.x) < 4.35 &&
            avatarPosRef.current.z > -3.95 &&
            avatarPosRef.current.z < 3.95;

          const dist = isSittingRef.current ? 2.45 : orb.distance;
          const baseLookY = isSittingRef.current ? 1.05 : 1.32;
          const rawX = avatarPosRef.current.x + Math.sin(orb.azimuth) * Math.cos(orb.polar) * dist;
          const rawY = (isSittingRef.current ? 1.18 : 1.42) + Math.sin(orb.polar) * dist;
          const rawZ = avatarPosRef.current.z + Math.cos(orb.azimuth) * Math.cos(orb.polar) * dist;

          // Keep camera inside walls only when walking inside room; outside on Sea Deck / Front Lawn / Driveway allow full free 360° orbit!
          const targetCam = isInsideInterior
            ? new THREE.Vector3(
                Math.max(-4.15, Math.min(4.15, rawX)),
                Math.max(0.85, Math.min(3.30, rawY)),
                Math.max(-3.85, Math.min(3.85, rawZ))
              )
            : new THREE.Vector3(rawX, Math.max(0.95, rawY), rawZ);

          camera.position.lerp(targetCam, 0.12);
          camLookAtRef.current.lerp(
            new THREE.Vector3(avatarPosRef.current.x, baseLookY, avatarPosRef.current.z),
            0.14
          );
          camera.lookAt(camLookAtRef.current);
        } else {
          // 360° Aerial Estate Overview showing House, Ocean Deck Waves, Driveway Car & Trees
          const ovDist = Math.max(8.5, Math.min(22.0, orb.distance * 3.4));
          const ovX = Math.sin(orb.azimuth) * ovDist;
          const ovZ = Math.cos(orb.azimuth) * ovDist + 1.5;
          camera.position.lerp(new THREE.Vector3(ovX, 8.2 + orb.polar * 4.5, ovZ), 0.08);
          camLookAtRef.current.lerp(new THREE.Vector3(0, 1.0, 0.8), 0.08);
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
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('resize', onResize);
      propsRig.dispose();
      avatarRig.dispose();
      oceanGeo.dispose();
      oceanMat.dispose();
      foamGeo.dispose();
      foamMat.dispose();
      invisDoorMat.dispose();
      renderer.dispose();
      if (container && renderer.domElement && container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [openInteractable, closeInteractable, toggleSitChair, toggleDriveCar, showNotice]);

  return (
    <div className="relative w-screen h-screen overflow-hidden select-none font-sans">
      <div ref={mountRef} className="w-full h-full" />

      {/* LOADING SCREEN */}
      {isLoading && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#090b10] text-white">
          <div className="w-12 h-12 rounded-full border-2 border-rose-500 border-t-transparent animate-spin mb-5" />
          <h2 className="text-base sm:text-lg font-bold tracking-tight mb-1">
            Preparing Coastal Estate & Office...
          </h2>
          <p className="text-xs font-mono text-stone-400 mb-5">
            Loading sculpted avatar, interactive studio, ocean sea & car
          </p>
          <div className="w-56 h-1.5 bg-stone-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-rose-500 transition-all duration-200"
              style={{ width: `${Math.max(10, loadingProgress)}%` }}
            />
          </div>
        </div>
      )}

      {/* CLEAN FOCUSED TOP HUD: BACK + WAYPOINTS + MUSIC TRACKER + SETTINGS GEAR */}
      <header className="absolute top-0 left-0 right-0 p-3 sm:p-4 z-20 flex items-center justify-between gap-2 pointer-events-none">
        <button
          onClick={onBackToDashboard}
          className="pointer-events-auto flex items-center gap-2 px-3.5 py-2 rounded-xl bg-stone-900/85 hover:bg-stone-900 text-white border border-white/15 backdrop-blur-md text-xs font-mono font-semibold shadow-lg transition-all cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 text-rose-400" />
          <span className="hidden sm:inline">Back to Dashboard</span>
        </button>

        {/* Primary Explore Waypoints */}
        <nav className="hidden lg:flex items-center gap-1 p-1 rounded-full bg-stone-900/80 border border-white/15 backdrop-blur-md shadow-lg pointer-events-auto">
          {WAYPOINTS.map((wp) => {
            const Icon = wp.icon;
            const active =
              (wp.id === 'car' && isDriving) ||
              (wp.id === 'backdoor' && backDoorOpen && (avatarPosRef.current.z ?? 0) < -4.1) ||
              nearbyZone?.id === wp.id ||
              activeObject === wp.id;
            return (
              <button
                key={wp.id}
                onClick={() => handleJumpToStation(wp.id)}
                className={`px-2.5 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                  active ? 'bg-rose-600 text-white shadow-sm' : 'text-stone-200 hover:text-white hover:bg-white/10'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{wp.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Clean Right Actions: Interactive Music Player (< Track > + Long-Press) & Settings Gear */}
        <div className="relative flex items-center gap-2 pointer-events-auto">
          <SoundButton showSwitcher={true} />

          <button
            onClick={() => setSettingsOpen((o) => !o)}
            title="Office Settings & Controls"
            className={`p-2.5 rounded-xl border backdrop-blur-md shadow-lg cursor-pointer transition-all flex items-center gap-1.5 text-xs font-medium ${
              settingsOpen
                ? 'bg-rose-600 text-white border-rose-400'
                : 'bg-stone-900/85 hover:bg-stone-900 text-stone-100 border-white/15'
            }`}
          >
            <Settings className="w-4 h-4" />
            <span className="hidden sm:inline">Settings</span>
          </button>

          {/* Settings Popover housing secondary least-needed controls cleanly */}
          {settingsOpen && (
            <div className="absolute right-0 top-12 w-72 p-3 rounded-2xl bg-stone-950/95 border border-white/15 backdrop-blur-xl shadow-2xl text-stone-100 space-y-1.5 z-40">
              <div className="flex items-center justify-between px-2 pb-2 border-b border-white/10">
                <span className="text-[11px] font-mono uppercase tracking-wider text-stone-400">
                  Environment & Controls
                </span>
                <button
                  onClick={() => setSettingsOpen(false)}
                  className="p-1 rounded-lg hover:bg-white/10 text-stone-400 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                onClick={toggleTheme}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-white/10 text-xs transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  {isNight ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-sky-400" />}
                  <span>Atmosphere Lighting</span>
                </span>
                <span className="font-mono text-[11px] text-stone-400">{isNight ? 'Night' : 'Daylight'}</span>
              </button>

              <button
                onClick={() => setCameraMode((m) => (m === 'walk' ? 'overview' : 'walk'))}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-white/10 text-xs transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  {cameraMode === 'walk' ? <Footprints className="w-4 h-4 text-amber-400" /> : <Eye className="w-4 h-4 text-sky-400" />}
                  <span>Camera Mode (360°)</span>
                </span>
                <span className="font-mono text-[11px] text-stone-400">
                  {cameraMode === 'walk' ? 'Third-Person' : 'Estate Orbit'}
                </span>
              </button>

              <button
                onClick={() => {
                  toggleSitChair();
                  setSettingsOpen(false);
                }}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-white/10 text-xs transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Armchair className="w-4 h-4 text-rose-400" />
                  <span>{isSitting ? 'Stand Up from Desk' : 'Sit in Executive Chair [F]'}</span>
                </span>
                <span className="font-mono text-[11px] text-stone-400">{isSitting ? 'Seated' : 'Stand'}</span>
              </button>

              <button
                onClick={() => {
                  setIsMoveMode((m) => !m);
                  setSettingsOpen(false);
                }}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-white/10 text-xs transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Hand className="w-4 h-4 text-emerald-400" />
                  <span>Rearrange Desk Items [G]</span>
                </span>
                <span className="font-mono text-[11px] text-stone-400">{isMoveMode ? 'Active' : 'Off'}</span>
              </button>

              {isMoveMode && (
                <button
                  onClick={() => {
                    propsRigRef.current?.resetAllProps();
                    setSettingsOpen(false);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-xs cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <RefreshCw className="w-4 h-4" />
                    <span>Reset Desk Props</span>
                  </span>
                </button>
              )}

              <button
                onClick={handleToggleSound}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-white/10 text-xs transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  {soundOn ? <Volume2 className="w-4 h-4 text-emerald-400" /> : <VolumeX className="w-4 h-4 text-stone-400" />}
                  <span>Interaction SFX</span>
                </span>
                <span className="font-mono text-[11px] text-stone-400">{soundOn ? 'On' : 'Muted'}</span>
              </button>

              <button
                onClick={handleResetWorld}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-white/10 text-xs transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-stone-300" />
                  <span>Reset World Position</span>
                </span>
              </button>

              <button
                onClick={() => {
                  setSettingsOpen(false);
                  setIsPaused(true);
                }}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-white/10 text-xs border-t border-white/10 pt-2.5 cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <HelpCircle className="w-4 h-4 text-sky-400" />
                  <span>Controls & Help [ESC]</span>
                </span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* ACTIVE FOCUS EXIT PILL (NO EXTERNAL MODAL — ALL INTERACTION LIVES ON THE 3D OBJECT ITSELF!) */}
      {activeObject !== null && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 pointer-events-auto">
          <div className="px-4 py-2 rounded-full bg-stone-950/90 border border-white/15 backdrop-blur-md text-xs font-mono text-stone-200 shadow-xl flex items-center gap-3">
            <span>{hoveredLabel ? hoveredLabel : `Click buttons directly on the ${activeObject}`}</span>
            <button
              onClick={closeInteractable}
              className="px-3 py-1 rounded-full bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
            >
              Close [ESC]
            </button>
          </div>
        </div>
      )}

      {/* DRIVING SPEEDOMETER & EXIT BAR */}
      {isDriving && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 px-4 py-2 rounded-2xl bg-stone-950/90 border border-white/20 backdrop-blur-md text-white shadow-2xl pointer-events-auto">
          <Car className="w-4 h-4 text-rose-400" />
          <div className="text-xs font-mono">
            <span className="text-base font-bold text-white">{carSpeedDisplay}</span>{' '}
            <span className="text-stone-400">km/h</span>
          </div>
          <span className="text-stone-600">|</span>
          <span className="hidden sm:inline text-[11px] font-mono text-stone-300">
            W/S Drive · A/D Steer · Drag 360°
          </span>
          <button
            onClick={() => toggleDriveCar(false)}
            className="ml-1 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
          >
            Park & Exit [E]
          </button>
        </div>
      )}

      {/* IN-PHONE QUICK MESSAGE COMPOSER (triggered ONLY when clicking "Write Direct Message" on 3D Phone) */}
      {showMsgComposer && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-40 w-[92%] max-w-sm p-4 rounded-2xl bg-stone-950/95 border border-rose-500/40 backdrop-blur-xl shadow-2xl text-white">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-mono font-bold text-rose-400">DIRECT MESSAGE TO {profile.name?.toUpperCase()}</span>
            <button onClick={() => setShowMsgComposer(false)} className="text-stone-400 hover:text-white cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <form onSubmit={handleQuickMessageSubmit} className="space-y-2.5">
            <input
              type="text"
              required
              placeholder="Your Name"
              value={msgForm.name}
              onChange={(e) => setMsgForm((f) => ({ ...f, name: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg bg-white/10 border border-white/15 text-xs text-white placeholder-stone-400 focus:outline-none focus:border-rose-500"
            />
            <input
              type="email"
              required
              placeholder="Your Email"
              value={msgForm.email}
              onChange={(e) => setMsgForm((f) => ({ ...f, email: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg bg-white/10 border border-white/15 text-xs text-white placeholder-stone-400 focus:outline-none focus:border-rose-500"
            />
            <textarea
              required
              rows={2}
              placeholder="Write your message..."
              value={msgForm.message}
              onChange={(e) => setMsgForm((f) => ({ ...f, message: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg bg-white/10 border border-white/15 text-xs text-white placeholder-stone-400 focus:outline-none focus:border-rose-500 resize-none"
            />
            <button
              type="submit"
              disabled={msgSending}
              className="w-full py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{msgSending ? 'Sending...' : 'Send via 3D Phone'}</span>
            </button>
          </form>
        </div>
      )}

      {/* MOVE MODE BANNER */}
      {isMoveMode && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-4 py-1.5 rounded-full bg-rose-600/95 text-white text-xs font-mono shadow-lg">
          <span>
            {draggedItemName
              ? `Moving ${draggedItemName} — Release to set on desk`
              : 'Move Mode: Drag Laptop, Phone, Mug, CV Book, Pen Cup, or Plant'}
          </span>
          <button
            onClick={() => setIsMoveMode(false)}
            className="px-2 py-0.5 rounded-full bg-black/25 hover:bg-black/40 text-white cursor-pointer"
          >
            Done
          </button>
        </div>
      )}

      {/* TOAST FEEDBACK */}
      {toastMsg && (
        <div className="absolute top-16 right-4 z-40 px-3.5 py-2 rounded-xl bg-stone-950/90 border border-emerald-500/40 text-emerald-300 text-xs font-mono flex items-center gap-2 shadow-xl">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* CONTEXTUAL INTERACTION PROMPT (ON FOOT) */}
      {(nearbyZone || hoveredLabel) && activeObject === null && !isDriving && !isPaused && !isMoveMode && (
        <div className="absolute bottom-7 left-1/2 -translate-x-1/2 z-30 pointer-events-auto">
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

      {/* MOBILE / TOUCH CONTROLS */}
      {activeObject === null && !isPaused && !isMoveMode && (
        <div className="lg:hidden absolute bottom-5 left-4 right-4 z-20 flex items-end justify-between pointer-events-none">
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

          {(nearbyZone || isDriving) && (
            <button
              onClick={() => (isDriving ? toggleDriveCar(false) : nearbyZone && openInteractable(nearbyZone.id))}
              className="pointer-events-auto px-4 py-3 rounded-2xl bg-rose-600 text-white font-bold text-xs shadow-xl"
            >
              {isDriving
                ? 'Exit Car'
                : nearbyZone?.id === 'chair'
                  ? isSitting
                    ? 'Stand Up'
                    : 'Sit'
                  : `Interact ${nearbyZone?.objectLabel}`}
            </button>
          )}
        </div>
      )}

      {/* PAUSE & CONTROLS GUIDE */}
      {isPaused && (
        <div className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-md">
          <div className="w-full max-w-md p-6 rounded-3xl bg-stone-900 border border-white/15 shadow-2xl text-stone-100 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Pause className="w-4 h-4 text-rose-400" />
                <h3 className="text-base font-bold">Coastal Villa & Office Controls</h3>
              </div>
              <button onClick={() => setIsPaused(false)} className="text-xs font-mono text-stone-400 hover:text-white cursor-pointer">
                Resume [ESC]
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between p-2 rounded-xl bg-white/[0.03]">
                <span className="font-mono text-stone-400">W A S D / Arrows</span>
                <span className="font-semibold">Walk around / Steer Car</span>
              </div>
              <div className="flex justify-between p-2 rounded-xl bg-white/[0.03]">
                <span className="font-mono text-stone-400">Drag + Wheel</span>
                <span className="font-semibold">Full 360° Rotate & Zoom</span>
              </div>
              <div className="flex justify-between p-2 rounded-xl bg-white/[0.03]">
                <span className="font-mono text-stone-400">Click Inside Object</span>
                <span className="font-semibold">Use Laptop, Phone, Book directly in 3D</span>
              </div>
              <div className="flex justify-between p-2 rounded-xl bg-white/[0.03]">
                <span className="font-mono text-stone-400">Back Glass Door</span>
                <span className="font-semibold">Open door & walk to Sea Deck</span>
              </div>
              <div className="flex justify-between p-2 rounded-xl bg-white/[0.03]">
                <span className="font-mono text-stone-400">Front Driveway Car</span>
                <span className="font-semibold">Drive coastal road anytime</span>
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
            <h3 className="text-lg font-bold">3D Estate Requires Hardware Acceleration</h3>
            <p className="text-xs text-stone-300">
              Return to the standard portfolio dashboard to explore all projects, analytics work, and CV.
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
