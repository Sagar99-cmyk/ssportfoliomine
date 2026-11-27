import * as THREE from 'three';

export type OfficeInteractableId =
  | 'laptop'
  | 'phone'
  | 'resume'
  | 'monitors'
  | 'bookshelf'
  | 'photo'
  | 'lamp';

export interface InteractiveZoneSpec {
  id: OfficeInteractableId;
  objectLabel: string;
  hintAction: string;
  zoneCenter: THREE.Vector3;
  radius: number;
  cameraPos: THREE.Vector3;
  cameraLookAt: THREE.Vector3;
}

export interface ColliderAABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/**
 * Spatial interaction zones synced precisely with `personal-office.glb` Blender coordinates.
 * Conversion rule (glTF Y-up): Three(x, y, z) = Blender(X, Z, -Y)
 */
export const INTERACTION_ZONES: InteractiveZoneSpec[] = [
  {
    id: 'laptop',
    objectLabel: 'Laptop',
    hintAction: 'Press E or Click to open Projects',
    zoneCenter: new THREE.Vector3(-0.35, 0.8, -1.45),
    radius: 1.55,
    cameraPos: new THREE.Vector3(-0.35, 1.15, -0.96),
    cameraLookAt: new THREE.Vector3(-0.35, 0.88, -1.72),
  },
  {
    id: 'phone',
    objectLabel: 'Phone',
    hintAction: 'Press E or Click to view Contacts',
    zoneCenter: new THREE.Vector3(-0.82, 0.8, -1.32),
    radius: 1.35,
    cameraPos: new THREE.Vector3(-0.82, 1.08, -0.84),
    cameraLookAt: new THREE.Vector3(-0.82, 0.90, -1.30),
  },
  {
    id: 'resume',
    objectLabel: 'Resume Book',
    hintAction: 'Press E or Click to read CV',
    zoneCenter: new THREE.Vector3(0.20, 0.8, -1.35),
    radius: 1.45,
    cameraPos: new THREE.Vector3(0.18, 1.24, -1.04),
    cameraLookAt: new THREE.Vector3(0.18, 0.76, -1.44),
  },
  {
    id: 'lamp',
    objectLabel: 'Desk Lamp',
    hintAction: 'Press E or Click to switch lamp',
    zoneCenter: new THREE.Vector3(-1.05, 0.8, -1.65),
    radius: 1.35,
    cameraPos: new THREE.Vector3(-1.05, 1.18, -1.15),
    cameraLookAt: new THREE.Vector3(-0.92, 0.95, -1.76),
  },
  {
    id: 'monitors',
    objectLabel: 'Analytics Monitors',
    hintAction: 'Press E or Click to open Dashboards',
    zoneCenter: new THREE.Vector3(3.30, 0.8, 1.55),
    radius: 1.85,
    cameraPos: new THREE.Vector3(2.82, 1.16, 1.55),
    cameraLookAt: new THREE.Vector3(4.02, 1.06, 1.55),
  },
  {
    id: 'bookshelf',
    objectLabel: 'Bookshelf & Certificates',
    hintAction: 'Press E or Click to inspect Education & NCC',
    zoneCenter: new THREE.Vector3(-3.30, 1.2, -0.40),
    radius: 2.15,
    cameraPos: new THREE.Vector3(-2.15, 1.52, -0.95),
    cameraLookAt: new THREE.Vector3(-4.28, 1.46, -1.15),
  },
  {
    id: 'photo',
    objectLabel: 'Photo Frame',
    hintAction: 'Press E or Click to read About Me',
    zoneCenter: new THREE.Vector3(3.45, 1.4, -1.35),
    radius: 1.85,
    cameraPos: new THREE.Vector3(3.05, 1.76, -1.35),
    cameraLookAt: new THREE.Vector3(4.42, 1.76, -1.35),
  },
];

/**
 * Lightweight AABB collision volumes keeping the avatar naturally out of desks, walls, shelves & chairs.
 */
export const OFFICE_COLLIDERS: ColliderAABB[] = [
  // Primary Executive Desk (X: -1.33..+0.63, Z: -2.10..-1.20)
  { minX: -1.42, maxX: 0.72, minZ: -2.18, maxZ: -1.12 },
  // Swivel Chair behind desk
  { minX: 0.50, maxX: 1.25, minZ: -2.75, maxZ: -2.05 },
  // West Floor-to-Ceiling Bookshelf
  { minX: -4.48, maxX: -3.88, minZ: -1.48, maxZ: 1.48 },
  // East Dual-Monitor Workstation Desk & Chair
  { minX: 3.38, maxX: 4.38, minZ: 0.58, maxZ: 2.52 },
  { minX: 2.75, maxX: 3.45, minZ: 1.80, maxZ: 2.50 },
  // East Credenza beneath Photo Frame
  { minX: 3.74, maxX: 4.46, minZ: -2.18, maxZ: -0.52 },
  // Corner Indoor Plants & Floor Lamp
  { minX: -3.55, maxX: -2.85, minZ: -3.72, maxZ: -2.98 },
  { minX: 2.90, maxX: 3.60, minZ: -3.72, maxZ: -2.98 },
  { minX: 3.75, maxX: 4.35, minZ: -2.75, maxZ: -2.15 },
];

/**
 * Resolves avatar position smoothly against room walls and furniture AABBs (sliding along surfaces cleanly).
 */
export function resolveOfficeCollision(
  nextPos: THREE.Vector3,
  radius = 0.34
): THREE.Vector3 {
  const clamped = nextPos.clone();

  // Room Inner Perimeter Bounds (9.0m x 8.2m room -> safe interior +/-3.95 x +/-3.65)
  clamped.x = Math.max(-3.98 + radius, Math.min(3.98 - radius, clamped.x));
  clamped.z = Math.max(-3.65 + radius, Math.min(3.65 - radius, clamped.z));

  for (const box of OFFICE_COLLIDERS) {
    const expandedMinX = box.minX - radius;
    const expandedMaxX = box.maxX + radius;
    const expandedMinZ = box.minZ - radius;
    const expandedMaxZ = box.maxZ + radius;

    if (
      clamped.x > expandedMinX &&
      clamped.x < expandedMaxX &&
      clamped.z > expandedMinZ &&
      clamped.z < expandedMaxZ
    ) {
      // Push out along minimum penetration axis for smooth wall/desk sliding
      const dLeft = Math.abs(clamped.x - expandedMinX);
      const dRight = Math.abs(expandedMaxX - clamped.x);
      const dBack = Math.abs(clamped.z - expandedMinZ);
      const dFront = Math.abs(expandedMaxZ - clamped.z);
      const minD = Math.min(dLeft, dRight, dBack, dFront);

      if (minD === dLeft) clamped.x = expandedMinX;
      else if (minD === dRight) clamped.x = expandedMaxX;
      else if (minD === dBack) clamped.z = expandedMinZ;
      else clamped.z = expandedMaxZ;
    }
  }

  return clamped;
}

/**
 * Finds the nearest interactive zone within interaction radius.
 */
export function findNearestZone(avatarPos: THREE.Vector3): InteractiveZoneSpec | null {
  let best: InteractiveZoneSpec | null = null;
  let bestDist = Infinity;

  for (const zone of INTERACTION_ZONES) {
    const dist = Math.hypot(
      avatarPos.x - zone.zoneCenter.x,
      avatarPos.z - zone.zoneCenter.z
    );
    if (dist <= zone.radius && dist < bestDist) {
      bestDist = dist;
      best = zone;
    }
  }

  return best;
}
