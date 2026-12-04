import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { RoomId } from '../data/rooms';
import { mat } from './materials';
import { Screen, type ScreenKind } from './textures';
import type { Rect } from './layout';

export interface MachineRig {
  group: THREE.Group;
  bed: THREE.Group;
  slide: number;
  patientLocal: THREE.Vector3;
  patientPose: 'lie' | 'sit';
  patientFacing: number;
  screens: Screen[];
  glow: THREE.MeshStandardMaterial[];
  footprint: Rect;
  headgear?: THREE.Object3D;
}

const shell = new THREE.MeshPhysicalMaterial({ color: '#f4f6f8', roughness: 0.28, clearcoat: 0.7, clearcoatRoughness: 0.2 });
const trim = mat('#c9d1d9', 0.4, 0.2);
const darkTrim = mat('#3b4552', 0.5, 0.3);
const cushion = mat('#dfe9f2', 0.85);
const metal = mat('#aab4bf', 0.3, 0.8);

function m(geo: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  const x = new THREE.Mesh(geo, material);
  x.castShadow = true;
  x.receiveShadow = true;
  return x;
}

function rbox(w: number, h: number, d: number, r = 0.05): THREE.BufferGeometry {
  return new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2));
}

function glowMat(color: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6, roughness: 0.4 });
}

function gantryGeo(w: number, h: number, holeR: number, depth: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const r = Math.min(w, h) * 0.32;
  const x0 = -w / 2;
  const y0 = -h / 2;
  s.moveTo(x0 + r, y0);
  s.lineTo(x0 + w - r, y0);
  s.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
  s.lineTo(x0 + w, y0 + h - r);
  s.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
  s.lineTo(x0 + r, y0 + h);
  s.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
  s.lineTo(x0, y0 + r);
  s.quadraticCurveTo(x0, y0, x0 + r, y0);
  const hole = new THREE.Path();
  hole.absarc(0, 0.05, holeR, 0, Math.PI * 2, true);
  s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.06,
    bevelSegments: 4,
    curveSegments: 40,
  });
  g.translate(0, 0, -depth / 2);
  return g;
}

function addGantry(parent: THREE.Group, opts: { w: number; h: number; hole: number; depth: number; z: number; color: string; glow: THREE.MeshStandardMaterial[] }): void {
  const cy = 1.12;
  const body = m(gantryGeo(opts.w, opts.h, opts.hole, opts.depth), shell);
  body.position.set(0, cy, opts.z);
  parent.add(body);
  const g = glowMat(opts.color);
  opts.glow.push(g);
  const ring = m(new THREE.TorusGeometry(opts.hole + 0.1, 0.035, 10, 64), g);
  ring.position.set(0, cy + 0.05, opts.z + opts.depth / 2 + 0.07);
  parent.add(ring);
  const inner = m(new THREE.CylinderGeometry(opts.hole + 0.005, opts.hole + 0.005, opts.depth + 0.1, 40, 1, true), mat('#e7edf2', 0.5));
  (inner.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  inner.rotation.x = Math.PI / 2;
  inner.position.set(0, cy + 0.05, opts.z);
  parent.add(inner);
  const base = m(rbox(opts.w * 0.8, 0.12, opts.depth + 0.2, 0.04), darkTrim);
  base.position.set(0, 0.06, opts.z);
  parent.add(base);
  const panel = m(rbox(0.5, 0.18, 0.04, 0.02), mat('#1c2733', 0.3));
  panel.position.set(opts.w * 0.28, cy + opts.h * 0.3, opts.z + opts.depth / 2 + 0.08);
  parent.add(panel);
}

function addBed(parent: THREE.Group, headZ: number, length = 2.1): THREE.Group {
  const pedestal = m(rbox(0.5, 0.62, 1.2, 0.06), shell);
  pedestal.position.set(0, 0.31, headZ + length * 0.62);
  parent.add(pedestal);
  const bed = new THREE.Group();
  const table = m(rbox(0.66, 0.1, length, 0.04), trim);
  table.position.set(0, 0.82, headZ + length / 2);
  bed.add(table);
  const pad = m(rbox(0.6, 0.06, length - 0.1, 0.03), cushion);
  pad.position.set(0, 0.89, headZ + length / 2);
  bed.add(pad);
  const pillow = m(rbox(0.42, 0.08, 0.3, 0.04), mat('#ffffff', 0.9));
  pillow.position.set(0, 0.95, headZ + 0.2);
  bed.add(pillow);
  parent.add(bed);
  return bed;
}

function addConsole(parent: THREE.Group, x: number, z: number, kind: ScreenKind, accent: string, screens: Screen[], faceFlip: number): void {
  const desk = new THREE.Group();
  desk.position.set(x, 0, z);
  desk.rotation.y = faceFlip;
  const top = m(rbox(1.6, 0.06, 0.7, 0.02), mat('#e9ecef', 0.5));
  top.position.y = 0.76;
  desk.add(top);
  for (const sx of [-0.72, 0.72]) {
    const leg = m(rbox(0.06, 0.74, 0.6, 0.02), darkTrim);
    leg.position.set(sx, 0.37, 0);
    desk.add(leg);
  }
  const scr = new Screen(kind, accent);
  screens.push(scr);
  const monitor = m(rbox(0.9, 0.58, 0.05, 0.02), mat('#20262e', 0.4));
  monitor.position.set(0, 1.18, -0.15);
  desk.add(monitor);
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(0.84, 0.53),
    new THREE.MeshBasicMaterial({ map: scr.texture, toneMapped: false }),
  );
  face.position.set(0, 1.18, -0.12);
  desk.add(face);
  const stand = m(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 8), darkTrim);
  stand.position.set(0, 0.92, -0.17);
  desk.add(stand);
  const kb = m(rbox(0.45, 0.02, 0.15, 0.01), mat('#2b2f36', 0.6));
  kb.position.set(0, 0.8, 0.12);
  desk.add(kb);
  parent.add(desk);
}

