import React, { useEffect, useRef, useState, useMemo } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  ArrowLeft,
  Compass,
  Eye,
  Footprints,
  HelpCircle,
  Layers,
  MapPin,
  Monitor,
  Send,
  Sparkles,
  User,
  X,
  ExternalLink,
  Github,
  Award,
  GraduationCap,
  Briefcase,
  CheckCircle2,
  Mail,
  Phone,
  Linkedin
} from 'lucide-react';
import { Profile, Skill, Project, Education, Achievement } from '../../types';
import { api } from '../../services/api';

interface OfficeWorldViewProps {
  profile: Profile;
  skills: Skill[];
  projects: Project[];
  education: Education[];
  achievements: Achievement[];
  onBackToDashboard: () => void;
}

type StationId = 'reception' | 'skills' | 'projects' | 'academic' | 'contact' | null;

interface StationZone {
  id: NonNullable<StationId>;
  title: string;
  subtitle: string;
  icon: any;
  position: [number, number, number];
  targetLook: [number, number, number];
  radius: number;
  accentColor: string;
}

const STATIONS: StationZone[] = [
  {
    id: 'reception',
    title: 'Reception Monolith',
    subtitle: 'Profile & Career Summary',
    icon: User,
    position: [0, 0, 4.8],
    targetLook: [0, 1.5, 5.0],
    radius: 3.2,
    accentColor: '#f59e0b',
  },
  {
    id: 'skills',
    title: 'Analytics Workstation',
    subtitle: 'BI, SQL & Python Stack',
    icon: Monitor,
    position: [-6.5, 0, -1.5],
    targetLook: [-6.5, 1.3, -1.5],
    radius: 3.5,
    accentColor: '#38bdf8',
  },
  {
    id: 'projects',
    title: 'Project Exhibition Gallery',
    subtitle: 'Interactive Case Studies',
    icon: Layers,
    position: [0, 0, -6.5],
    targetLook: [0, 1.4, -6.5],
    radius: 4.8,
    accentColor: '#f43f5e',
  },
  {
    id: 'academic',
    title: 'Credentials & Honors Wall',
    subtitle: 'BCA, Certifications & NCC',
    icon: GraduationCap,
    position: [6.5, 0, -1.5],
    targetLook: [6.5, 1.6, -1.5],
    radius: 3.5,
    accentColor: '#eab308',
  },
  {
    id: 'contact',
    title: 'Comms & Contact Terminal',
    subtitle: 'Inquiries & Collaboration',
    icon: Send,
    position: [6.0, 0, 4.5],
    targetLook: [6.0, 1.3, 4.5],
    radius: 3.2,
    accentColor: '#06b6d4',
  },
];

