import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface SagarHumanoidRig {
  root: THREE.Group;
  pelvis: THREE.Object3D;
  spine: THREE.Object3D;
  neck: THREE.Object3D;
  head: THREE.Object3D;
  shoulderL: THREE.Object3D;
  shoulderR: THREE.Object3D;
  elbowL: THREE.Object3D;
  elbowR: THREE.Object3D;
  handL: THREE.Object3D;
  handR: THREE.Object3D;
  hipL: THREE.Object3D;
  hipR: THREE.Object3D;
  kneeL: THREE.Object3D;
  kneeR: THREE.Object3D;
  footL: THREE.Object3D;
  footR: THREE.Object3D;
  pelvisBaseY: number;
  eyeMeshes: THREE.Object3D[];
  blinkLids: THREE.Mesh[];
  materials: THREE.Material[];
  isLoaded: boolean;
  setOpacity: (opacity: number) => void;
  dispose: () => void;
}

/**
 * Loads Sagar's custom Blender-crafted `sagar-executive-avatar.glb`
 * (smooth Subdivision-Surface sculpted anatomy, real face UV portrait, thick rectangular
 * matte-black glasses, tailored charcoal wool suit, white shirt, bright crimson silk tie,
 * steel wristwatch, and full hierarchical skeletal joints including hands & ankles).
 */
export function createSagarHumanoid(
  loader?: GLTFLoader,
  options: { castShadow?: boolean } = {}
): SagarHumanoidRig {
  const { castShadow = true } = options;
  const root = new THREE.Group();
  root.name = 'SagarExecutiveAvatar';

  const eyeMeshes: THREE.Object3D[] = [];
  const blinkLids: THREE.Mesh[] = [];
  const allMaterials: THREE.Material[] = [];

  const rig: SagarHumanoidRig = {
    root,
    pelvis: new THREE.Group(),
    spine: new THREE.Group(),
    neck: new THREE.Group(),
    head: new THREE.Group(),
    shoulderL: new THREE.Group(),
    shoulderR: new THREE.Group(),
    elbowL: new THREE.Group(),
    elbowR: new THREE.Group(),
    handL: new THREE.Group(),
    handR: new THREE.Group(),
    hipL: new THREE.Group(),
    hipR: new THREE.Group(),
    kneeL: new THREE.Group(),
    kneeR: new THREE.Group(),
    footL: new THREE.Group(),
    footR: new THREE.Group(),
    pelvisBaseY: 0.90,
    eyeMeshes,
    blinkLids,
    materials: allMaterials,
    isLoaded: false,
    setOpacity: (op: number) => {
      allMaterials.forEach((m) => {
        if ('transparent' in m) {
          m.transparent = op < 0.99 || m.name === 'GlassesLens';
          m.opacity = m.name === 'GlassesLens' ? Math.min(0.24, op) : op;
        }
      });
    },
    dispose: () => {
      root.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) {
          (c as THREE.Mesh).geometry?.dispose();
        }
      });
      allMaterials.forEach((m) => m.dispose());
    },
  };

  if (loader) {
    loader.load(
      '/models/sagar-executive-avatar.glb',
      (gltf) => {
        const model = gltf.scene;
        let headMesh: THREE.Mesh | null = null;

        model.traverse((child) => {
          if (child.name === 'Joint_Pelvis') {
            rig.pelvis = child;
            rig.pelvisBaseY = child.position.y > 0.4 ? child.position.y : 0.90;
          }
          if (child.name === 'Joint_Spine') rig.spine = child;
          if (child.name === 'Joint_Neck') rig.neck = child;
          if (child.name === 'Joint_Head') rig.head = child;
          if (child.name === 'Joint_Shoulder_L') rig.shoulderL = child;
          if (child.name === 'Joint_Shoulder_R') rig.shoulderR = child;
          if (child.name === 'Joint_Elbow_L') rig.elbowL = child;
          if (child.name === 'Joint_Elbow_R') rig.elbowR = child;
          if (child.name === 'Joint_Hand_L') rig.handL = child;
          if (child.name === 'Joint_Hand_R') rig.handR = child;
          if (child.name === 'Joint_Hip_L') rig.hipL = child;
          if (child.name === 'Joint_Hip_R') rig.hipR = child;
          if (child.name === 'Joint_Knee_L') rig.kneeL = child;
          if (child.name === 'Joint_Knee_R') rig.kneeR = child;
          if (child.name === 'Joint_Foot_L') rig.footL = child;
          if (child.name === 'Joint_Foot_R') rig.footR = child;

          if (child.name.startsWith('Mesh_EyeSclera') || child.name.startsWith('Mesh_EyePupil')) {
            eyeMeshes.push(child);
          }
          if (child.name === 'Mesh_HumanHead' && (child as THREE.Mesh).isMesh) {
            headMesh = child as THREE.Mesh;
          }

          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            mesh.castShadow = castShadow;
            mesh.receiveShadow = true;
            if (Array.isArray(mesh.material)) {
              allMaterials.push(...mesh.material);
            } else if (mesh.material) {
              allMaterials.push(mesh.material);
            }
          }
        });

        // Subtle anatomical skin-toned eyelids for natural UV-head blinking behind glasses
        if (eyeMeshes.length === 0 && headMesh) {
          const lidGeo = new THREE.PlaneGeometry(0.029, 0.015);
          const lidMat = new THREE.MeshStandardMaterial({
            color: 0xc98c6b,
            roughness: 0.72,
            metalness: 0.02,
            transparent: true,
            opacity: 0.0,
            depthWrite: false,
          });
          allMaterials.push(lidMat);
          [-0.032, 0.032].forEach((xOff, idx) => {
            const lid = new THREE.Mesh(lidGeo, lidMat);
            lid.name = idx === 0 ? 'SkinBlinkLid_L' : 'SkinBlinkLid_R';
            lid.position.set(xOff, 0.095, 0.092);
            lid.rotation.y = xOff < 0 ? -0.14 : 0.14;
            rig.head.add(lid);
            blinkLids.push(lid);
          });
        }

        rig.isLoaded = true;
        root.add(model);
      },
      undefined,
      () => {
        // Silent graceful fallback if GLB fetch is aborted during rapid unmount
      }
    );
  }

  return rig;
}