function addCabinets(parent: THREE.Group, z: number): void {
  for (const k of [-1, 1]) {
    const c = m(rbox(1.1, 1.0, 0.55, 0.03), mat('#e8edf1', 0.6));
    c.position.set(k * 1.2, 0.5, z);
    parent.add(c);
    const handle = m(rbox(0.3, 0.03, 0.03, 0.01), metal);
    handle.position.set(k * 1.2, 0.8, z + 0.29);
    parent.add(handle);
  }
}

function addPlant(parent: THREE.Group, x: number, z: number): void {
  const pot = m(new THREE.CylinderGeometry(0.22, 0.17, 0.4, 14), mat('#d8d2c4', 0.7));
  pot.position.set(x, 0.2, z);
  parent.add(pot);
  const leaves = mat('#4c956c', 0.8);
  for (let k = 0; k < 6; k++) {
    const leaf = m(new THREE.SphereGeometry(0.18, 8, 6), leaves);
    const a = (k / 6) * Math.PI * 2;
    leaf.position.set(x + Math.cos(a) * 0.12, 0.6 + (k % 2) * 0.15, z + Math.sin(a) * 0.12);
    leaf.scale.set(0.8, 1.4, 0.8);
    parent.add(leaf);
  }
}

function eegCap(): THREE.Group {
  const g = new THREE.Group();
  const capMat = mat('#f2f2f2', 0.6);
  const cap = m(new THREE.SphereGeometry(0.182, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2.1), capMat);
  cap.position.y = 0.02;
  g.add(cap);
  const dotMat = glowMat('#3cbf8a');
  for (let ring = 0; ring < 3; ring++) {
    const n = [1, 6, 10][ring];
    const theta = [0, 0.55, 1.05][ring];
    for (let k = 0; k < n; k++) {
      const phi = (k / n) * Math.PI * 2;
      const d = m(new THREE.SphereGeometry(0.022, 8, 6), dotMat);
      d.position.set(Math.sin(theta) * Math.cos(phi) * 0.19, 0.02 + Math.cos(theta) * 0.19, Math.sin(theta) * Math.sin(phi) * 0.19);
      g.add(d);
    }
  }
  return g;
}

function recliner(parent: THREE.Group, z: number, color: string): void {
  const upholstery = mat(color, 0.8);
  const seat = m(rbox(0.75, 0.16, 0.7, 0.06), upholstery);
  seat.position.set(0, 0.45, z);
  parent.add(seat);
  const back = m(rbox(0.75, 0.9, 0.16, 0.06), upholstery);
  back.position.set(0, 0.9, z - 0.38);
  back.rotation.x = -0.25;
  parent.add(back);
  const rest = m(rbox(0.7, 0.12, 0.8, 0.05), upholstery);
  rest.position.set(0, 0.42, z + 0.72);
  parent.add(rest);
  const base = m(rbox(0.5, 0.36, 1.2, 0.04), darkTrim);
  base.position.set(0, 0.18, z + 0.2);
  parent.add(base);
  for (const sx of [-0.42, 0.42]) {
    const arm = m(rbox(0.1, 0.14, 0.6, 0.04), upholstery);
    arm.position.set(sx, 0.64, z);
    parent.add(arm);
  }
}

