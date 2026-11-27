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
  hipL: THREE.Object3D;
  hipR: THREE.Object3D;
  kneeL: THREE.Object3D;
  kneeR: THREE.Object3D;
  eyeMeshes: THREE.Object3D[];
  materials: THREE.Material[];
  setOpacity: (opacity: number) => void;
  dispose: () => void;
}

/**
 * Loads Sagar's custom Blender-crafted `sagar-executive-avatar.glb`
 * (charcoal suit, bright crimson silk tie, white shirt, thick black rectangular glasses,
 * wristwatch, and articulated pelvis/spine/shoulders/elbows/hips/knees for walking & sitting).
 */
export function createSagarHumanoid(
  loader?: GLTFLoader,
  options: { castShadow?: boolean } = {}
): SagarHumanoidRig {
  const { castShadow = true } = options;
  const root = new THREE.Group();
  root.name = 'SagarExecutiveAvatar';

  const eyeMeshes: THREE.Object3D[] = [];
  const allMaterials: THREE.Material[] = [];

  // Create safe fallback placeholder skeleton references immediately so pose math never breaks before GLB finishes loading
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
    hipL: new THREE.Group(),
    hipR: new THREE.Group(),
    kneeL: new THREE.Group(),
    kneeR: new THREE.Group(),
    eyeMeshes,
    materials: allMaterials,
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
        model.traverse((child) => {
          if (child.name === 'Joint_Pelvis') rig.pelvis = child;
          if (child.name === 'Joint_Spine') rig.spine = child;
          if (child.name === 'Joint_Neck') rig.neck = child;
          if (child.name === 'Joint_Head') rig.head = child;
          if (child.name === 'Joint_Shoulder_L') rig.shoulderL = child;
          if (child.name === 'Joint_Shoulder_R') rig.shoulderR = child;
          if (child.name === 'Joint_Elbow_L') rig.elbowL = child;
          if (child.name === 'Joint_Elbow_R') rig.elbowR = child;
          if (child.name === 'Joint_Hip_L') rig.hipL = child;
          if (child.name === 'Joint_Hip_R') rig.hipR = child;
          if (child.name === 'Joint_Knee_L') rig.kneeL = child;
          if (child.name === 'Joint_Knee_R') rig.kneeR = child;

          if (child.name.startsWith('Mesh_EyeSclera') || child.name.startsWith('Mesh_EyePupil')) {
            eyeMeshes.push(child);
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
  headYawTarget?: number;
  headPitchTarget?: number;
}

/**
 * Updates articulated joints smoothly for biological breathing, eye blinking,
 * natural walk/run knee & elbow swing, and seated executive posture matching Sagar's photo.
 */
export function updateHumanoidPose(rig: SagarHumanoidRig, input: AvatarPoseInput) {
  const {
    elapsed,
    speedNorm,
    isRunning,
    isSitting = false,
    headYawTarget = 0,
    headPitchTarget = 0,
  } = input;

  // Biological Eye Blink Cycle (~4.5s intervals)
  const blinkMod = elapsed % 4.8;
  const isBlinking = blinkMod > 4.66 && blinkMod < 4.79;
  rig.eyeMeshes.forEach((eye) => {
    eye.scale.z = THREE.MathUtils.lerp(eye.scale.z, isBlinking ? 0.08 : 0.85, 0.55);
  });

  // Calm Thoracic Biological Breathing
  const breath = Math.sin(elapsed * 1.65);

  if (isSitting) {
    // Realistic Executive Seated Pose matching uploaded 3-panel photo:
    // Thighs bent forward (-X rotation ~ -1.44 rad), Shins straight down (Knee +X ~ +1.44 rad),
    // Torso relaxed slightly back, relaxed forearms & natural gentle gesture!
    const b = 0.14;
    rig.pelvis.position.y = THREE.MathUtils.lerp(rig.pelvis.position.y, 0.52, b);
    rig.hipL.rotation.x = THREE.MathUtils.lerp(rig.hipL.rotation.x, -1.44, b);
    rig.hipR.rotation.x = THREE.MathUtils.lerp(rig.hipR.rotation.x, -1.44, b);
    rig.kneeL.rotation.x = THREE.MathUtils.lerp(rig.kneeL.rotation.x, 1.42, b);
    rig.kneeR.rotation.x = THREE.MathUtils.lerp(rig.kneeR.rotation.x, 1.42, b);

    rig.spine.rotation.x = THREE.MathUtils.lerp(rig.spine.rotation.x, -0.07 + breath * 0.012, b);

    // Relaxed natural hand gestures like sitting conversation pose
    const talkWave = Math.sin(elapsed * 1.15) * 0.06;
    rig.shoulderL.rotation.x = THREE.MathUtils.lerp(rig.shoulderL.rotation.x, -0.25 + talkWave * 0.5, b);
    rig.shoulderL.rotation.z = THREE.MathUtils.lerp(rig.shoulderL.rotation.z, 0.14, b);
    rig.elbowL.rotation.x = THREE.MathUtils.lerp(rig.elbowL.rotation.x, -1.08 + talkWave, b);

    rig.shoulderR.rotation.x = THREE.MathUtils.lerp(rig.shoulderR.rotation.x, -0.18, b);
    rig.shoulderR.rotation.z = THREE.MathUtils.lerp(rig.shoulderR.rotation.z, -0.18, b);
    rig.elbowR.rotation.x = THREE.MathUtils.lerp(rig.elbowR.rotation.x, -0.95 - talkWave * 0.4, b);
  } else if (speedNorm > 0.05) {
    // Natural Walk / Run Cycle with articulated Knee & Elbow flexion
    const b = 0.16;
    const freq = isRunning ? 10.6 : 7.0;
    const phase = elapsed * freq;
    const legAmp = (isRunning ? 0.65 : 0.42) * Math.min(1, speedNorm * 1.35);
    const armAmp = (isRunning ? 0.58 : 0.34) * Math.min(1, speedNorm * 1.35);

    const hipAngleL = Math.sin(phase) * legAmp;
    const hipAngleR = Math.sin(phase + Math.PI) * legAmp;

    // Bend knee cleanly during forward swing phase
    const kneeBendL = Math.max(0, Math.cos(phase)) * (isRunning ? 0.85 : 0.48);
    const kneeBendR = Math.max(0, Math.cos(phase + Math.PI)) * (isRunning ? 0.85 : 0.48);

    rig.hipL.rotation.x = THREE.MathUtils.lerp(rig.hipL.rotation.x, hipAngleL, b);
    rig.hipR.rotation.x = THREE.MathUtils.lerp(rig.hipR.rotation.x, hipAngleR, b);
    rig.kneeL.rotation.x = THREE.MathUtils.lerp(rig.kneeL.rotation.x, kneeBendL, b);
    rig.kneeR.rotation.x = THREE.MathUtils.lerp(rig.kneeR.rotation.x, kneeBendR, b);

    rig.shoulderL.rotation.x = THREE.MathUtils.lerp(rig.shoulderL.rotation.x, -hipAngleL * 0.82, b);
    rig.shoulderR.rotation.x = THREE.MathUtils.lerp(rig.shoulderR.rotation.x, -hipAngleR * 0.82, b);
    rig.shoulderL.rotation.z = THREE.MathUtils.lerp(rig.shoulderL.rotation.z, 0.06, b);
    rig.shoulderR.rotation.z = THREE.MathUtils.lerp(rig.shoulderR.rotation.z, -0.06, b);

    rig.elbowL.rotation.x = THREE.MathUtils.lerp(rig.elbowL.rotation.x, isRunning ? -0.95 : -0.32, b);
    rig.elbowR.rotation.x = THREE.MathUtils.lerp(rig.elbowR.rotation.x, isRunning ? -0.95 : -0.32, b);

    const gaitBob = Math.abs(Math.sin(phase)) * (isRunning ? 0.042 : 0.022);
    rig.pelvis.position.y = THREE.MathUtils.lerp(rig.pelvis.position.y, 0.90 + gaitBob, b);
    rig.spine.rotation.x = THREE.MathUtils.lerp(rig.spine.rotation.x, isRunning ? 0.12 : 0.04, b);
  } else {
    // Calm Standing Idle Posture
    const b = 0.12;
    rig.pelvis.position.y = THREE.MathUtils.lerp(rig.pelvis.position.y, 0.90 + breath * 0.006, b);
    rig.hipL.rotation.x = THREE.MathUtils.lerp(rig.hipL.rotation.x, 0.01 * breath, b);
    rig.hipR.rotation.x = THREE.MathUtils.lerp(rig.hipR.rotation.x, -0.01 * breath, b);
    rig.kneeL.rotation.x = THREE.MathUtils.lerp(rig.kneeL.rotation.x, 0.02, b);
    rig.kneeR.rotation.x = THREE.MathUtils.lerp(rig.kneeR.rotation.x, 0.02, b);

    rig.shoulderL.rotation.x = THREE.MathUtils.lerp(rig.shoulderL.rotation.x, 0.03 + breath * 0.012, b);
    rig.shoulderR.rotation.x = THREE.MathUtils.lerp(rig.shoulderR.rotation.x, -0.03 - breath * 0.012, b);
    rig.shoulderL.rotation.z = THREE.MathUtils.lerp(rig.shoulderL.rotation.z, 0.06, b);
    rig.shoulderR.rotation.z = THREE.MathUtils.lerp(rig.shoulderR.rotation.z, -0.06, b);

    rig.elbowL.rotation.x = THREE.MathUtils.lerp(rig.elbowL.rotation.x, -0.14, b);
    rig.elbowR.rotation.x = THREE.MathUtils.lerp(rig.elbowR.rotation.x, -0.14, b);
    rig.spine.rotation.x = THREE.MathUtils.lerp(rig.spine.rotation.x, breath * 0.012, b);
  }

  // Natural Smooth Head Turn
  rig.head.rotation.y = THREE.MathUtils.lerp(rig.head.rotation.y, headYawTarget, 0.09);
  rig.head.rotation.x = THREE.MathUtils.lerp(rig.head.rotation.x, headPitchTarget, 0.09);
}