export interface AvatarPoseInput {
  elapsed: number;
  speedNorm: number; // 0 = idle, ~0.55 = walk, 1.0 = run
  isRunning: boolean;
  isSitting?: boolean;
  isDriving?: boolean;
  steerAngle?: number; // -1..+1 while driving
  throttleNorm?: number; // -1..+1 while driving
  reachAmount?: number; // 0..1 natural hand-reach gesture during object interaction
  isInspectingDesk?: boolean; // gentle leaning / conversational hand state
  headYawTarget?: number;
  headPitchTarget?: number;
}

/**
 * Updates articulated skeletal joints smoothly for lifelike biological motion:
 * - Natural blink cycle + micro-expression
 * - Thoracic breathing & idle weight-shifting
 * - Organic Figure-8 pelvis locomotion, opposing spine twist, phase-lagged elbow bend & heel-toe ankle strike
 * - Authentic seated executive chair posture (zero clipping into backrest or desk)
 * - Natural right-hand reach gesture when opening laptops/doors/books
 * - Seated car-driving steering wheel & pedal posture
 */
export function updateHumanoidPose(rig: SagarHumanoidRig, input: AvatarPoseInput) {
  const {
    elapsed,
    speedNorm,
    isRunning,
    isSitting = false,
    isDriving = false,
    steerAngle = 0,
    throttleNorm = 0,
    reachAmount = 0,
    isInspectingDesk = false,
    headYawTarget = 0,
    headPitchTarget = 0,
  } = input;

  // 1. Biological Eye Blink (~4.4s cadence)
  const blinkMod = elapsed % 4.65;
  const isBlinking = blinkMod > 4.49 && blinkMod < 4.62;
  rig.eyeMeshes.forEach((eye) => {
    eye.scale.z = THREE.MathUtils.lerp(eye.scale.z, isBlinking ? 0.08 : 0.85, 0.55);
  });
  rig.blinkLids.forEach((lid) => {
    const mat = lid.material as THREE.MeshStandardMaterial;
    mat.opacity = THREE.MathUtils.lerp(mat.opacity, isBlinking ? 0.86 : 0.0, 0.58);
  });

  // 2. Physiological Breathing
  const breath = Math.sin(elapsed * 1.62);
  const baseY = rig.pelvisBaseY || 0.90;

  if (isDriving) {
    // Realistic Car Driver Pose: Seated low, knees extended to pedals, both hands gripping steering wheel
    const b = 0.16;
    const roadJitter = Math.sin(elapsed * 22.0) * 0.0025 * Math.min(1, Math.abs(throttleNorm));
    rig.pelvis.position.x = THREE.MathUtils.lerp(rig.pelvis.position.x, -steerAngle * 0.02, b);
    rig.pelvis.position.y = THREE.MathUtils.lerp(rig.pelvis.position.y, baseY - 0.42 + roadJitter, b);
    rig.pelvis.rotation.y = THREE.MathUtils.lerp(rig.pelvis.rotation.y, 0, b);
    rig.pelvis.rotation.z = THREE.MathUtils.lerp(rig.pelvis.rotation.z, -steerAngle * 0.05, b);

    rig.hipL.rotation.x = THREE.MathUtils.lerp(rig.hipL.rotation.x, -1.26, b);
    rig.hipR.rotation.x = THREE.MathUtils.lerp(rig.hipR.rotation.x, -1.24 - Math.max(0, throttleNorm) * 0.08, b);
    rig.kneeL.rotation.x = THREE.MathUtils.lerp(rig.kneeL.rotation.x, 1.04, b);
    rig.kneeR.rotation.x = THREE.MathUtils.lerp(rig.kneeR.rotation.x, 1.02, b);
    rig.footL.rotation.x = THREE.MathUtils.lerp(rig.footL.rotation.x, 0.18, b);
    rig.footR.rotation.x = THREE.MathUtils.lerp(rig.footR.rotation.x, 0.18 + Math.max(0, throttleNorm) * 0.16, b);

    rig.spine.rotation.x = THREE.MathUtils.lerp(rig.spine.rotation.x, -0.09 + breath * 0.01, b);
    rig.spine.rotation.y = THREE.MathUtils.lerp(rig.spine.rotation.y, steerAngle * 0.14, b);
    rig.spine.rotation.z = THREE.MathUtils.lerp(rig.spine.rotation.z, -steerAngle * 0.06, b);

    // Hands holding 10-and-2 position on steering wheel
    const wheelRoll = steerAngle * 0.42;
    rig.shoulderL.rotation.x = THREE.MathUtils.lerp(rig.shoulderL.rotation.x, -1.04 + wheelRoll * 0.35, b);
    rig.shoulderL.rotation.z = THREE.MathUtils.lerp(rig.shoulderL.rotation.z, 0.16, b);
    rig.elbowL.rotation.x = THREE.MathUtils.lerp(rig.elbowL.rotation.x, -0.78, b);
    rig.handL.rotation.x = THREE.MathUtils.lerp(rig.handL.rotation.x, -0.18, b);

    rig.shoulderR.rotation.x = THREE.MathUtils.lerp(rig.shoulderR.rotation.x, -1.04 - wheelRoll * 0.35, b);
    rig.shoulderR.rotation.z = THREE.MathUtils.lerp(rig.shoulderR.rotation.z, -0.16, b);
    rig.elbowR.rotation.x = THREE.MathUtils.lerp(rig.elbowR.rotation.x, -0.78, b);
    rig.handR.rotation.x = THREE.MathUtils.lerp(rig.handR.rotation.x, -0.18, b);

    rig.neck.rotation.y = THREE.MathUtils.lerp(rig.neck.rotation.y, steerAngle * 0.24, 0.12);
    rig.head.rotation.y = THREE.MathUtils.lerp(rig.head.rotation.y, headYawTarget + steerAngle * 0.18, 0.10);
    rig.head.rotation.x = THREE.MathUtils.lerp(rig.head.rotation.x, headPitchTarget - 0.03, 0.10);
    return;
  }

  if (isSitting) {
    // Realistic Executive Seated Pose matching Sagar's 3-panel photo:
    const b = 0.14;
    const talkWave = Math.sin(elapsed * 1.15) * 0.055;
    rig.pelvis.position.x = THREE.MathUtils.lerp(rig.pelvis.position.x, 0, b);
    rig.pelvis.position.y = THREE.MathUtils.lerp(rig.pelvis.position.y, baseY - 0.37, b);
    rig.pelvis.rotation.y = THREE.MathUtils.lerp(rig.pelvis.rotation.y, 0, b);
    rig.pelvis.rotation.z = THREE.MathUtils.lerp(rig.pelvis.rotation.z, 0, b);

    rig.hipL.rotation.x = THREE.MathUtils.lerp(rig.hipL.rotation.x, -1.42, b);
    rig.hipR.rotation.x = THREE.MathUtils.lerp(rig.hipR.rotation.x, -1.42, b);
    rig.kneeL.rotation.x = THREE.MathUtils.lerp(rig.kneeL.rotation.x, 1.40, b);
    rig.kneeR.rotation.x = THREE.MathUtils.lerp(rig.kneeR.rotation.x, 1.40, b);
    rig.footL.rotation.x = THREE.MathUtils.lerp(rig.footL.rotation.x, 0.04, b);
    rig.footR.rotation.x = THREE.MathUtils.lerp(rig.footR.rotation.x, 0.04, b);

    const leanForward = isInspectingDesk ? 0.09 : -0.05;
    rig.spine.rotation.x = THREE.MathUtils.lerp(rig.spine.rotation.x, leanForward + breath * 0.012, b);
    rig.spine.rotation.y = THREE.MathUtils.lerp(rig.spine.rotation.y, Math.sin(elapsed * 0.55) * 0.03, b);
    rig.spine.rotation.z = THREE.MathUtils.lerp(rig.spine.rotation.z, 0, b);

    // Hands: either typing / interacting at desk OR conversational relaxed executive gestures
    const r = Math.max(0, Math.min(1, reachAmount));
    const leftShoulderBase = isInspectingDesk ? -0.45 : -0.24 + talkWave * 0.5;
    const rightShoulderBase = isInspectingDesk ? -0.52 : -0.20 - talkWave * 0.4;
    rig.shoulderL.rotation.x = THREE.MathUtils.lerp(rig.shoulderL.rotation.x, leftShoulderBase, b);
    rig.shoulderL.rotation.z = THREE.MathUtils.lerp(rig.shoulderL.rotation.z, 0.13, b);
    rig.elbowL.rotation.x = THREE.MathUtils.lerp(rig.elbowL.rotation.x, -1.06 + talkWave, b);
    rig.handL.rotation.x = THREE.MathUtils.lerp(rig.handL.rotation.x, 0.10, b);

    rig.shoulderR.rotation.x = THREE.MathUtils.lerp(rig.shoulderR.rotation.x, rightShoulderBase - r * 0.46, b);
    rig.shoulderR.rotation.z = THREE.MathUtils.lerp(rig.shoulderR.rotation.z, -0.15, b);
    rig.elbowR.rotation.x = THREE.MathUtils.lerp(rig.elbowR.rotation.x, -0.96 + r * 0.44 - talkWave * 0.4, b);
    rig.handR.rotation.x = THREE.MathUtils.lerp(rig.handR.rotation.x, 0.18, b);

    rig.neck.rotation.y = THREE.MathUtils.lerp(rig.neck.rotation.y, 0, 0.1);
  } else if (speedNorm > 0.05) {
    // Natural Anatomical Walk / Run Gait Cycle (non-robotic Figure-8 pelvis + spine counter-twist + heel-toe ankles)
    const b = 0.18;
    const freq = isRunning ? 10.4 : 6.6;
    const phase = elapsed * freq;
    const norm = Math.min(1, speedNorm * 1.3);
    const legAmp = (isRunning ? 0.64 : 0.40) * norm;
    const armAmp = (isRunning ? 0.56 : 0.32) * norm;

    const hipAngleL = Math.sin(phase) * legAmp;
    const hipAngleR = Math.sin(phase + Math.PI) * legAmp;

    // Knee bends smoothly behind & on swing through
    const kneeBendL = Math.max(0, Math.cos(phase - 0.35)) * (isRunning ? 0.88 : 0.50);
    const kneeBendR = Math.max(0, Math.cos(phase + Math.PI - 0.35)) * (isRunning ? 0.88 : 0.50);

    // Ankle plantar/dorsiflexion for realistic heel-strike and toe push-off
    const footTiltL = Math.sin(phase - 0.9) * (isRunning ? 0.28 : 0.18) * norm;
    const footTiltR = Math.sin(phase + Math.PI - 0.9) * (isRunning ? 0.28 : 0.18) * norm;

    rig.hipL.rotation.x = THREE.MathUtils.lerp(rig.hipL.rotation.x, hipAngleL, b);
    rig.hipR.rotation.x = THREE.MathUtils.lerp(rig.hipR.rotation.x, hipAngleR, b);
    rig.kneeL.rotation.x = THREE.MathUtils.lerp(rig.kneeL.rotation.x, kneeBendL, b);
    rig.kneeR.rotation.x = THREE.MathUtils.lerp(rig.kneeR.rotation.x, kneeBendR, b);
    rig.footL.rotation.x = THREE.MathUtils.lerp(rig.footL.rotation.x, footTiltL, b);
    rig.footR.rotation.x = THREE.MathUtils.lerp(rig.footR.rotation.x, footTiltR, b);

    // Phase-lagged relaxed arm swing + natural forearm bend
    const r = Math.max(0, Math.min(1, reachAmount));
    const armL = Math.sin(phase + Math.PI - 0.22) * armAmp;
    const armR = Math.sin(phase - 0.22) * armAmp;
    rig.shoulderL.rotation.x = THREE.MathUtils.lerp(rig.shoulderL.rotation.x, armL, b);
    rig.shoulderR.rotation.x = THREE.MathUtils.lerp(rig.shoulderR.rotation.x, armR * (1 - r) - r * 0.78, b);
    rig.shoulderL.rotation.z = THREE.MathUtils.lerp(rig.shoulderL.rotation.z, 0.06, b);
    rig.shoulderR.rotation.z = THREE.MathUtils.lerp(rig.shoulderR.rotation.z, -0.06, b);

    const elbowBendBase = isRunning ? -0.96 : -0.34;
    const elbowLagL = elbowBendBase - Math.max(0, -armL) * 0.45;
    const elbowLagR = (elbowBendBase - Math.max(0, -armR) * 0.45) * (1 - r) - r * 0.48;
    rig.elbowL.rotation.x = THREE.MathUtils.lerp(rig.elbowL.rotation.x, elbowLagL, b);
    rig.elbowR.rotation.x = THREE.MathUtils.lerp(rig.elbowR.rotation.x, elbowLagR, b);
    rig.handL.rotation.x = THREE.MathUtils.lerp(rig.handL.rotation.x, Math.sin(phase - 0.4) * 0.08, b);
    rig.handR.rotation.x = THREE.MathUtils.lerp(rig.handR.rotation.x, Math.sin(phase + Math.PI - 0.4) * 0.08 + r * 0.22, b);

    // Figure-8 pelvis locomotion & opposing torso counter-twist
    const gaitBob = Math.abs(Math.sin(phase)) * (isRunning ? 0.040 : 0.020) * norm;
    rig.pelvis.position.y = THREE.MathUtils.lerp(rig.pelvis.position.y, baseY + gaitBob, b);
    rig.pelvis.position.x = THREE.MathUtils.lerp(rig.pelvis.position.x, Math.cos(phase) * (isRunning ? 0.016 : 0.011) * norm, b);
    rig.pelvis.rotation.y = THREE.MathUtils.lerp(rig.pelvis.rotation.y, Math.sin(phase) * 0.075 * norm, b);
    rig.pelvis.rotation.z = THREE.MathUtils.lerp(rig.pelvis.rotation.z, Math.cos(phase) * (isRunning ? 0.042 : 0.026) * norm, b);

    rig.spine.rotation.x = THREE.MathUtils.lerp(rig.spine.rotation.x, isRunning ? 0.11 : 0.035, b);
    rig.spine.rotation.y = THREE.MathUtils.lerp(rig.spine.rotation.y, -Math.sin(phase) * 0.070 * norm, b);
    rig.spine.rotation.z = THREE.MathUtils.lerp(rig.spine.rotation.z, -Math.cos(phase) * 0.022 * norm, b);
    rig.neck.rotation.y = THREE.MathUtils.lerp(rig.neck.rotation.y, Math.sin(phase) * 0.020 * norm, b);
  } else {
    // Calm Standing Idle Posture with Subtle Organic Weight-Shift & Optional Hand Reach
    const b = 0.12;
    const r = Math.max(0, Math.min(1, reachAmount));
    const weightShift = Math.sin(elapsed * 0.42);
    const hipShift = weightShift * 0.014;

    rig.pelvis.position.y = THREE.MathUtils.lerp(rig.pelvis.position.y, baseY + breath * 0.006, b);
    rig.pelvis.position.x = THREE.MathUtils.lerp(rig.pelvis.position.x, hipShift, b);
    rig.pelvis.rotation.y = THREE.MathUtils.lerp(rig.pelvis.rotation.y, weightShift * 0.024, b);
    rig.pelvis.rotation.z = THREE.MathUtils.lerp(rig.pelvis.rotation.z, weightShift * 0.018, b);

    rig.hipL.rotation.x = THREE.MathUtils.lerp(rig.hipL.rotation.x, 0.012 * breath, b);
    rig.hipR.rotation.x = THREE.MathUtils.lerp(rig.hipR.rotation.x, -0.012 * breath, b);
    rig.kneeL.rotation.x = THREE.MathUtils.lerp(rig.kneeL.rotation.x, Math.max(0.015, 0.03 - weightShift * 0.02), b);
    rig.kneeR.rotation.x = THREE.MathUtils.lerp(rig.kneeR.rotation.x, Math.max(0.015, 0.03 + weightShift * 0.02), b);
    rig.footL.rotation.x = THREE.MathUtils.lerp(rig.footL.rotation.x, 0, b);
    rig.footR.rotation.x = THREE.MathUtils.lerp(rig.footR.rotation.x, 0, b);

    rig.shoulderL.rotation.x = THREE.MathUtils.lerp(rig.shoulderL.rotation.x, 0.025 + breath * 0.012, b);
    rig.shoulderR.rotation.x = THREE.MathUtils.lerp(rig.shoulderR.rotation.x, (-0.025 - breath * 0.012) * (1 - r) - r * 0.82, b);
    rig.shoulderL.rotation.z = THREE.MathUtils.lerp(rig.shoulderL.rotation.z, 0.055, b);
    rig.shoulderR.rotation.z = THREE.MathUtils.lerp(rig.shoulderR.rotation.z, -0.055 - r * 0.06, b);

    rig.elbowL.rotation.x = THREE.MathUtils.lerp(rig.elbowL.rotation.x, -0.15, b);
    rig.elbowR.rotation.x = THREE.MathUtils.lerp(rig.elbowR.rotation.x, -0.15 * (1 - r) - r * 0.50, b);
    rig.handL.rotation.x = THREE.MathUtils.lerp(rig.handL.rotation.x, 0.02, b);
    rig.handR.rotation.x = THREE.MathUtils.lerp(rig.handR.rotation.x, 0.02 + r * 0.24, b);

    rig.spine.rotation.x = THREE.MathUtils.lerp(rig.spine.rotation.x, breath * 0.012 + r * 0.08, b);
    rig.spine.rotation.y = THREE.MathUtils.lerp(rig.spine.rotation.y, -weightShift * 0.022 - r * 0.08, b);
    rig.spine.rotation.z = THREE.MathUtils.lerp(rig.spine.rotation.z, -weightShift * 0.012, b);
    rig.neck.rotation.y = THREE.MathUtils.lerp(rig.neck.rotation.y, 0, 0.08);
  }

  // Subtle idle micro-glance + look target
  const idleMicroYaw = speedNorm < 0.05 && !isSitting ? Math.sin(elapsed * 0.55) * 0.05 : 0;
  rig.head.rotation.y = THREE.MathUtils.lerp(rig.head.rotation.y, headYawTarget + idleMicroYaw, 0.09);
  rig.head.rotation.x = THREE.MathUtils.lerp(rig.head.rotation.x, headPitchTarget - (isBlinking ? 0.018 : 0), 0.10);
}