function speaker(parent: THREE.Group, x: number, z: number): void {
  const pole = m(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 8), darkTrim);
  pole.position.set(x, 0.55, z);
  parent.add(pole);
  const box = m(rbox(0.32, 0.48, 0.3, 0.04), mat('#22272e', 0.5));
  box.position.set(x, 1.3, z);
  box.lookAt(0, 1.3, z + 2.5);
  parent.add(box);
  const cone = m(new THREE.CylinderGeometry(0.1, 0.12, 0.04, 16), mat('#555c66', 0.4));
  cone.rotation.x = Math.PI / 2;
  cone.position.set(x, 1.25, z + 0.16);
  parent.add(cone);
}

function warningStripe(parent: THREE.Group, z: number, w: number): void {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 32;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f2c230';
  ctx.fillRect(0, 0, 256, 32);
  ctx.fillStyle = '#222';
  for (let x = -32; x < 256; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 32);
    ctx.lineTo(x + 16, 0);
    ctx.lineTo(x + 32, 0);
    ctx.lineTo(x + 16, 32);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.22), new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 }));
  p.rotation.x = -Math.PI / 2;
  p.position.set(0, 0.012, z);
  p.receiveShadow = true;
  parent.add(p);
}

function officeChair(): THREE.Group {
  const g = new THREE.Group();
  const fabric = mat('#2b2d42', 0.8);
  const seat = m(rbox(0.5, 0.08, 0.5, 0.03), fabric);
  seat.position.y = 0.5;
  g.add(seat);
  const back = m(rbox(0.48, 0.55, 0.06, 0.03), fabric);
  back.position.set(0, 0.82, -0.24);
  g.add(back);
  const pole = m(new THREE.CylinderGeometry(0.03, 0.03, 0.4, 8), metal);
  pole.position.y = 0.28;
  g.add(pole);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    const leg = m(new THREE.BoxGeometry(0.32, 0.03, 0.05), metal);
    leg.position.set(Math.cos(a) * 0.16, 0.06, Math.sin(a) * 0.16);
    leg.rotation.y = -a;
    g.add(leg);
  }
  return g;
}

