import * as THREE from 'three';
import { mergeStatic } from './merge';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ROOMS, type RoomId } from '../data/rooms';
import { mat } from './materials';
import { buildMachine, type MachineRig } from './machines';
import { NavGrid } from './nav';
import {
  AREAS,
  BUILDING,
  GARDEN,
  HEDGES,
  NAV_BOUNDS,
  WALLS,
  WALL_HEIGHT,
  WALL_THICKNESS,
  type Area,
  type Rect,
} from './layout';
import { floorDecalTexture, grassTexture, labelTexture, tileTexture, woodTexture, type Screen } from './textures';

export interface RoomRig {
  area: Area;
  machine: MachineRig;
  barrier: THREE.Group;
  barrierRect: Rect;
}

export interface Hospital {
  root: THREE.Group;
  nav: NavGrid;
  walls: THREE.Mesh[];
  signs: THREE.Sprite[];
  rooms: Map<RoomId, RoomRig>;
  screens: Screen[];
  setOpenRooms(open: (id: RoomId) => boolean): void;
}

const AGENT_RADIUS = 0.42;

function m(geo: THREE.BufferGeometry, material: THREE.Material, cast = true): THREE.Mesh {
  const x = new THREE.Mesh(geo, material);
  x.castShadow = cast;
  x.receiveShadow = true;
  return x;
}

function rbox(w: number, h: number, d: number, r = 0.05): THREE.BufferGeometry {
  return new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2));
}

function localRectToWorld(r: Rect, group: THREE.Object3D): Rect {
  const a = new THREE.Vector3(r.x0, 0, r.z0).applyMatrix4(group.matrixWorld);
  const b = new THREE.Vector3(r.x1, 0, r.z1).applyMatrix4(group.matrixWorld);
  return { x0: Math.min(a.x, b.x), z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), z1: Math.max(a.z, b.z) };
}

