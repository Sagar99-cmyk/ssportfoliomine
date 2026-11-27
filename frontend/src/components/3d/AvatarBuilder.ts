import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface SagarHumanoidRig {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  leftShoulder: THREE.Group;
  rightShoulder: THREE.Group;
  leftHip: THREE.Group;
  rightHip: THREE.Group;
  dispose: () => void;
}

/**
 * Constructs a proportioned humanoid figure (1.76m tall) reusing the project's
 * `/models/sagar-avatar.glb` sculpted head mesh with tailored charcoal suit attire
 * and crimson tie, rigged with articulated joints for smooth Idle / Walk / Run / Interact motion.
 */
export function createSagarHumanoid(
  loader?: GLTFLoader,
  options: { castShadow?: boolean; silhouetteRim?: boolean } = {}
): SagarHumanoidRig {
  const { castShadow = true, silhouetteRim = false } = options;
  const root = new THREE.Group();
  root.name = 'SagarHumanoidAvatar';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const suitMat = new THREE.MeshStandardMaterial({
    color: silhouetteRim ? 0x111216 : 0x181a22,
    roughness: 0.72,
    metalness: 0.14,
  });
  const trouserMat = new THREE.MeshStandardMaterial({
    color: 0x12141a,
    roughness: 0.78,
    metalness: 0.08,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: 0xf4f4f5,
    roughness: 0.55,
    metalness: 0.04,
  });
  const tieMat = new THREE.MeshStandardMaterial({
    color: 0x9f1239,
    roughness: 0.32,
    metalness: 0.25,
    emissive: silhouetteRim ? 0x4c0519 : 0x000000,
    emissiveIntensity: silhouetteRim ? 0.35 : 0,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xc89270,
    roughness: 0.58,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x151210,
    roughness: 0.88,
    metalness: 0.05,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: 0x0d0d10,
    roughness: 0.35,
    metalness: 0.25,
  });

  materials.push(suitMat, trouserMat, shirtMat, tieMat, skinMat, hairMat, shoeMat);

  // Hips (approx 0.88m off floor)
  const hips = new THREE.Group();
  hips.position.set(0, 0.88, 0);
  root.add(hips);

  const pelvisGeo = new THREE.BoxGeometry(0.32, 0.14, 0.20);
  geometries.push(pelvisGeo);
  const pelvis = new THREE.Mesh(pelvisGeo, trouserMat);
  pelvis.castShadow = castShadow;
  hips.add(pelvis);

  // Torso (waist -> shoulders: 0.50m)
  const torso = new THREE.Group();
  torso.position.set(0, 0.06, 0);
  hips.add(torso);

  const chestGeo = new THREE.CylinderGeometry(0.19, 0.155, 0.48, 16);
  chestGeo.scale(1.18, 1.0, 0.72);
  geometries.push(chestGeo);
  const chest = new THREE.Mesh(chestGeo, suitMat);
  chest.position.y = 0.25;
  chest.castShadow = castShadow;
  torso.add(chest);

  // Shirt V-front + Crimson Tie
  const shirtGeo = new THREE.BoxGeometry(0.11, 0.30, 0.025);
  geometries.push(shirtGeo);
  const shirt = new THREE.Mesh(shirtGeo, shirtMat);
  shirt.position.set(0, 0.32, 0.13);
  torso.add(shirt);

  const tieGeo = new THREE.BoxGeometry(0.042, 0.26, 0.015);
  geometries.push(tieGeo);
  const tie = new THREE.Mesh(tieGeo, tieMat);
  tie.position.set(0, 0.30, 0.145);
  torso.add(tie);

  // Neck & Head
  const neck = new THREE.Group();
  neck.position.set(0, 0.50, 0);
  torso.add(neck);

  const neckGeo = new THREE.CylinderGeometry(0.055, 0.065, 0.11, 12);
  geometries.push(neckGeo);
  const neckMesh = new THREE.Mesh(neckGeo, skinMat);
  neckMesh.position.y = 0.04;
  neckMesh.castShadow = castShadow;
  neck.add(neckMesh);

  const head = new THREE.Group();
  head.position.set(0, 0.12, 0);
  neck.add(head);

  // Fallback low-poly sculpted head (replaced / augmented cleanly by sagar-avatar.glb when loaded)
  const fallbackHeadGeo = new THREE.SphereGeometry(0.11, 20, 18);
  fallbackHeadGeo.scale(0.88, 1.12, 0.96);
  geometries.push(fallbackHeadGeo);
  const fallbackHead = new THREE.Mesh(fallbackHeadGeo, skinMat);
  fallbackHead.position.y = 0.11;
  fallbackHead.castShadow = castShadow;
  head.add(fallbackHead);

  const hairCapGeo = new THREE.SphereGeometry(0.114, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56);
  hairCapGeo.scale(0.90, 1.12, 0.98);
  geometries.push(hairCapGeo);
  const hairCap = new THREE.Mesh(hairCapGeo, hairMat);
  hairCap.position.set(0, 0.125, -0.008);
  hairCap.castShadow = castShadow;
  head.add(hairCap);

  // Reuse existing Blender avatar head mesh from public/models/sagar-avatar.glb
  if (loader) {
    loader.load(
      '/models/sagar-avatar.glb',
      (gltf) => {
        const avatarScene = gltf.scene;
        const box = new THREE.Box3().setFromObject(avatarScene);
        const size = new THREE.Vector3();
        box.getSize(size);
        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        // Scale head geometry neatly to realistic 0.24m height
        const normScale = 0.24 / maxDim;
        avatarScene.scale.setScalar(normScale);

        const center = new THREE.Vector3();
        box.getCenter(center);
        avatarScene.position.set(-center.x * normScale, 0.11 - center.y * normScale, -center.z * normScale);

        avatarScene.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            mesh.castShadow = castShadow;
            mesh.material = skinMat;
          }
        });
        fallbackHead.visible = false;
        head.add(avatarScene);
      },
      undefined,
      () => {
        // Keep clean sculpted fallback head quietly if fetch skipped
      }
    );
  }

  // Shoulders & Arms
  const armGeo = new THREE.CylinderGeometry(0.048, 0.038, 0.54, 12);
  geometries.push(armGeo);
  const handGeo = new THREE.SphereGeometry(0.04, 10, 10);
  geometries.push(handGeo);

  const createArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.24, 0.45, 0);
    torso.add(shoulder);

    const sleeve = new THREE.Mesh(armGeo, suitMat);
    sleeve.position.y = -0.25;
    sleeve.castShadow = castShadow;
    shoulder.add(sleeve);

    const hand = new THREE.Mesh(handGeo, skinMat);
    hand.position.y = -0.54;
    hand.castShadow = castShadow;
    shoulder.add(hand);

    return shoulder;
  };

  const leftShoulder = createArm(-1);
  const rightShoulder = createArm(1);

  // Hips & Legs
  const legGeo = new THREE.CylinderGeometry(0.072, 0.052, 0.80, 12);
  geometries.push(legGeo);
  const shoeGeo = new THREE.BoxGeometry(0.09, 0.065, 0.22);
  geometries.push(shoeGeo);

  const createLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.10, -0.04, 0);
    hips.add(hip);

    const leg = new THREE.Mesh(legGeo, trouserMat);
    leg.position.y = -0.40;
    leg.castShadow = castShadow;
    hip.add(leg);

    const shoe = new THREE.Mesh(shoeGeo, shoeMat);
    shoe.position.set(0, -0.81, 0.04);
    shoe.castShadow = castShadow;
    hip.add(shoe);

    return hip;
  };

  const leftHip = createLeg(-1);
  const rightHip = createLeg(1);

  return {
    root,
    hips,
    torso,
    neck,
    head,
    leftShoulder,
    rightShoulder,
    leftHip,
    rightHip,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

/**
 * Updates skeletal joint poses smoothly across Idle, Walk, Run, and subtle look/react states.
 */
export function updateHumanoidPose(
  rig: SagarHumanoidRig,
  elapsed: number,
  speedNorm: number, // 0 = idle, ~0.55 = walk, 1.0 = run
  isRunning: boolean,
  headYawTarget = 0,
  headPitchTarget = 0,
  blend = 0.14
) {
  if (speedNorm > 0.04) {
    const freq = isRunning ? 10.8 : 7.0;
    const phase = elapsed * freq;
    const stride = isRunning ? 0.68 : 0.44;
    const armStride = isRunning ? 0.62 : 0.36;

    const legAngle = Math.sin(phase) * stride * Math.min(1, speedNorm * 1.4);
    const armAngle = Math.sin(phase) * armStride * Math.min(1, speedNorm * 1.4);

    rig.leftHip.rotation.x = THREE.MathUtils.lerp(rig.leftHip.rotation.x, legAngle, blend);
    rig.rightHip.rotation.x = THREE.MathUtils.lerp(rig.rightHip.rotation.x, -legAngle, blend);
    rig.leftShoulder.rotation.x = THREE.MathUtils.lerp(rig.leftShoulder.rotation.x, -armAngle, blend);
    rig.rightShoulder.rotation.x = THREE.MathUtils.lerp(rig.rightShoulder.rotation.x, armAngle, blend);
    rig.leftShoulder.rotation.z = THREE.MathUtils.lerp(rig.leftShoulder.rotation.z, 0.06, blend);
    rig.rightShoulder.rotation.z = THREE.MathUtils.lerp(rig.rightShoulder.rotation.z, -0.06, blend);

    // Natural vertical gait bounce + forward lean when running
    const bob = Math.abs(Math.sin(phase)) * (isRunning ? 0.045 : 0.025);
    rig.hips.position.y = THREE.MathUtils.lerp(rig.hips.position.y, 0.88 + bob, blend);
    rig.torso.rotation.x = THREE.MathUtils.lerp(rig.torso.rotation.x, isRunning ? 0.11 : 0.04, blend);
  } else {
    // Calm natural idle breathing + slight weight shift
    const breath = Math.sin(elapsed * 1.65);
    rig.leftHip.rotation.x = THREE.MathUtils.lerp(rig.leftHip.rotation.x, 0.02 * breath, 0.1);
    rig.rightHip.rotation.x = THREE.MathUtils.lerp(rig.rightHip.rotation.x, -0.02 * breath, 0.1);
    rig.leftShoulder.rotation.x = THREE.MathUtils.lerp(rig.leftShoulder.rotation.x, -0.02 + breath * 0.015, 0.1);
    rig.rightShoulder.rotation.x = THREE.MathUtils.lerp(rig.rightShoulder.rotation.x, 0.02 - breath * 0.015, 0.1);
    rig.leftShoulder.rotation.z = THREE.MathUtils.lerp(rig.leftShoulder.rotation.z, 0.045, 0.1);
    rig.rightShoulder.rotation.z = THREE.MathUtils.lerp(rig.rightShoulder.rotation.z, -0.045, 0.1);
    rig.hips.position.y = THREE.MathUtils.lerp(rig.hips.position.y, 0.88 + breath * 0.008, 0.1);
    rig.torso.rotation.x = THREE.MathUtils.lerp(rig.torso.rotation.x, breath * 0.01, 0.1);
  }

  // Smooth natural head turning / reaction
  rig.head.rotation.y = THREE.MathUtils.lerp(rig.head.rotation.y, headYawTarget, 0.08);
  rig.head.rotation.x = THREE.MathUtils.lerp(rig.head.rotation.x, headPitchTarget, 0.08);
}