export function buildMachine(roomId: RoomId, accent: string, faceFlip: number): MachineRig {
  const group = new THREE.Group();
  const glow: THREE.MeshStandardMaterial[] = [];
  const screens: Screen[] = [];
  let bed = new THREE.Group();
  let slide = 0;
  let patientPose: 'lie' | 'sit' = 'lie';
  const patientLocal = new THREE.Vector3(0, 1.06, -0.25);
  let patientFacing = 0;
  let footprint: Rect = { x0: -1.5, z0: -5.2, x1: 1.5, z1: 0 };
  let headgear: THREE.Object3D | undefined;

  addCabinets(group, -6.55);
  addPlant(group, -4.3, -6.3);

  switch (roomId) {
    case 'xray': {
      bed = addBed(group, -2.6, 2.2);
      patientLocal.set(0, 1.06, -0.35);
      const col = m(rbox(0.28, 2.6, 0.28, 0.05), shell);
      col.position.set(1.35, 1.3, -1.6);
      group.add(col);
      const arm = m(rbox(1.4, 0.18, 0.22, 0.05), shell);
      arm.position.set(0.7, 2.35, -1.6);
      group.add(arm);
      const head = m(rbox(0.5, 0.36, 0.42, 0.06), shell);
      head.position.set(0, 2.05, -1.6);
      group.add(head);
      const coll = m(new THREE.CylinderGeometry(0.12, 0.2, 0.2, 18), darkTrim);
      coll.position.set(0, 1.78, -1.6);
      group.add(coll);
      const lamp = glowMat(accent);
      glow.push(lamp);
      const lens = m(new THREE.CircleGeometry(0.12, 18), lamp);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(0, 1.675, -1.6);
      group.add(lens);
      const stand = m(rbox(0.7, 1.8, 0.12, 0.04), shell);
      stand.position.set(-3, 1.2, -5.9);
      group.add(stand);
      const plate = m(rbox(0.5, 0.6, 0.04, 0.02), mat('#1c2733', 0.4));
      plate.position.set(-3, 1.4, -5.82);
      group.add(plate);
      footprint = { x0: -1.0, z0: -3.0, x1: 1.6, z1: -0.2 };
      addConsole(group, 3.2, 2.2, 'skull', accent, screens, faceFlip);
      break;
    }
    case 'ct': {
      addGantry(group, { w: 2.3, h: 2.3, hole: 0.42, depth: 0.7, z: -3.3, color: accent, glow });
      bed = addBed(group, -2.6, 2.2);
      slide = 1.2;
      footprint = { x0: -1.3, z0: -4.0, x1: 1.3, z1: -0.2 };
      addConsole(group, 3.2, 2.2, 'slices', accent, screens, faceFlip);
      break;
    }
    case 'mri':
    case 'fmri': {
      addGantry(group, { w: 2.7, h: 2.5, hole: 0.44, depth: 2.0, z: -3.8, color: accent, glow });
      bed = addBed(group, -2.6, 2.2);
      slide = 1.4;
      footprint = { x0: -1.5, z0: -5.0, x1: 1.5, z1: -0.2 };
      warningStripe(group, 1.1, 4.2);
      if (roomId === 'fmri') {
        const screenStand = m(rbox(1.5, 1.0, 0.05, 0.02), mat('#fafafa', 0.6));
        screenStand.position.set(0, 1.7, -5.6);
        group.add(screenStand);
        const projector = m(rbox(0.4, 0.2, 0.4, 0.05), darkTrim);
        projector.position.set(-2.4, 1.1, -4.5);
        group.add(projector);
        addConsole(group, 3.2, 2.2, 'brain-heat', accent, screens, faceFlip);
      } else {
        addConsole(group, 3.2, 2.2, 'brain-gray', accent, screens, faceFlip);
      }
      // Someone wheeled a metal office chair in here. The magnet won.
      const chair = officeChair();
      chair.position.set(roomId === 'mri' ? 1.43 : -1.43, 1.25, -3.5);
      chair.rotation.set(0, roomId === 'mri' ? 0.35 : -0.35, roomId === 'mri' ? -Math.PI / 2 : Math.PI / 2);
      group.add(chair);
      break;
    }
    case 'petct': {
      addGantry(group, { w: 2.4, h: 2.4, hole: 0.42, depth: 2.4, z: -4.0, color: accent, glow });
      const band = m(new THREE.TorusGeometry(1.0, 0.05, 8, 60), mat('#c9d1d9', 0.4));
      band.position.set(0, 1.17, -3.6);
      group.add(band);
      bed = addBed(group, -2.6, 2.2);
      slide = 1.6;
      footprint = { x0: -1.4, z0: -5.4, x1: 1.4, z1: -0.2 };
      const shield = m(rbox(0.5, 1.1, 0.5, 0.06), mat('#d0a85c', 0.5, 0.3));
      shield.position.set(-3.2, 0.55, -3.5);
      group.add(shield);
      const trefoil = m(new THREE.CircleGeometry(0.15, 3), mat('#222', 0.5));
      trefoil.position.set(-3.2, 0.8, -3.24);
      group.add(trefoil);
      addConsole(group, 3.2, 2.2, 'brain-heat', accent, screens, faceFlip);
      break;
    }
    case 'eeg':
    case 'erp': {
      recliner(group, -2.8, roomId === 'eeg' ? '#3c6e71' : '#6d597a');
      patientPose = 'sit';
      patientLocal.set(0, 0.2, -2.57);
      patientFacing = 0;
      footprint = { x0: -0.8, z0: -3.4, x1: 0.8, z1: -1.6 };
      headgear = eegCap();
      const amp = m(rbox(0.5, 0.9, 0.4, 0.05), mat('#e9ecef', 0.5));
      amp.position.set(1.4, 0.45, -3.0);
      group.add(amp);
      const ampGlow = glowMat(accent);
      glow.push(ampGlow);
      const led = m(rbox(0.36, 0.05, 0.02, 0.01), ampGlow);
      led.position.set(1.4, 0.75, -2.79);
      group.add(led);
      if (roomId === 'erp') {
        speaker(group, -1.4, -3.4);
        speaker(group, 1.9, -3.4);
        const table = m(rbox(0.8, 0.05, 0.6, 0.02), mat('#f4d35e', 0.6));
        table.position.set(-2.4, 0.45, -1.2);
        group.add(table);
        const colors = ['#ef476f', '#06d6a0', '#118ab2', '#ffd166'];
        for (let k = 0; k < 5; k++) {
          const b = m(rbox(0.16, 0.16, 0.16, 0.02), mat(colors[k % 4], 0.6));
          b.position.set(-2.55 + (k % 3) * 0.17, 0.56 + Math.floor(k / 3) * 0.16, -1.2);
          b.rotation.y = k * 0.3;
          group.add(b);
        }
        addConsole(group, 3.2, 2.2, 'erp', accent, screens, faceFlip);
      } else {
        addConsole(group, 3.2, 2.2, 'eeg', accent, screens, faceFlip);
      }
      break;
    }
  }
  if (!bed.parent) {
    // Chairs have no sliding bed; the patient still needs a parent inside the room.
    group.add(bed);
  }
  return { group, bed, slide, patientLocal, patientPose, patientFacing, screens, glow, footprint, headgear };
}