export function buildHospital(): Hospital {
  const root = new THREE.Group();
  const nav = new NavGrid(NAV_BOUNDS, 0.5);
  const obstacles: Rect[] = [];
  const walls: THREE.Mesh[] = [];
  const signs: THREE.Sprite[] = [];
  const screens: Screen[] = [];
  const rooms = new Map<RoomId, RoomRig>();

  // ---------- ground ----------
  const grass = grassTexture();
  grass.repeat.set(30, 30);
  const ground = m(new THREE.PlaneGeometry(240, 240), new THREE.MeshStandardMaterial({ color: '#7fb069', map: grass, roughness: 1 }), false);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.03;
  root.add(ground);

  const slab = m(rbox(BUILDING.x1 - BUILDING.x0 + 1.2, 0.3, BUILDING.z1 - BUILDING.z0 + 1.2, 0.08), mat('#c8ccd0', 0.8), false);
  slab.position.set(0, -0.16, 0);
  root.add(slab);

  // ---------- floors ----------
  const tile = tileTexture();
  const wood = woodTexture();
  for (const a of AREAS) {
    const r = a.rect;
    const w = r.x1 - r.x0;
    const d = r.z1 - r.z0;
    let material: THREE.MeshStandardMaterial;
    if (a.kind === 'garden') {
      const g = grass.clone();
      g.repeat.set(w / 4, d / 4);
      g.needsUpdate = true;
      material = new THREE.MeshStandardMaterial({ color: a.floor, map: g, roughness: 1 });
    } else {
      const t = (a.kind === 'office' || a.kind === 'cafe' ? wood : tile).clone();
      t.repeat.set(w / 2.4, d / 2.4);
      t.needsUpdate = true;
      material = new THREE.MeshStandardMaterial({ color: a.floor, map: t, roughness: 0.55, metalness: 0.02 });
    }
    const f = m(new THREE.PlaneGeometry(w, d), material, false);
    f.rotation.x = -Math.PI / 2;
    f.position.set((r.x0 + r.x1) / 2, a.kind === 'garden' ? -0.01 : 0.001, (r.z0 + r.z1) / 2);
    root.add(f);
  }

  // ---------- walls ----------
  const capMat = mat('#56606b', 0.6);
  for (const s of WALLS) {
    const horizontal = s.z0 === s.z1;
    const len = horizontal ? Math.abs(s.x1 - s.x0) : Math.abs(s.z1 - s.z0);
    const t = s.outer ? WALL_THICKNESS * 1.6 : WALL_THICKNESS;
    const w = horizontal ? len + t : t;
    const d = horizontal ? t : len + t;
    const wallMat = new THREE.MeshStandardMaterial({ color: s.outer ? '#e2dccf' : '#ebe6dc', roughness: 0.85, transparent: true, opacity: 1 });
    const wall = m(new THREE.BoxGeometry(w, WALL_HEIGHT, d), wallMat);
    wall.position.set((s.x0 + s.x1) / 2, WALL_HEIGHT / 2, (s.z0 + s.z1) / 2);
    const cap = m(new THREE.BoxGeometry(w + 0.02, 0.08, d + 0.02), capMat, false);
    cap.position.y = WALL_HEIGHT / 2 + 0.04;
    wall.add(cap);
    wall.userData.cap = cap;
    root.add(wall);
    walls.push(wall);
  }

  // ---------- garden hedges ----------
  const hedgeMat = mat('#3f7d4e', 0.9);
  for (const h of HEDGES) {
    const hedge = m(rbox(h.x1 - h.x0, 1.0, h.z1 - h.z0, 0.3), hedgeMat);
    hedge.position.set((h.x0 + h.x1) / 2, 0.5, (h.z0 + h.z1) / 2);
    root.add(hedge);
  }

  // ---------- signs, wayfinding, machines ----------
  for (const a of AREAS) {
    if (!a.door) {
      continue;
    }
    const color = a.roomId ? ROOMS[a.roomId].color : '#9aa5b1';
    const paren = a.roomId ? ROOMS[a.roomId].full.match(/\((.*)\)/) : null;
    const subtitle = paren ? paren[1] : '';
    const sign = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: labelTexture(a.label, subtitle, color), alphaTest: 0.05, toneMapped: false }),
    );
    signs.push(sign);
    sign.scale.set(2.8, 1.05, 1);
    sign.position.set(a.door.x, WALL_HEIGHT + 0.9, a.door.z);
    sign.renderOrder = 5;
    root.add(sign);

    if (a.roomId) {
      const stripe = m(new THREE.PlaneGeometry(0.35, 3), new THREE.MeshStandardMaterial({ color, roughness: 0.5 }), false);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(a.door.x, 0.006, a.door.z - a.door.inward * 1.5);
      root.add(stripe);
      const decal = m(
        new THREE.PlaneGeometry(3, 1.5),
        new THREE.MeshStandardMaterial({ map: floorDecalTexture(ROOMS[a.roomId].short, color), transparent: true, roughness: 0.6 }),
        false,
      );
      decal.rotation.x = -Math.PI / 2;
      decal.position.set(a.door.x, 0.007, a.door.z + a.door.inward * 1.6);
      root.add(decal);

      const group = new THREE.Group();
      const cx = (a.rect.x0 + a.rect.x1) / 2;
      const cz = (a.rect.z0 + a.rect.z1) / 2;
      group.position.set(cx, 0, cz);
      const flipped = a.door.inward === 1;
      group.rotation.y = flipped ? Math.PI : 0;
      const machine = buildMachine(a.roomId, color, flipped ? Math.PI : 0);
      group.add(machine.group);
      root.add(group);
      group.updateMatrixWorld(true);
      screens.push(...machine.screens);
      obstacles.push(localRectToWorld(machine.footprint, group));
      obstacles.push(localRectToWorld({ x0: 2.35, z0: 1.75, x1: 4.05, z1: 2.65 }, group));
      obstacles.push(localRectToWorld({ x0: -5, z0: -7, x1: 5, z1: -5.9 }, group));

      // "Closed" barrier across the doorway for rooms locked at this difficulty.
      const barrier = new THREE.Group();
      const tapeMat = mat('#f2c230', 0.5);
      for (const sx of [-1.4, 1.4]) {
        const post = m(new THREE.CylinderGeometry(0.06, 0.09, 1.0, 10), mat('#333', 0.5));
        post.position.set(a.door.x + sx, 0.5, a.door.z);
        barrier.add(post);
      }
      for (const y of [0.55, 0.85]) {
        const tape = m(new THREE.BoxGeometry(2.8, 0.1, 0.03), tapeMat);
        tape.position.set(a.door.x, y, a.door.z);
        barrier.add(tape);
      }
      const closed = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture('CLOSED', 'not on this shift', '#c0392b'), alphaTest: 0.05, toneMapped: false }));
      closed.scale.set(1.8, 0.68, 1);
      closed.position.set(a.door.x, 1.7, a.door.z);
      barrier.add(closed);
      root.add(barrier);
      rooms.set(a.roomId, {
        area: a,
        machine,
        barrier,
        barrierRect: { x0: a.door.x - 1.6, z0: a.door.z - 0.3, x1: a.door.x + 1.6, z1: a.door.z + 0.3 },
      });
    }
  }

  // ---------- boss office ----------
  {
    const deskWood = mat('#7a5232', 0.6);
    const desk = m(rbox(3.2, 0.1, 1.2, 0.04), deskWood);
    desk.position.set(-15, 0.78, 12.6);
    root.add(desk);
    const front = m(rbox(3.2, 0.74, 0.08, 0.02), deskWood);
    front.position.set(-15, 0.38, 12.05);
    root.add(front);
    const laptop = m(rbox(0.5, 0.02, 0.35, 0.01), mat('#c0c4c8', 0.3, 0.6));
    laptop.position.set(-14.4, 0.84, 12.6);
    root.add(laptop);
    const mug = m(new THREE.CylinderGeometry(0.06, 0.05, 0.12, 12), mat('#e63946', 0.5));
    mug.position.set(-16, 0.89, 12.4);
    root.add(mug);
    const shelf = m(rbox(4, 2.2, 0.45, 0.04), deskWood);
    shelf.position.set(-15, 1.1, 16.6);
    root.add(shelf);
    const bookColors = ['#264653', '#2a9d8f', '#e9c46a', '#f4a261', '#e76f51', '#6d597a'];
    for (let row = 0; row < 3; row++) {
      for (let k = 0; k < 14; k++) {
        const b = m(new THREE.BoxGeometry(0.18, 0.42, 0.3), mat(bookColors[(k + row) % 6], 0.8), false);
        b.position.set(-16.6 + k * 0.24, 0.5 + row * 0.62, 16.42);
        root.add(b);
      }
    }
    for (const x of [-16.2, -13.8]) {
      const chair = m(rbox(0.6, 0.5, 0.6, 0.08), mat('#3d5a80', 0.7));
      chair.position.set(x, 0.25, 11.1);
      root.add(chair);
    }
    obstacles.push({ x0: -16.7, z0: 11.9, x1: -13.3, z1: 13.3 }, { x0: -17, z0: 16.2, x1: -13, z1: 17 }, { x0: -16.6, z0: 10.7, x1: -13.4, z1: 11.5 });
  }

  // ---------- lobby ----------
  {
    const reception = m(rbox(4.5, 1.1, 1.0, 0.1), mat('#2a9d8f', 0.5));
    reception.position.set(-6.4, 0.55, 14.6);
    root.add(reception);
    const counter = m(rbox(4.7, 0.06, 1.2, 0.03), mat('#f1f1ee', 0.3));
    counter.position.set(-6.4, 1.12, 14.6);
    root.add(counter);
    obstacles.push({ x0: -8.8, z0: 14, x1: -4, z1: 15.3 });
    const seat = mat('#457b9d', 0.6);
    for (const z of [10.8, 12.0]) {
      for (let k = 0; k < 7; k++) {
        const x = -1.5 + k * 1.0;
        const s = m(rbox(0.8, 0.12, 0.6, 0.05), seat);
        s.position.set(x, 0.46, z);
        root.add(s);
        const back = m(rbox(0.8, 0.5, 0.1, 0.04), seat);
        back.position.set(x, 0.75, z + (z < 11 ? 0.3 : -0.3));
        root.add(back);
      }
      const rail = m(rbox(7.2, 0.06, 0.12, 0.02), mat('#9aa5b1', 0.3, 0.7));
      rail.position.set(1.5, 0.3, z);
      root.add(rail);
      obstacles.push({ x0: -2, z0: z - 0.35, x1: 5, z1: z + 0.35 });
    }
    for (const [x, z] of [
      [-9.2, 4],
      [9.2, 4],
      [-9.2, 16.2],
      [9.2, 16.2],
    ]) {
      addBigPlant(root, x, z);
      obstacles.push({ x0: x - 0.4, z0: z - 0.4, x1: x + 0.4, z1: z + 0.4 });
    }
    const tv = m(rbox(2.4, 1.3, 0.08, 0.03), mat('#111', 0.3));
    tv.position.set(4, 1.9, 16.8);
    root.add(tv);
  }

  // ---------- cafe ----------
  {
    const counter = m(rbox(10, 1.05, 1.1, 0.1), mat('#bc6c25', 0.6));
    counter.position.set(20, 0.52, 16.1);
    root.add(counter);
    obstacles.push({ x0: 15, z0: 15.5, x1: 25, z1: 17 });
    const coffee = m(rbox(0.7, 0.7, 0.5, 0.05), mat('#2b2d42', 0.3, 0.5));
    coffee.position.set(17, 1.4, 16.2);
    root.add(coffee);
    const tables: Array<[number, number]> = [
      [13.6, 11.6],
      [18, 11.8],
      [18, 7.4],
      [25, 9.8],
      [27.5, 13.6],
    ];
    for (const [x, z] of tables) {
      const top = m(new THREE.CylinderGeometry(0.6, 0.6, 0.05, 24), mat('#f1f1ee', 0.35));
      top.position.set(x, 0.76, z);
      root.add(top);
      const leg = m(new THREE.CylinderGeometry(0.05, 0.25, 0.74, 12), mat('#333', 0.4, 0.6));
      leg.position.set(x, 0.37, z);
      root.add(leg);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + 0.4;
        const stool = m(new THREE.CylinderGeometry(0.2, 0.2, 0.45, 14), mat('#e76f51', 0.6));
        stool.position.set(x + Math.cos(a) * 0.95, 0.23, z + Math.sin(a) * 0.95);
        root.add(stool);
      }
      obstacles.push({ x0: x - 1.2, z0: z - 1.2, x1: x + 1.2, z1: z + 1.2 });
    }
  }

  // ---------- corridor props ----------
  {
    const vending = (x: number, z: number, facing: number, color: string): void => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = facing;
      const body = m(rbox(0.75, 1.9, 0.8, 0.05), mat(color, 0.4));
      body.position.y = 0.95;
      g.add(body);
      const glass = m(rbox(0.5, 1.15, 0.02, 0.01), new THREE.MeshStandardMaterial({ color: '#dfe9f2', roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.55 }));
      glass.position.set(-0.08, 1.2, 0.41);
      g.add(glass);
      const snackColors = ['#ffb703', '#fb8500', '#219ebc', '#e63946', '#8338ec', '#06d6a0'];
      for (let row = 0; row < 4; row++) {
        for (let k = 0; k < 4; k++) {
          const s = m(new THREE.BoxGeometry(0.09, 0.16, 0.05), mat(snackColors[(row * 2 + k) % 6], 0.5));
          s.position.set(-0.26 + k * 0.12, 0.8 + row * 0.27, 0.36);
          g.add(s);
        }
      }
      const slot = m(rbox(0.5, 0.16, 0.04, 0.02), mat('#1d1d1d', 0.5));
      slot.position.set(-0.08, 0.35, 0.41);
      g.add(slot);
      const panel = m(rbox(0.12, 0.5, 0.03, 0.01), mat('#2b2d42', 0.4));
      panel.position.set(0.26, 1.35, 0.41);
      g.add(panel);
      root.add(g);
    };
    vending(29.45, 2.1, -Math.PI / 2, '#d62828');
    vending(-9.45, 9.5, Math.PI / 2, '#3a86ff');
    obstacles.push({ x0: 28.9, z0: 1.6, x1: 30, z1: 2.6 }, { x0: -10, z0: 9, x1: -8.9, z1: 10 });
    for (const x of [-22.5, -7.5, 7.5, 22.5]) {
      const bench = m(rbox(1.6, 0.4, 0.5, 0.06), mat('#6c757d', 0.5));
      bench.position.set(x, 0.42, -2.55);
      root.add(bench);
      const legs = m(rbox(1.4, 0.4, 0.3, 0.02), mat('#343a40', 0.5));
      legs.position.set(x, 0.2, -2.55);
      root.add(legs);
      obstacles.push({ x0: x - 0.9, z0: -3, x1: x + 0.9, z1: -2.2 });
    }
  }

  // ---------- garden ----------
  {
    const path = m(new THREE.PlaneGeometry(3, GARDEN.z1 - GARDEN.z0), mat('#d6ccc2', 0.9), false);
    path.rotation.x = -Math.PI / 2;
    path.position.set(0, 0.004, (GARDEN.z0 + GARDEN.z1) / 2);
    root.add(path);
    const basin = m(new THREE.CylinderGeometry(1.3, 1.4, 0.5, 32), mat('#bfc6cc', 0.6));
    basin.position.set(0, 0.25, 21);
    root.add(basin);
    const water = m(new THREE.CylinderGeometry(1.15, 1.15, 0.05, 32), new THREE.MeshStandardMaterial({ color: '#5fa8d3', roughness: 0.05, metalness: 0.1 }), false);
    water.position.set(0, 0.45, 21);
    root.add(water);
    const spout = m(new THREE.CylinderGeometry(0.12, 0.2, 1.0, 12), mat('#bfc6cc', 0.6));
    spout.position.set(0, 0.8, 21);
    root.add(spout);
    obstacles.push({ x0: -1.5, z0: 19.5, x1: 1.5, z1: 22.5 });
    for (const [x, z] of [
      [-6, 23.6],
      [6.5, 24.1],
    ]) {
      const bench = m(rbox(1.8, 0.12, 0.6, 0.04), mat('#a0522d', 0.7));
      bench.position.set(x, 0.45, z);
      root.add(bench);
      obstacles.push({ x0: x - 1, z0: z - 0.4, x1: x + 1, z1: z + 0.4 });
    }
    for (const [x, z] of [
      [-9.5, 19.5],
      [9.5, 19.5],
      [-9.5, 25],
      [9.5, 25],
    ]) {
      addTree(root, x, z, 1);
      obstacles.push({ x0: x - 0.5, z0: z - 0.5, x1: x + 0.5, z1: z + 0.5 });
    }
  }

  // ---------- outside trees ----------
  {
    const rng = mulberry(7);
    for (let k = 0; k < 46; k++) {
      const side = k % 4;
      let x = 0;
      let z = 0;
      if (side === 0) {
        x = -34 + rng() * 68;
        z = -21 - rng() * 8;
      } else if (side === 1) {
        x = -34 + rng() * 68;
        z = 20 + rng() * 12;
        if (Math.abs(x) < 14) {
          x += x < 0 ? -14 : 14;
        }
      } else if (side === 2) {
        x = -34 - rng() * 8;
        z = -20 + rng() * 44;
      } else {
        x = 34 + rng() * 8;
        z = -20 + rng() * 44;
      }
      addTree(root, x, z, 0.8 + rng() * 0.7);
    }
  }

  // ---------- navigation ----------
  nav.paint(BUILDING, true, -0.05);
  nav.paint(GARDEN, true, -0.05);
  for (const s of WALLS) {
    nav.paint({ x0: s.x0, z0: s.z0, x1: s.x1, z1: s.z1 }, false, AGENT_RADIUS);
  }
  for (const h of HEDGES) {
    nav.paint(h, false, AGENT_RADIUS - 0.2);
  }
  // The garden entrance is a hole in the outer wall; reopen the cells between wall ends.
  nav.paint({ x0: -2.0, z0: BUILDING.z1 - 0.6, x1: 2.0, z1: BUILDING.z1 + 0.6 }, true);
  for (const o of obstacles) {
    nav.paint(o, false, AGENT_RADIUS * 0.6);
  }
  nav.snapshotBase();

  const setOpenRooms = (open: (id: RoomId) => boolean): void => {
    nav.resetToBase();
    for (const [id, rig] of rooms) {
      const isOpen = open(id);
      rig.barrier.visible = !isOpen;
      if (!isOpen) {
        nav.paint(rig.barrierRect, false, 0.2);
      }
    }
  };

  // Walls fade and are raycast, signs fade, barriers toggle, beds slide: everything else is static.
  const keep = new Set<THREE.Object3D>([...walls, ...walls.map((w) => w.userData.cap as THREE.Object3D), ...signs]);
  for (const rig of rooms.values()) {
    keep.add(rig.barrier);
    keep.add(rig.machine.bed);
  }
  // Scan-room glow materials pulse individually, so they never share with lookalikes.
  const glow = new Set<THREE.Material>([...rooms.values()].flatMap((r) => r.machine.glow));
  mergeStatic(root, keep, glow);

  return { root, nav, walls, signs, rooms, screens, setOpenRooms };
}

