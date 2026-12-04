import type { RoomId } from '../data/rooms';

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export type AreaKind = 'imaging' | 'office' | 'lobby' | 'cafe' | 'corridor' | 'garden';

export interface Area {
  id: string;
  label: string;
  kind: AreaKind;
  rect: Rect;
  floor: string;
  roomId?: RoomId;
  door?: Door;
}

export interface Door {
  x: number;
  z: number;
  width: number;
  // +1 means the room lies at larger z than the door, -1 at smaller z.
  inward: 1 | -1;
}

export interface Spot {
  x: number;
  z: number;
  facing: number;
}

export const WALL_HEIGHT = 2.7;
export const WALL_THICKNESS = 0.25;

export const BUILDING: Rect = { x0: -30, z0: -17, x1: 30, z1: 17 };
export const GARDEN: Rect = { x0: -12, z0: 17, x1: 12, z1: 27 };
export const NAV_BOUNDS: Rect = { x0: -33, z0: -20, x1: 33, z1: 30 };

const NORTH_Z0 = -17;
const NORTH_Z1 = -3;
const SOUTH_Z0 = 3;
const SOUTH_Z1 = 17;

function northRoom(id: RoomId, label: string, x0: number, floor: string): Area {
  return {
    id,
    label,
    kind: 'imaging',
    roomId: id,
    floor,
    rect: { x0, z0: NORTH_Z0, x1: x0 + 10, z1: NORTH_Z1 },
    door: { x: x0 + 5, z: NORTH_Z1, width: 3, inward: -1 },
  };
}

export const AREAS: Area[] = [
  northRoom('xray', 'X-RAY', -30, '#efe7d6'),
  northRoom('ct', 'CT', -20, '#e3edf5'),
  northRoom('mri', 'MRI', -10, '#e9e4f3'),
  northRoom('fmri', 'fMRI', 0, '#f3e3e8'),
  northRoom('petct', 'PET-CT', 10, '#f5e8dd'),
  northRoom('erp', 'ERP', 20, '#e0f0f1'),
  {
    id: 'eeg',
    label: 'EEG',
    kind: 'imaging',
    roomId: 'eeg',
    floor: '#e2f1e8',
    rect: { x0: -30, z0: SOUTH_Z0, x1: -20, z1: SOUTH_Z1 },
    door: { x: -25, z: SOUTH_Z0, width: 3, inward: 1 },
  },
  {
    id: 'office',
    label: 'DR. MEHRA',
    kind: 'office',
    floor: '#d9c7ae',
    rect: { x0: -20, z0: SOUTH_Z0, x1: -10, z1: SOUTH_Z1 },
    door: { x: -15, z: SOUTH_Z0, width: 3, inward: 1 },
  },
  {
    id: 'lobby',
    label: 'LOBBY',
    kind: 'lobby',
    floor: '#e6e1d8',
    rect: { x0: -10, z0: SOUTH_Z0, x1: 10, z1: SOUTH_Z1 },
    door: { x: 0, z: SOUTH_Z0, width: 14, inward: 1 },
  },
  {
    id: 'cafe',
    label: 'CAFE',
    kind: 'cafe',
    floor: '#ecd9c2',
    rect: { x0: 10, z0: SOUTH_Z0, x1: 30, z1: SOUTH_Z1 },
    door: { x: 20, z: SOUTH_Z0, width: 4, inward: 1 },
  },
  {
    id: 'corridor',
    label: 'CORRIDOR',
    kind: 'corridor',
    floor: '#dfe3e6',
    rect: { x0: -30, z0: NORTH_Z1, x1: 30, z1: SOUTH_Z0 },
  },
  {
    id: 'garden',
    label: 'GARDEN',
    kind: 'garden',
    floor: '#8fbf6a',
    rect: GARDEN,
  },
];

export interface WallSeg {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  outer: boolean;
}

function hWall(z: number, x0: number, x1: number, gaps: Array<[number, number]>, outer = false): WallSeg[] {
  const segs: WallSeg[] = [];
  const sorted = [...gaps].sort((a, b) => a[0] - b[0]);
  let cur = x0;
  for (const [g0, g1] of sorted) {
    if (g0 > cur) {
      segs.push({ x0: cur, z0: z, x1: g0, z1: z, outer });
    }
    cur = Math.max(cur, g1);
  }
  if (cur < x1) {
    segs.push({ x0: cur, z0: z, x1, z1: z, outer });
  }
  return segs;
}