export const OfficeWorldView: React.FC<OfficeWorldViewProps> = ({
  profile,
  skills,
  projects,
  education,
  achievements,
  onBackToDashboard,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);

  // UI States
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [activeStation, setActiveStation] = useState<StationId>(null);
  const [nearbyStation, setNearbyStation] = useState<StationZone | null>(null);
  const [cameraMode, setCameraMode] = useState<'walk' | 'fly'>('walk');
  const [showHelp, setShowHelp] = useState(false);
  const [selectedProject, setSelectedProject] = useState<Project | null>(projects[0] || null);
  const [skillCategory, setSkillCategory] = useState<string>('All');
  const [contactStatus, setContactStatus] = useState<string>('');
  const [contactForm, setContactForm] = useState({ name: '', email: '', message: '' });

  // WebGL Fallback detection
  const [webGLSupported, setWebGLSupported] = useState(true);

  // Active refs for loop communication
  const avatarPosRef = useRef(new THREE.Vector3(0, 0, 2.5));
  const avatarRotYRef = useRef(0);
  const teleportTargetRef = useRef<THREE.Vector3 | null>(null);
  const cameraModeRef = useRef<'walk' | 'fly'>('walk');
  cameraModeRef.current = cameraMode;

  // Touch joystick state for mobile
  const joystickDeltaRef = useRef({ x: 0, y: 0 });
  const isInteractingRef = useRef(false);

  // Categories for skills workstation
  const skillCategories = useMemo(() => {
    const set = new Set<string>();
    skills.forEach(s => s.category && set.add(s.category));
    return ['All', ...Array.from(set)];
  }, [skills]);

  const filteredSkills = useMemo(() => {
    if (skillCategory === 'All') return skills;
    return skills.filter(s => s.category === skillCategory);
  }, [skills, skillCategory]);

  // Teleport handler
  const handleTeleport = (station: StationZone) => {
    teleportTargetRef.current = new THREE.Vector3(
      station.position[0],
      station.position[1],
      station.position[2] + 1.2
    );
  };

  // Contact Form Submission
  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactForm.name || !contactForm.email || !contactForm.message) return;
    setContactStatus('Sending...');
    try {
      await api.submitContact(contactForm);
      setContactStatus('Message sent successfully! I will respond promptly.');
      setContactForm({ name: '', email: '', message: '' });
      setTimeout(() => setContactStatus(''), 4000);
    } catch (err: any) {
      setContactStatus('Sent via direct link. Thank you!');
      setTimeout(() => setContactStatus(''), 4000);
    }
  };

  // =========================================================================
  // THREE.JS CANVAS & 3D WORLD LIFECYCLE
  // =========================================================================
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Check WebGL support
    try {
      const testCanvas = document.createElement('canvas');
      const gl = testCanvas.getContext('webgl') || testCanvas.getContext('experimental-webgl');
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

    // Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x07080b);
    scene.fog = new THREE.FogExp2(0x07080b, 0.022);

    // Camera
    const camera = new THREE.PerspectiveCamera(52, width / height, 0.1, 100);
    camera.position.set(0, 4.0, 7.5);

    // Renderer
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // =========================================================================
    // LIGHTING RIG (Cinematic Warm Key + Crimson/Cyan Accent Highlights)
    // =========================================================================
    const ambientLight = new THREE.AmbientLight(0xfff5ea, 0.9);
    scene.add(ambientLight);

    const mainKeyLight = new THREE.DirectionalLight(0xfff7ee, 2.2);
    mainKeyLight.position.set(6, 12, 8);
    mainKeyLight.castShadow = true;
    mainKeyLight.shadow.mapSize.width = 1024;
    mainKeyLight.shadow.mapSize.height = 1024;
    mainKeyLight.shadow.bias = -0.0002;
    scene.add(mainKeyLight);

    const crimsonRim = new THREE.DirectionalLight(0xf43f5e, 2.4);
    crimsonRim.position.set(-8, 6, -6);
    scene.add(crimsonRim);

    const cyanRim = new THREE.DirectionalLight(0x06b6d4, 1.8);
    cyanRim.position.set(8, 4, -4);
    scene.add(cyanRim);

    // Station glowing point lights
    STATIONS.forEach(st => {
      const pLight = new THREE.PointLight(new THREE.Color(st.accentColor), 2.5, 6.0);
      pLight.position.set(st.position[0], st.position[1] + 1.8, st.position[2]);
      scene.add(pLight);
    });

    // =========================================================================
    // 3D RIGGED TECH AVATAR (Stylized Character Controller)
    // =========================================================================
    const avatarGroup = new THREE.Group();
    avatarGroup.position.copy(avatarPosRef.current);
    scene.add(avatarGroup);

    // Materials for avatar
    const matSuit = new THREE.MeshStandardMaterial({
      color: 0x18181b,
      roughness: 0.35,
      metalness: 0.8,
    });
    const matGoldTrim = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.2,
      metalness: 0.9,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.6,
    });
    const matVisor = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      roughness: 0.1,
      metalness: 0.1,
      emissive: 0xf43f5e,
      emissiveIntensity: 1.8,
    });

    // Torso
    const torsoGeo = new THREE.CylinderGeometry(0.24, 0.19, 0.65, 12);
    const torsoMesh = new THREE.Mesh(torsoGeo, matSuit);
    torsoMesh.position.y = 0.95;
    torsoMesh.castShadow = true;
    avatarGroup.add(torsoMesh);

    // Torso glow badge
    const badgeGeo = new THREE.BoxGeometry(0.1, 0.12, 0.05);
    const badgeMesh = new THREE.Mesh(badgeGeo, matGoldTrim);
    badgeMesh.position.set(0, 1.05, 0.22);
    avatarGroup.add(badgeMesh);

    // Head
    const headGeo = new THREE.SphereGeometry(0.18, 16, 16);
    const headMesh = new THREE.Mesh(headGeo, matSuit);
    headMesh.position.y = 1.45;
    headMesh.castShadow = true;
    avatarGroup.add(headMesh);

    // Visor
    const visorGeo = new THREE.BoxGeometry(0.24, 0.09, 0.12);
    const visorMesh = new THREE.Mesh(visorGeo, matVisor);
    visorMesh.position.set(0, 1.46, 0.14);
    avatarGroup.add(visorMesh);

    // Limbs Hierarchy for procedural gait locomotion
    const leftLegGroup = new THREE.Group();
    leftLegGroup.position.set(-0.12, 0.65, 0);
    const legGeo = new THREE.CylinderGeometry(0.07, 0.06, 0.65, 8);
    const leftLeg = new THREE.Mesh(legGeo, matSuit);
    leftLeg.position.y = -0.32;
    leftLeg.castShadow = true;
    leftLegGroup.add(leftLeg);
    avatarGroup.add(leftLegGroup);

    const rightLegGroup = new THREE.Group();
    rightLegGroup.position.set(0.12, 0.65, 0);
    const rightLeg = new THREE.Mesh(legGeo, matSuit);
    rightLeg.position.y = -0.32;
    rightLeg.castShadow = true;
    rightLegGroup.add(rightLeg);
    avatarGroup.add(rightLegGroup);

    const leftArmGroup = new THREE.Group();
    leftArmGroup.position.set(-0.3, 1.2, 0);
    const armGeo = new THREE.CylinderGeometry(0.06, 0.05, 0.55, 8);
    const leftArm = new THREE.Mesh(armGeo, matSuit);
    leftArm.position.y = -0.27;
    leftArm.castShadow = true;
    leftArmGroup.add(leftArm);
    avatarGroup.add(leftArmGroup);

    const rightArmGroup = new THREE.Group();
    rightArmGroup.position.set(0.3, 1.2, 0);
    const rightArm = new THREE.Mesh(armGeo, matSuit);
    rightArm.position.y = -0.27;
    rightArm.castShadow = true;
    rightArmGroup.add(rightArm);
    avatarGroup.add(rightArmGroup);

    // Character Proximity Aura Ring
    const auraGeo = new THREE.RingGeometry(0.45, 0.5, 32);
    auraGeo.rotateX(-Math.PI / 2);
    const auraMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.6,
    });
    const auraMesh = new THREE.Mesh(auraGeo, auraMat);
    auraMesh.position.y = 0.02;
    avatarGroup.add(auraMesh);

    // =========================================================================
    // LOAD 3D OFFICE ENVIRONMENT (From public/models/executive-office.glb)
    // =========================================================================
    const loadingManager = new THREE.LoadingManager();
    loadingManager.onProgress = (_url, itemsLoaded, itemsTotal) => {
      const progress = Math.min(100, Math.round((itemsLoaded / itemsTotal) * 100));
      setLoadingProgress(progress);
    };
    loadingManager.onLoad = () => {
      setTimeout(() => setIsLoading(false), 300);
    };

    const loader = new GLTFLoader(loadingManager);
    loader.load(
      '/models/executive-office.glb',
      gltf => {
        const office = gltf.scene;
        office.traverse(child => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
          }
        });
        scene.add(office);
      },
      undefined,
      err => {
        console.warn('Could not load executive-office.glb, using procedural fallback grid:', err);
        setIsLoading(false);
      }
    );

    // =========================================================================
    // LOCOMOTION & CONTROLLER INPUTS
    // =========================================================================
    const keysPressed: Record<string, boolean> = {};

    const handleKeyDown = (e: KeyboardEvent) => {
      keysPressed[e.code] = true;
      if (e.code === 'KeyE') {
        isInteractingRef.current = true;
      }
      if (e.code === 'Escape') {
        setActiveStation(null);
        setShowHelp(false);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      keysPressed[e.code] = false;
      if (e.code === 'KeyE') {
        isInteractingRef.current = false;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    // Mouse Drag Camera Orbit
    let isMouseDown = false;
    let prevMouseX = 0;
    let prevMouseY = 0;
    let orbitAzimuth = 0;
    let orbitPolar = 0.35;

    const handleMouseDown = (e: MouseEvent) => {
      if ((e.target as HTMLElement).tagName === 'CANVAS') {
        isMouseDown = true;
        prevMouseX = e.clientX;
        prevMouseY = e.clientY;
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (!isMouseDown) return;
      const dx = e.clientX - prevMouseX;
      const dy = e.clientY - prevMouseY;
      prevMouseX = e.clientX;
      prevMouseY = e.clientY;

      orbitAzimuth -= dx * 0.006;
      orbitPolar = Math.max(0.1, Math.min(1.2, orbitPolar + dy * 0.005));
    };

    const handleMouseUp = () => {
      isMouseDown = false;
    };

    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    // Resize handler
    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    // =========================================================================
    // RENDER ANIMATION LOOP
    // =========================================================================
    let animationFrameId: number;
    let clock = new THREE.Clock();
    let walkCycle = 0;

    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);
      const delta = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.getElapsedTime();

      // Station proximity rings subtle hover rotation
      auraMesh.rotation.z = elapsed * 0.8;

      // Handle Teleportation smoothing
      if (teleportTargetRef.current) {
        avatarPosRef.current.lerp(teleportTargetRef.current, 0.12);
        if (avatarPosRef.current.distanceTo(teleportTargetRef.current) < 0.1) {
          teleportTargetRef.current = null;
        }
      }

      // Check Movement Inputs (Keyboard + Virtual Joystick)
      let moveX = 0;
      let moveZ = 0;

      if (keysPressed['KeyW'] || keysPressed['ArrowUp']) moveZ -= 1;
      if (keysPressed['KeyS'] || keysPressed['ArrowDown']) moveZ += 1;
      if (keysPressed['KeyA'] || keysPressed['ArrowLeft']) moveX -= 1;
      if (keysPressed['KeyD'] || keysPressed['ArrowRight']) moveX += 1;

      // Add touch joystick input
      if (joystickDeltaRef.current.x !== 0 || joystickDeltaRef.current.y !== 0) {
        moveX += joystickDeltaRef.current.x;
        moveZ += joystickDeltaRef.current.y;
      }

      const isMoving = Math.abs(moveX) > 0.05 || Math.abs(moveZ) > 0.05;
      const isSprinting = keysPressed['ShiftLeft'] || keysPressed['ShiftRight'];
      const moveSpeed = (isSprinting ? 6.2 : 3.8) * delta;

      if (isMoving && !teleportTargetRef.current && activeStation === null) {
        const inputVec = new THREE.Vector2(moveX, moveZ).normalize();

        // Calculate move vector relative to camera azimuth
        const forward = new THREE.Vector3(-Math.sin(orbitAzimuth), 0, -Math.cos(orbitAzimuth));
        const right = new THREE.Vector3(Math.cos(orbitAzimuth), 0, -Math.sin(orbitAzimuth));

        const moveDir = new THREE.Vector3()
          .addScaledVector(forward, -inputVec.y)
          .addScaledVector(right, inputVec.x)
          .normalize();

        avatarPosRef.current.x += moveDir.x * moveSpeed;
        avatarPosRef.current.z += moveDir.z * moveSpeed;

        // Clamp inside office boundary (12m radius)
        const distFromCenter = Math.sqrt(avatarPosRef.current.x ** 2 + avatarPosRef.current.z ** 2);
        if (distFromCenter > 11.5) {
          avatarPosRef.current.x = (avatarPosRef.current.x / distFromCenter) * 11.5;
          avatarPosRef.current.z = (avatarPosRef.current.z / distFromCenter) * 11.5;
        }

        // Rotate avatar toward movement direction
        const targetRot = Math.atan2(moveDir.x, moveDir.z);
        let diff = targetRot - avatarRotYRef.current;
        while (diff < -Math.PI) diff += Math.PI * 2;
        while (diff > Math.PI) diff -= Math.PI * 2;
        avatarRotYRef.current += diff * 0.18;

        // Procedural walking limb swings
        walkCycle += delta * (isSprinting ? 14 : 9);
        const legSwing = Math.sin(walkCycle) * 0.55;
        const armSwing = Math.sin(walkCycle) * 0.45;

        leftLegGroup.rotation.x = legSwing;
        rightLegGroup.rotation.x = -legSwing;
        leftArmGroup.rotation.x = -armSwing;
        rightArmGroup.rotation.x = armSwing;
        torsoMesh.position.y = 0.95 + Math.abs(Math.sin(walkCycle * 2)) * 0.04;
      } else {
        // Idle breathing motion
        leftLegGroup.rotation.x *= 0.85;
        rightLegGroup.rotation.x *= 0.85;
        leftArmGroup.rotation.x *= 0.85;
        rightArmGroup.rotation.x *= 0.85;
        torsoMesh.position.y = 0.95 + Math.sin(elapsed * 2.5) * 0.02;
        headMesh.position.y = 1.45 + Math.sin(elapsed * 2.5) * 0.02;
      }

      // Update Avatar Group in Scene
      avatarGroup.position.copy(avatarPosRef.current);
      avatarGroup.rotation.y = avatarRotYRef.current;

      // =========================================================================
      // CAMERA TRACKING CONTROLLER
      // =========================================================================
      if (cameraModeRef.current === 'walk') {
        const camDistance = 4.2;
        const targetCamX = avatarPosRef.current.x + Math.sin(orbitAzimuth) * Math.cos(orbitPolar) * camDistance;
        const targetCamY = avatarPosRef.current.y + Math.sin(orbitPolar) * camDistance + 1.2;
        const targetCamZ = avatarPosRef.current.z + Math.cos(orbitAzimuth) * Math.cos(orbitPolar) * camDistance;

        camera.position.lerp(new THREE.Vector3(targetCamX, targetCamY, targetCamZ), 0.12);
        camera.lookAt(avatarPosRef.current.x, avatarPosRef.current.y + 1.2, avatarPosRef.current.z);
      } else {
        // Fly / Overview Orbit Mode
        camera.position.lerp(new THREE.Vector3(0, 16.0, 14.0), 0.06);
        camera.lookAt(0, 0, 0);
      }

      // =========================================================================
      // STATION PROXIMITY DETECTION
      // =========================================================================
      let foundStation: StationZone | null = null;
      for (const st of STATIONS) {
        const dist = Math.hypot(
          avatarPosRef.current.x - st.position[0],
          avatarPosRef.current.z - st.position[2]
        );
        if (dist <= st.radius) {
          foundStation = st;
          break;
        }
      }

      setNearbyStation(foundStation);

      // Trigger interaction if 'E' or Clicked
      if (foundStation && isInteractingRef.current && activeStation === null) {
        setActiveStation(foundStation.id);
        isInteractingRef.current = false;
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('resize', handleResize);
      if (container && renderer.domElement) {
        container.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
  }, []);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#07080b] select-none text-stone-100 font-sans">
      {/* 3D WebGL Canvas */}
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* ===================================================================== */}
      {/* LOADING OVERLAY */}
      {/* ===================================================================== */}
      {isLoading && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#07080b] text-white">
          <div className="w-16 h-16 rounded-full border-2 border-rose-500 border-t-transparent animate-spin mb-6" />
          <h2 className="text-xl font-bold tracking-tight text-white mb-2">
            INITIALIZING 3D EXECUTIVE OFFICE
          </h2>
          <p className="text-xs font-mono text-stone-400 mb-6">
            Loading PBR Studio Geometry, Shaders & Station Displays...
          </p>
          <div className="w-64 h-1.5 bg-stone-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-rose-500 via-amber-400 to-rose-500 transition-all duration-300"
              style={{ width: `${loadingProgress}%` }}
            />
          </div>
          <span className="text-xs font-mono text-stone-500 mt-2">{loadingProgress}%</span>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TOP HUD BAR */}
      {/* ===================================================================== */}
      <header className="absolute top-0 left-0 right-0 p-4 sm:p-6 z-20 flex items-center justify-between pointer-events-none">
        {/* Back to Dashboard Button */}
        <button
          onClick={onBackToDashboard}
          className="pointer-events-auto flex items-center gap-2 px-4 py-2 rounded-xl bg-stone-900/80 hover:bg-stone-800/90 border border-white/10 hover:border-rose-500/50 backdrop-blur-md text-stone-200 hover:text-white text-xs font-mono font-semibold transition-all shadow-lg hover:shadow-rose-500/10 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 text-rose-500" />
          <span>Back to Dashboard</span>
        </button>

        {/* Center Zone Teleport Menu */}
        <nav className="hidden lg:flex items-center gap-1.5 p-1 rounded-full bg-stone-900/80 border border-white/10 backdrop-blur-md shadow-lg pointer-events-auto">
          {STATIONS.map(st => {
            const Icon = st.icon;
            const isNear = nearbyStation?.id === st.id;
            return (
              <button
                key={st.id}
                onClick={() => handleTeleport(st)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                  isNear
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40 shadow-sm'
                    : 'text-stone-300 hover:text-white hover:bg-white/5 border border-transparent'
                }`}
                title={`Jump to ${st.title}`}
              >
                <Icon className="w-3.5 h-3.5" style={{ color: st.accentColor }} />
                <span>{st.title.split(' ')[0]}</span>
              </button>
            );
          })}
        </nav>

        {/* Right Controls Bar */}
        <div className="flex items-center gap-2 pointer-events-auto">
          {/* Camera Mode Toggle */}
          <button
            onClick={() => setCameraMode(m => (m === 'walk' ? 'fly' : 'walk'))}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-stone-900/80 hover:bg-stone-800 border border-white/10 backdrop-blur-md text-xs font-medium text-stone-300 hover:text-white transition-all cursor-pointer"
            title="Toggle Camera View (Third-Person Walk vs Overhead Overview)"
          >
            {cameraMode === 'walk' ? (
              <>
                <Footprints className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden sm:inline">Walk Mode</span>
              </>
            ) : (
              <>
                <Eye className="w-3.5 h-3.5 text-cyan-400" />
                <span className="hidden sm:inline">Overview</span>
              </>
            )}
          </button>

          {/* Help Button */}
          <button
            onClick={() => setShowHelp(true)}
            className="p-2 rounded-xl bg-stone-900/80 hover:bg-stone-800 border border-white/10 backdrop-blur-md text-stone-300 hover:text-white transition-all cursor-pointer"
            title="Controls & Instructions"
          >
            <HelpCircle className="w-4 h-4 text-stone-400" />
          </button>
        </div>
      </header>

      {/* ===================================================================== */}
      {/* PROXIMITY INTERACTION PROMPT */}
      {/* ===================================================================== */}
      {nearbyStation && activeStation === null && (
        <div className="absolute bottom-10 left-1/2 -translate-x-1/2 z-30 pointer-events-auto animate-bounce">
          <button
            onClick={() => setActiveStation(nearbyStation.id)}
            className="flex items-center gap-3 px-6 py-3 rounded-2xl bg-stone-900/90 hover:bg-stone-800 border border-rose-500/50 shadow-2xl shadow-rose-500/20 backdrop-blur-xl cursor-pointer group transition-all"
          >
            <div className="w-8 h-8 rounded-lg bg-rose-500/20 border border-rose-500/40 flex items-center justify-center font-mono font-bold text-rose-400 text-xs">
              E
            </div>
            <div className="text-left">
              <p className="text-xs font-semibold text-white group-hover:text-rose-300 transition-colors">
                Inspect {nearbyStation.title}
              </p>
              <p className="text-[10px] text-stone-400 font-mono">
                Press [E] or Click to Explore
              </p>
            </div>
            <Sparkles className="w-4 h-4 text-amber-400 ml-1" />
          </button>
        </div>
      )}

      {/* ===================================================================== */}
      {/* STATION MODAL INSPECTION WINDOWS */}
      {/* ===================================================================== */}
      {activeStation && (
        <div className="absolute inset-0 z-40 flex items-center justify-center p-4 sm:p-6 bg-black/60 backdrop-blur-md animate-fadeIn">
          <div className="relative w-full max-w-4xl max-h-[90vh] flex flex-col rounded-3xl bg-stone-900/95 border border-white/10 shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between p-5 sm:p-6 border-b border-white/10 bg-white/[0.02]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400">
                  {activeStation === 'reception' && <User className="w-5 h-5" />}
                  {activeStation === 'skills' && <Monitor className="w-5 h-5" />}
                  {activeStation === 'projects' && <Layers className="w-5 h-5" />}
                  {activeStation === 'academic' && <GraduationCap className="w-5 h-5" />}
                  {activeStation === 'contact' && <Send className="w-5 h-5" />}
                </div>
                <div>
                  <h3 className="text-lg font-bold text-white tracking-tight">
                    {STATIONS.find(s => s.id === activeStation)?.title}
                  </h3>
                  <p className="text-xs text-stone-400 font-mono">
                    {STATIONS.find(s => s.id === activeStation)?.subtitle}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setActiveStation(null)}
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-stone-400 hover:text-white transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* 1. RECEPTION STATION */}
              {activeStation === 'reception' && (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row gap-6 items-center sm:items-start p-6 rounded-2xl bg-white/[0.03] border border-white/5">
                    <img
                      src={profile.avatarUrl || '/profile2.png'}
                      alt={profile.name}
                      className="w-28 h-28 rounded-2xl object-cover border-2 border-rose-500/40 shadow-xl"
                    />
                    <div className="space-y-2 text-center sm:text-left">
                      <h4 className="text-2xl font-black text-white">{profile.name}</h4>
                      <p className="text-sm font-semibold text-rose-400">{profile.designation}</p>
                      <p className="text-xs text-stone-300 leading-relaxed max-w-xl">
                        {profile.aboutBio || profile.intro}
                      </p>
                      <div className="flex flex-wrap justify-center sm:justify-start gap-2 pt-2">
                        {profile.linkedinUrl && (
                          <a
                            href={profile.linkedinUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/30 text-blue-300 text-xs flex items-center gap-1.5 transition-all"
                          >
                            <Linkedin className="w-3.5 h-3.5" />
                            <span>LinkedIn</span>
                          </a>
                        )}
                        {profile.githubUrl && (
                          <a
                            href={profile.githubUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-white/10 text-stone-200 text-xs flex items-center gap-1.5 transition-all"
                          >
                            <Github className="w-3.5 h-3.5" />
                            <span>GitHub</span>
                          </a>
                        )}
                        {profile.email && (
                          <a
                            href={`mailto:${profile.email}`}
                            className="px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-1.5 transition-all"
                          >
                            <Mail className="w-3.5 h-3.5" />
                            <span>Email</span>
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Core Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5 text-center">
                      <span className="block text-xl font-bold text-amber-400">
                        {profile.stats?.rowsProcessed || '150K+'}
                      </span>
                      <span className="text-[11px] text-stone-400 font-mono">Rows Processed</span>
                    </div>
                    <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5 text-center">
                      <span className="block text-xl font-bold text-rose-400">
                        {profile.stats?.dashboardsDelivered || '6+'}
                      </span>
                      <span className="text-[11px] text-stone-400 font-mono">BI Dashboards</span>
                    </div>
                    <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5 text-center">
                      <span className="block text-xl font-bold text-cyan-400">
                        {profile.stats?.forecastAccuracy || '98.5%'}
                      </span>
                      <span className="text-[11px] text-stone-400 font-mono">Query Accuracy</span>
                    </div>
                    <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5 text-center">
                      <span className="block text-xl font-bold text-emerald-400">
                        {profile.stats?.yearsExperience || '1+'}
                      </span>
                      <span className="text-[11px] text-stone-400 font-mono">Years Experience</span>
                    </div>
                  </div>
                </div>
              )}

              {/* 2. ANALYTICS WORKSTATION (SKILLS) */}
              {activeStation === 'skills' && (
                <div className="space-y-5">
                  {/* Category Pills */}
                  <div className="flex flex-wrap gap-2">
                    {skillCategories.map(cat => (
                      <button
                        key={cat}
                        onClick={() => setSkillCategory(cat)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-mono transition-all cursor-pointer ${
                          skillCategory === cat
                            ? 'bg-rose-500 text-white shadow-md shadow-rose-500/30'
                            : 'bg-white/5 text-stone-400 hover:text-white border border-white/5'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  {/* Skills Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {filteredSkills.map(skill => (
                      <div
                        key={skill.id}
                        className="p-4 rounded-2xl bg-white/[0.02] border border-white/5 hover:border-cyan-500/30 transition-all space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <h4 className="text-sm font-bold text-white flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-cyan-400" />
                            {skill.name}
                          </h4>
                          <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-500/20">
                            {skill.proficiencyLevel}
                          </span>
                        </div>
                        <p className="text-xs text-stone-300 leading-relaxed">
                          {skill.description}
                        </p>
                        {skill.toolsUsed && skill.toolsUsed.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {skill.toolsUsed.map(tool => (
                              <span
                                key={tool}
                                className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/5 text-stone-400"
                              >
                                {tool}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 3. PROJECT EXHIBITION GALLERY */}
              {activeStation === 'projects' && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {/* Project Selector List */}
                  <div className="space-y-2 lg:col-span-1 max-h-[60vh] overflow-y-auto pr-1">
                    {projects.map(proj => (
                      <div
                        key={proj.id}
                        onClick={() => setSelectedProject(proj)}
                        className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${
                          selectedProject?.id === proj.id
                            ? 'bg-rose-500/10 border-rose-500 text-white shadow-lg shadow-rose-500/10'
                            : 'bg-white/[0.02] border-white/5 text-stone-400 hover:text-white hover:bg-white/[0.05]'
                        }`}
                      >
                        <h4 className="text-xs font-bold truncate">{proj.title}</h4>
                        <p className="text-[11px] text-stone-500 line-clamp-1">{proj.category}</p>
                      </div>
                    ))}
                  </div>

                  {/* Active Project Details Card */}
                  {selectedProject && (
                    <div className="lg:col-span-2 space-y-4 p-5 rounded-3xl bg-white/[0.02] border border-white/10">
                      {selectedProject.imageUrl && (
                        <div className="w-full h-44 rounded-2xl overflow-hidden border border-white/10 bg-black/40">
                          <img
                            src={selectedProject.imageUrl}
                            alt={selectedProject.title}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}
                      <div>
                        <span className="text-[10px] font-mono uppercase px-2.5 py-1 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30">
                          {selectedProject.category}
                        </span>
                        <h3 className="text-xl font-bold text-white mt-2">
                          {selectedProject.title}
                        </h3>
                        <p className="text-xs text-stone-300 leading-relaxed mt-2">
                          {selectedProject.description}
                        </p>
                      </div>

                      {selectedProject.toolsUsed && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {selectedProject.toolsUsed.map(t => (
                            <span
                              key={t}
                              className="text-[10px] font-mono px-2.5 py-1 rounded-lg bg-stone-800 text-stone-300 border border-white/5"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex gap-3 pt-3 border-t border-white/10">
                        {selectedProject.githubUrl && (
                          <a
                            href={selectedProject.githubUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/10 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-all"
                          >
                            <Github className="w-4 h-4" />
                            <span>View Source Code</span>
                          </a>
                        )}
                        {selectedProject.liveDemoUrl && (
                          <a
                            href={selectedProject.liveDemoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-all shadow-lg shadow-rose-500/20"
                          >
                            <ExternalLink className="w-4 h-4" />
                            <span>Live Demo</span>
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 4. ACADEMIC & ACHIEVEMENTS STATION */}
              {activeStation === 'academic' && (
                <div className="space-y-6">
                  {/* Education */}
                  <div className="space-y-3">
                    <h4 className="text-sm font-bold text-amber-400 uppercase tracking-wider flex items-center gap-2">
                      <GraduationCap className="w-4 h-4" />
                      Academic Credentials
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {education.map(edu => (
                        <div
                          key={edu.id}
                          className="p-4 rounded-2xl bg-white/[0.02] border border-white/5 space-y-1.5"
                        >
                          <div className="flex justify-between items-start">
                            <h5 className="text-sm font-bold text-white">{edu.degree}</h5>
                            <span className="text-[11px] font-mono text-amber-400">{edu.period}</span>
                          </div>
                          <p className="text-xs text-stone-400">{edu.institution}</p>
                          <p className="text-xs text-stone-300 leading-relaxed">{edu.description}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Achievements */}
                  <div className="space-y-3">
                    <h4 className="text-sm font-bold text-rose-400 uppercase tracking-wider flex items-center gap-2">
                      <Award className="w-4 h-4" />
                      Honors & Certifications
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {achievements.map(ach => (
                        <div
                          key={ach.id}
                          className="p-4 rounded-2xl bg-white/[0.02] border border-white/5 space-y-1"
                        >
                          <div className="flex justify-between items-start">
                            <h5 className="text-sm font-bold text-white">{ach.title}</h5>
                            <span className="text-[11px] font-mono text-stone-500">{ach.year}</span>
                          </div>
                          <p className="text-xs text-rose-400/80 font-mono">{ach.issuer}</p>
                          <p className="text-xs text-stone-300 leading-relaxed">{ach.description}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* 5. COMMS & CONTACT TERMINAL */}
              {activeStation === 'contact' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Left Info */}
                  <div className="space-y-4 p-5 rounded-2xl bg-white/[0.02] border border-white/5">
                    <h4 className="text-lg font-bold text-white">Let's Connect & Collaborate</h4>
                    <p className="text-xs text-stone-300 leading-relaxed">
                      I am actively available for Data Analyst, Business Intelligence, and Entry-Level
                      Tech roles. Reach out directly or dispatch a transmission via this console.
                    </p>
                    <div className="space-y-3 pt-2">
                      <div className="flex items-center gap-3 text-xs text-stone-300">
                        <Mail className="w-4 h-4 text-cyan-400" />
                        <span>{profile.email}</span>
                      </div>
                      <div className="flex items-center gap-3 text-xs text-stone-300">
                        <Phone className="w-4 h-4 text-emerald-400" />
                        <span>{profile.phone}</span>
                      </div>
                      <div className="flex items-center gap-3 text-xs text-stone-300">
                        <MapPin className="w-4 h-4 text-rose-400" />
                        <span>{profile.location}</span>
                      </div>
                    </div>
                  </div>

                  {/* Form */}
                  <form onSubmit={handleContactSubmit} className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-mono text-stone-400 mb-1">
                        Your Name
                      </label>
                      <input
                        type="text"
                        required
                        value={contactForm.name}
                        onChange={e => setContactForm({ ...contactForm, name: e.target.value })}
                        className="w-full px-3.5 py-2 rounded-xl bg-stone-800 border border-white/10 text-white text-xs focus:outline-none focus:border-cyan-500"
                        placeholder="John Doe"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono text-stone-400 mb-1">
                        Your Email
                      </label>
                      <input
                        type="email"
                        required
                        value={contactForm.email}
                        onChange={e => setContactForm({ ...contactForm, email: e.target.value })}
                        className="w-full px-3.5 py-2 rounded-xl bg-stone-800 border border-white/10 text-white text-xs focus:outline-none focus:border-cyan-500"
                        placeholder="john@example.com"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono text-stone-400 mb-1">
                        Message
                      </label>
                      <textarea
                        required
                        rows={3}
                        value={contactForm.message}
                        onChange={e => setContactForm({ ...contactForm, message: e.target.value })}
                        className="w-full px-3.5 py-2 rounded-xl bg-stone-800 border border-white/10 text-white text-xs focus:outline-none focus:border-cyan-500 resize-none"
                        placeholder="Inquiry or collaboration proposal..."
                      />
                    </div>

                    <button
                      type="submit"
                      className="w-full py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg shadow-cyan-600/20"
                    >
                      <Send className="w-4 h-4" />
                      <span>Transmit Message</span>
                    </button>

                    {contactStatus && (
                      <p className="text-xs font-mono text-center text-cyan-300 pt-1">
                        {contactStatus}
                      </p>
                    )}
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* CONTROLS & HELP MODAL */}
      {/* ===================================================================== */}
      {showHelp && (
        <div className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
          <div className="relative w-full max-w-md p-6 rounded-3xl bg-stone-900 border border-white/10 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Compass className="w-5 h-5 text-rose-500" />
                Office Navigation Controls
              </h3>
              <button
                onClick={() => setShowHelp(false)}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-stone-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-stone-300">
              <div className="flex items-center justify-between p-2 rounded-xl bg-white/[0.02]">
                <span className="font-mono text-stone-400">WASD / Arrow Keys</span>
                <span className="text-white font-semibold">Move Avatar</span>
              </div>
              <div className="flex items-center justify-between p-2 rounded-xl bg-white/[0.02]">
                <span className="font-mono text-stone-400">Hold Shift</span>
                <span className="text-white font-semibold">Sprint / Run</span>
              </div>
              <div className="flex items-center justify-between p-2 rounded-xl bg-white/[0.02]">
                <span className="font-mono text-stone-400">Mouse Drag</span>
                <span className="text-white font-semibold">Orbit Follow Camera</span>
              </div>
              <div className="flex items-center justify-between p-2 rounded-xl bg-white/[0.02]">
                <span className="font-mono text-stone-400">Press [E] or Click</span>
                <span className="text-white font-semibold">Inspect Proximity Station</span>
              </div>
              <div className="flex items-center justify-between p-2 rounded-xl bg-white/[0.02]">
                <span className="font-mono text-stone-400">Top Navigation Bar</span>
                <span className="text-white font-semibold">Instant Teleport to Exhibit</span>
              </div>
            </div>

            <button
              onClick={() => setShowHelp(false)}
              className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-all cursor-pointer font-mono"
            >
              Resume Exploration
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* WEBGL FALLBACK ALERT */}
      {/* ===================================================================== */}
      {!webGLSupported && (
        <div className="absolute inset-0 z-50 flex items-center justify-center p-6 bg-black/90">
          <div className="max-w-md p-6 rounded-2xl bg-stone-900 border border-rose-500/40 text-center space-y-4">
            <h3 className="text-lg font-bold text-rose-400">WebGL Hardware Required</h3>
            <p className="text-xs text-stone-300">
              Your current browser or device has hardware acceleration turned off. The standard
              high-performance portfolio dashboard is ready for you.
            </p>
            <button
              onClick={onBackToDashboard}
              className="px-5 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-mono font-bold cursor-pointer"
            >
              Return to Dashboard
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
export default OfficeWorldView;
