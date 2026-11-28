import * as THREE from 'three';

export type OfficeInteractableId =
  | 'laptop'
  | 'phone'
  | 'resume'
  | 'monitors'
  | 'bookshelf'
  | 'photo'
  | 'lamp'
  | 'chair'
  | 'backdoor'
  | 'car';

export type MovablePropId = 'laptop' | 'phone' | 'resume' | 'mug' | 'pencup' | 'deskplant';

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

export const EXECUTIVE_CHAIR_SIT_POS = new THREE.Vector3(-0.35, 0, -2.49);
export const INITIAL_CAR_POS = new THREE.Vector3(3.4, 0, 9.8);
export const INITIAL_CAR_HEADING = Math.PI * 0.44; // Angled gracefully across the front stone driveway facing east-south-east

/**
 * Spatial interaction zones aligned precisely with `personal-office.glb` and `luxury-car.glb`.
 */
export const INTERACTION_ZONES: InteractiveZoneSpec[] = [
  {
    id: 'laptop',
    objectLabel: 'MacBook Pro — Projects',
    hintAction: 'Press E or Click to browse live Projects on screen',
    zoneCenter: new THREE.Vector3(-0.35, 0.8, -1.55),
    radius: 1.55,
    cameraPos: new THREE.Vector3(-0.35, 1.07, -1.08),
    cameraLookAt: new THREE.Vector3(-0.35, 0.89, -1.68),
  },
  {
    id: 'phone',
    objectLabel: 'Executive Smartphone — Contact',
    hintAction: 'Press E or Click to lift Phone & view Contacts',
    zoneCenter: new THREE.Vector3(-0.82, 0.8, -1.35),
    radius: 1.40,
    cameraPos: new THREE.Vector3(-0.82, 1.24, -0.78),
    cameraLookAt: new THREE.Vector3(-0.82, 1.20, -1.24),
  },
  {
    id: 'resume',
    objectLabel: 'Hardcover CV Book',
    hintAction: 'Press E or Click to read Resume pages & download PDF',
    zoneCenter: new THREE.Vector3(0.20, 0.8, -1.42),
    radius: 1.45,
    cameraPos: new THREE.Vector3(0.18, 1.24, -1.16),
    cameraLookAt: new THREE.Vector3(0.18, 0.76, -1.46),
  },
  {
    id: 'chair',
    objectLabel: 'Executive Chair',
    hintAction: 'Press F or Click to Sit / Stand at Desk',
    zoneCenter: new THREE.Vector3(-0.35, 0.5, -2.52),
    radius: 1.35,
    cameraPos: new THREE.Vector3(0.55, 1.48, -0.85),
    cameraLookAt: new THREE.Vector3(-0.35, 1.12, -2.35),
  },
  {
    id: 'lamp',
    objectLabel: 'Desk Lamp',
    hintAction: 'Press E or Click to toggle Warm Lamp',
    zoneCenter: new THREE.Vector3(-1.05, 0.8, -1.65),
    radius: 1.35,
    cameraPos: new THREE.Vector3(-1.05, 1.18, -1.15),
    cameraLookAt: new THREE.Vector3(-0.92, 0.95, -1.76),
  },
  {
    id: 'monitors',
    objectLabel: 'Dual Analytics Monitors',
    hintAction: 'Press E or Click to explore BI Dashboards, SQL & Skills',
    zoneCenter: new THREE.Vector3(3.30, 0.8, 1.55),
    radius: 1.85,
    cameraPos: new THREE.Vector3(2.94, 1.13, 1.55),
    cameraLookAt: new THREE.Vector3(4.02, 1.06, 1.55),
  },
  {
    id: 'bookshelf',
    objectLabel: 'Credentials & Education Gallery',
    hintAction: 'Press E or Click to inspect Degrees & Certifications',
    zoneCenter: new THREE.Vector3(-3.30, 1.2, -1.85),
    radius: 2.25,
    cameraPos: new THREE.Vector3(-2.65, 1.52, -2.35),
    cameraLookAt: new THREE.Vector3(-4.35, 1.50, -2.35),
  },
  {
    id: 'photo',
    objectLabel: 'Portrait & About Me Frame',
    hintAction: 'Press E or Click to inspect Profile & Bio',
    zoneCenter: new THREE.Vector3(3.45, 1.4, -1.35),
    radius: 1.85,
    cameraPos: new THREE.Vector3(3.16, 1.75, -1.35),
    cameraLookAt: new THREE.Vector3(4.41, 1.75, -1.35),
  },
  {
    id: 'backdoor',
    objectLabel: 'Sliding Sea Terrace Door',
    hintAction: 'Press E or Click to Slide Open / Close Sea Deck Door',
    zoneCenter: new THREE.Vector3(0.0, 1.2, -3.72),
    radius: 1.80,
    cameraPos: new THREE.Vector3(0.0, 1.65, -2.30),
    cameraLookAt: new THREE.Vector3(0.0, 1.35, -7.20),
  },
  {
    id: 'car',
    objectLabel: 'Executive GT Coupe',
    hintAction: 'Press E or Click to Drive Car on Coastal Road',
    zoneCenter: INITIAL_CAR_POS.clone(),
    radius: 2.85,
    cameraPos: new THREE.Vector3(3.4, 2.2, 15.2),
    cameraLookAt: INITIAL_CAR_POS.clone(),
  },
];