function vWall(x: number, z0: number, z1: number, outer = false): WallSeg {
  return { x0: x, z0, x1: x, z1, outer };
}

function doorGap(a: Area): [number, number] {
  const d = a.door!;
  return [d.x - d.width / 2, d.x + d.width / 2];
}

const northDoors = AREAS.filter((a) => a.rect.z1 === NORTH_Z1 && a.door).map(doorGap);
const southDoors = AREAS.filter((a) => a.rect.z0 === SOUTH_Z0 && a.door).map(doorGap);

export const WALLS: WallSeg[] = [
  ...hWall(BUILDING.z0, BUILDING.x0, BUILDING.x1, [], true),
  ...hWall(NORTH_Z1, BUILDING.x0, BUILDING.x1, northDoors),
  ...hWall(SOUTH_Z0, BUILDING.x0, BUILDING.x1, southDoors),
  ...hWall(BUILDING.z1, BUILDING.x0, BUILDING.x1, [[-2.5, 2.5]], true),
  vWall(BUILDING.x0, BUILDING.z0, BUILDING.z1, true),
  vWall(BUILDING.x1, BUILDING.z0, BUILDING.z1, true),
  ...[-20, -10, 0, 10, 20].map((x) => vWall(x, NORTH_Z0, NORTH_Z1)),
  ...[-20, -10, 10].map((x) => vWall(x, SOUTH_Z0, SOUTH_Z1)),
];

// Hedges around the garden act like walls for navigation.
export const HEDGES: Rect[] = [
  { x0: GARDEN.x0 - 0.4, z0: GARDEN.z0, x1: GARDEN.x0 + 0.4, z1: GARDEN.z1 },
  { x0: GARDEN.x1 - 0.4, z0: GARDEN.z0, x1: GARDEN.x1 + 0.4, z1: GARDEN.z1 },
  { x0: GARDEN.x0, z0: GARDEN.z1 - 0.4, x1: GARDEN.x1, z1: GARDEN.z1 + 0.4 },
];

export function areaAt(x: number, z: number): Area | undefined {
  // Rooms first, then corridor and outdoor areas.
  for (const a of AREAS) {
    const r = a.rect;
    if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) {
      return a;
    }
  }
  return undefined;
}

export function areaById(id: string): Area {
  const a = AREAS.find((x) => x.id === id);
  if (!a) {
    throw new Error(`unknown area ${id}`);
  }
  return a;
}

export function roomArea(roomId: RoomId): Area {
  return areaById(roomId);
}

// True when the point is well inside an imaging room, past its doorway.
export function insideRoom(roomId: RoomId, x: number, z: number): boolean {
  const a = roomArea(roomId);
  const r = a.rect;
  const d = a.door!;
  const depth = d.inward === -1 ? d.z - z : z - d.z;
  return x > r.x0 + 0.3 && x < r.x1 - 0.3 && z > r.z0 && z < r.z1 && depth > 1.1;
}

export const PATIENT_SPOTS: Spot[] = [
  { x: -1, z: 9.6, facing: Math.PI },
  { x: 4.5, z: 9.6, facing: Math.PI },
  { x: 1.5, z: 13.2, facing: Math.PI },
  { x: -6.5, z: 8.5, facing: Math.PI / 2 },
  { x: 14.5, z: 8.2, facing: Math.PI },
  { x: 22, z: 13, facing: 0 },
  { x: 27, z: 7, facing: -Math.PI / 2 },
  { x: -6, z: 22.5, facing: Math.PI },
  { x: 6.5, z: 23, facing: Math.PI },
  { x: 0, z: 25, facing: Math.PI },
  { x: -28, z: 0, facing: Math.PI / 2 },
  { x: 28, z: 0, facing: -Math.PI / 2 },
];

export const WANDER_SPOTS: Spot[] = [
  { x: -26, z: 0, facing: 0 },
  { x: -12, z: -1, facing: 0 },
  { x: 2, z: 1, facing: 0 },
  { x: 16, z: -1, facing: 0 },
  { x: 26, z: 1, facing: 0 },
  { x: -4, z: 6, facing: 0 },
  { x: 6, z: 15, facing: 0 },
  { x: 15, z: 11, facing: 0 },
  { x: 25, z: 15, facing: 0 },
  { x: -3, z: 20, facing: 0 },
  { x: 8, z: 21, facing: 0 },
];

export const PLAYER_START: Spot = { x: -15, z: 8.5, facing: Math.PI };
export const BOSS_SPOT: Spot = { x: -15, z: 14.2, facing: Math.PI };