function mulberry(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function addTree(parent: THREE.Object3D, x: number, z: number, s: number): void {
  const trunk = m(new THREE.CylinderGeometry(0.12 * s, 0.18 * s, 1.4 * s, 8), mat('#7f5539', 0.9));
  trunk.position.set(x, 0.7 * s, z);
  parent.add(trunk);
  const leaf = new THREE.MeshStandardMaterial({ color: '#52b788', roughness: 0.85, flatShading: true });
  const c1 = m(new THREE.IcosahedronGeometry(1.0 * s, 1), leaf);
  c1.position.set(x, 2.0 * s, z);
  parent.add(c1);
  const c2 = m(new THREE.IcosahedronGeometry(0.7 * s, 1), leaf);
  c2.position.set(x + 0.4 * s, 2.7 * s, z - 0.2 * s);
  parent.add(c2);
}

function addBigPlant(parent: THREE.Object3D, x: number, z: number): void {
  const pot = m(new THREE.CylinderGeometry(0.32, 0.25, 0.55, 16), mat('#e9e4da', 0.6));
  pot.position.set(x, 0.28, z);
  parent.add(pot);
  const leafMat = new THREE.MeshStandardMaterial({ color: '#2d6a4f', roughness: 0.8, flatShading: true });
  for (let k = 0; k < 7; k++) {
    const leaf = m(new THREE.ConeGeometry(0.16, 1.1, 5), leafMat);
    const a = (k / 7) * Math.PI * 2;
    leaf.position.set(x + Math.cos(a) * 0.15, 1.0, z + Math.sin(a) * 0.15);
    leaf.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
    parent.add(leaf);
  }
}