export const DESK_SURFACE_BOUNDS = {
  minX: -1.24,
  maxX: 0.54,
  minZ: -2.02,
  maxZ: -1.28,
  surfaceY: 0.753,
};

/**
 * Interior furniture + Exterior Villa + Coastal Tree trunks + Sea Deck balustrade colliders.
 * Ensures zero mesh clipping between the avatar, furniture, walls, deck rail, or trees.
 */
export const INTERIOR_FURNITURE_COLLIDERS: ColliderAABB[] = [
  // Main Executive Desk (X: -1.33..+0.63, Z: -2.10..-1.20)
  { minX: -1.36, maxX: 0.66, minZ: -2.12, maxZ: -1.18 },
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

export const ARCHITECTURAL_WALL_COLLIDERS: ColliderAABB[] = [
  // West Wall & East Wall
  { minX: -4.68, maxX: -4.42, minZ: -4.25, maxZ: 4.25 },
  { minX: 4.42, maxX: 4.68, minZ: -4.25, maxZ: 4.25 },
  // North Back Wall Left & Right (leaving X: -1.15..+1.15 open when sliding sea door is opened!)
  { minX: -4.68, maxX: -1.16, minZ: -4.26, maxZ: -3.96 },
  { minX: 1.16, maxX: 4.68, minZ: -4.26, maxZ: -3.96 },
  // South Front Wall Left & Right (leaving X: -1.04..+1.04 open for front door!)
  { minX: -4.68, maxX: -1.04, minZ: 3.96, maxZ: 4.26 },
  { minX: 1.04, maxX: 4.68, minZ: 3.96, maxZ: 4.26 },
  // Front Canopy Columns
  { minX: -2.06, maxX: -1.82, minZ: 6.14, maxZ: 6.38 },
  { minX: 1.82, maxX: 2.06, minZ: 6.14, maxZ: 6.38 },
  // Sea Deck Eastern Teak Lounger & Side Table
  { minX: 2.90, maxX: 5.10, minZ: -7.25, maxZ: -6.40 },
];

// Compact trunk colliders for all 9 Blender coastal trees (no giant foliage blocker boxes!)
export const COASTAL_TREE_TRUNKS: Array<{ x: number; z: number; r: number }> = [
  { x: -7.2, z: 6.4, r: 0.45 },
  { x: 7.8, z: 6.6, r: 0.45 },
  { x: -8.8, z: -0.8, r: 0.45 },
  { x: 9.0, z: -0.4, r: 0.45 },
  { x: -12.8, z: 22.8, r: 0.50 },
  { x: 0.8, z: 23.4, r: 0.48 },
  { x: 13.5, z: 22.6, r: 0.50 },
  { x: -20.5, z: 10.8, r: 0.50 },
  { x: 21.0, z: 10.9, r: 0.50 },
];

export interface CollisionOptions {
  radius?: number;
  backDoorOpen?: boolean;
  carPos?: THREE.Vector3;
  carHeading?: number;
  ignoreCar?: boolean;
}

function pushOutOfAABB(pos: THREE.Vector3, box: ColliderAABB, radius: number) {
  const expandedMinX = box.minX - radius;
  const expandedMaxX = box.maxX + radius;
  const expandedMinZ = box.minZ - radius;
  const expandedMaxZ = box.maxZ + radius;

  if (
    pos.x > expandedMinX &&
    pos.x < expandedMaxX &&
    pos.z > expandedMinZ &&
    pos.z < expandedMaxZ
  ) {
    const dLeft = Math.abs(pos.x - expandedMinX);
    const dRight = Math.abs(expandedMaxX - pos.x);
    const dBack = Math.abs(pos.z - expandedMinZ);
    const dFront = Math.abs(expandedMaxZ - pos.z);
    const minD = Math.min(dLeft, dRight, dBack, dFront);

    if (minD === dLeft) pos.x = expandedMinX;
    else if (minD === dRight) pos.x = expandedMaxX;
    else if (minD === dBack) pos.z = expandedMinZ;
    else pos.z = expandedMaxZ;
  }
}

export function resolveOfficeCollision(
  nextPos: THREE.Vector3,
  optionsOrRadius: number | CollisionOptions = {}
): THREE.Vector3 {
  const opts: CollisionOptions =
    typeof optionsOrRadius === 'number' ? { radius: optionsOrRadius } : optionsOrRadius;
  const {
    radius = 0.34,
    backDoorOpen = false,
    carPos,
    carHeading = 0,
    ignoreCar = false,
  } = opts;

  const clamped = nextPos.clone();

  // Outer Coastal Estate Bounds
  clamped.x = Math.max(-36.0, Math.min(36.0, clamped.x));
  clamped.z = Math.max(-9.05 + radius, Math.min(25.5, clamped.z));

  // If avatar is on the North Sea Deck (Z < -4.05), keep safely inside the glass coastal balustrade
  if (clamped.z < -4.10) {
    clamped.x = Math.max(-6.0 + radius, Math.min(6.0 - radius, clamped.x));
    clamped.z = Math.max(-9.02 + radius, clamped.z);
  }

  // Prevent falling off seawall into ocean outside the deck width
  if (Math.abs(clamped.x) > 6.15 && clamped.z < -3.85) {
    clamped.z = -3.85 + radius;
  }

  // Interior furniture & architectural walls
  for (const box of INTERIOR_FURNITURE_COLLIDERS) {
    pushOutOfAABB(clamped, box, radius);
  }
  for (const wall of ARCHITECTURAL_WALL_COLLIDERS) {
    pushOutOfAABB(clamped, wall, radius);
  }

  // Sliding Back Sea Door barrier when closed
  if (!backDoorOpen) {
    pushOutOfAABB(clamped, { minX: -1.26, maxX: 1.26, minZ: -4.22, maxZ: -3.98 }, radius);
  }

  // Tree trunk circle colliders
  for (const tree of COASTAL_TREE_TRUNKS) {
    const dx = clamped.x - tree.x;
    const dz = clamped.z - tree.z;
    const dist = Math.hypot(dx, dz);
    const minDist = tree.r + radius;
    if (dist < minDist && dist > 1e-4) {
      clamped.x = tree.x + (dx / dist) * minDist;
      clamped.z = tree.z + (dz / dist) * minDist;
    }
  }

  // Oriented Bounding Box (OBB) collision against the Luxury Car so Sagar never clips through the car
  if (!ignoreCar && carPos) {
    const dx = clamped.x - carPos.x;
    const dz = clamped.z - carPos.z;
    const cos = Math.cos(-carHeading);
    const sin = Math.sin(-carHeading);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const halfW = 1.02 + radius;
    const halfL = 2.28 + radius;

    if (Math.abs(lx) < halfW && Math.abs(lz) < halfL) {
      const pushX = halfW - Math.abs(lx);
      const pushZ = halfL - Math.abs(lz);
      let nlx = lx;
      let nlz = lz;
      if (pushX < pushZ) nlx = lx >= 0 ? halfW : -halfW;
      else nlz = lz >= 0 ? halfL : -halfL;

      const rcos = Math.cos(carHeading);
      const rsin = Math.sin(carHeading);
      clamped.x = carPos.x + (nlx * rcos - nlz * rsin);
      clamped.z = carPos.z + (nlx * rsin + nlz * rcos);
    }
  }

  return clamped;
}

/**
 * Constrain the driven car cleanly on the front stone forecourt & coastal road
 * so it never drives inside the villa house or through tree trunks.
 */
export function resolveCarCollision(nextCarPos: THREE.Vector3): THREE.Vector3 {
  const pos = nextCarPos.clone();

  // Driveable Estate Road & Forecourt Limits
  pos.x = Math.max(-42.0, Math.min(42.0, pos.x));
  pos.z = Math.max(7.6, Math.min(24.5, pos.z));

  // Villa Exterior & Front Canopy Keep-Out Zone
  const villaKeepOut: ColliderAABB = { minX: -6.2, maxX: 6.2, minZ: -6.0, maxZ: 7.45 };
  pushOutOfAABB(pos, villaKeepOut, 1.35);

  // Keep car clear of tree trunks
  for (const tree of COASTAL_TREE_TRUNKS) {
    const dx = pos.x - tree.x;
    const dz = pos.z - tree.z;
    const dist = Math.hypot(dx, dz);
    const minDist = tree.r + 1.45;
    if (dist < minDist && dist > 1e-4) {
      pos.x = tree.x + (dx / dist) * minDist;
      pos.z = tree.z + (dz / dist) * minDist;
    }
  }

  return pos;
}

export function findNearestZone(
  avatarPos: THREE.Vector3,
  dynamicCarPos?: THREE.Vector3
): InteractiveZoneSpec | null {
  let best: InteractiveZoneSpec | null = null;
  let bestDist = Infinity;

  for (const zone of INTERACTION_ZONES) {
    const center = zone.id === 'car' && dynamicCarPos ? dynamicCarPos : zone.zoneCenter;
    const dist = Math.hypot(avatarPos.x - center.x, avatarPos.z - center.z);
    if (dist <= zone.radius && dist < bestDist) {
      bestDist = dist;
      best =
        zone.id === 'car' && dynamicCarPos
          ? {
              ...zone,
              zoneCenter: dynamicCarPos.clone(),
            }
          : zone;
    }
  }

  return best;
}
