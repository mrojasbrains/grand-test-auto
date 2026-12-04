import * as THREE from 'three';
import { Agent } from './agent';
import { Character, JANITOR_LOOK } from './character';
import { mat } from './materials';
import { mergeStatic } from './merge';
import type { NavGrid, P2 } from './nav';
import type { Particles } from './particles';

interface Cart {
  group: THREE.Group;
  home: THREE.Vector3;
  homeRot: number;
  knocked: number;
  tipAxis: THREE.Vector3;
  pushDir: THREE.Vector3;
  t: number;
}

const CART_SPOTS: Array<[number, number, number]> = [
  [-12.5, 2.2, 0],
  [3.5, -2.3, 0],
  [14.5, 2.2, 0],
  [-6, 6.2, Math.PI / 2],
  [24, -2.3, 0],
];

const PUDDLE_SPOTS: P2[] = [
  { x: -16, z: 0 },
  { x: 6, z: 0.5 },
  { x: 19, z: -0.5 },
  { x: 2, z: 7 },
  { x: 17, z: 9.5 },
  { x: -26, z: -0.5 },
];

export const VENDING_SPOTS: P2[] = [
  { x: 28.3, z: 2.1 },
  { x: -8.3, z: 9.5 },
];

export const PUDDLE_RADIUS = 1.25;

function m(geo: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  const x = new THREE.Mesh(geo, material);
  x.castShadow = true;
  x.receiveShadow = true;
  return x;
}

function buildCart(): THREE.Group {
  const g = new THREE.Group();
  const frame = mat('#c9d1d9', 0.35, 0.6);
  const body = m(new THREE.BoxGeometry(0.9, 0.5, 0.55), mat('#4fa3e0', 0.5));
  body.position.y = 0.55;
  g.add(body);
  const top = m(new THREE.BoxGeometry(0.98, 0.05, 0.62), frame);
  top.position.y = 0.83;
  g.add(top);
  for (const [x, z] of [
    [-0.38, -0.22],
    [0.38, -0.22],
    [-0.38, 0.22],
    [0.38, 0.22],
  ]) {
    const leg = m(new THREE.CylinderGeometry(0.02, 0.02, 0.28, 6), frame);
    leg.position.set(x, 0.17, z);
    g.add(leg);
    const wheel = m(new THREE.SphereGeometry(0.05, 8, 6), mat('#222', 0.6));
    wheel.position.set(x, 0.05, z);
    g.add(wheel);
  }
  const colors = ['#e63946', '#f1faee', '#ffb703', '#8ecae6'];
  for (let k = 0; k < 4; k++) {
    const b = m(new THREE.CylinderGeometry(0.045, 0.045, 0.2, 10), mat(colors[k], 0.3));
    b.position.set(-0.3 + k * 0.2, 0.96, -0.1 + (k % 2) * 0.18);
    g.add(b);
  }
  const handle = m(new THREE.TorusGeometry(0.2, 0.02, 6, 16, Math.PI), frame);
  handle.position.set(0.5, 0.9, 0);
  handle.rotation.y = Math.PI / 2;
  g.add(handle);
  return g;
}

function wetFloorSign(): THREE.Group {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffd60a';
  ctx.fillRect(0, 0, 128, 192);
  ctx.fillStyle = '#111';
  ctx.font = '700 26px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('CAUTION', 64, 40);
  ctx.font = '700 22px Inter, sans-serif';
  ctx.fillText('WET', 64, 150);
  ctx.fillText('FLOOR', 64, 176);
  ctx.beginPath();
  ctx.arc(64, 95, 26, 0, Math.PI * 2);
  ctx.lineWidth = 6;
  ctx.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, side: THREE.DoubleSide });
  const g = new THREE.Group();
  for (const s of [1, -1]) {
    const p = m(new THREE.PlaneGeometry(0.4, 0.62), material);
    p.position.set(0, 0.3, s * 0.1);
    p.rotation.x = s * 0.32;
    g.add(p);
  }
  return g;
}

function mop(): THREE.Group {
  const g = new THREE.Group();
  const stick = m(new THREE.CylinderGeometry(0.02, 0.02, 1.4, 6), mat('#a0522d', 0.6));
  stick.position.set(0, 0.7, 0);
  g.add(stick);
  const head = m(new THREE.CylinderGeometry(0.12, 0.16, 0.12, 10), mat('#e9ecef', 0.9));
  head.position.set(0, 0.06, 0);
  g.add(head);
  const bucket = m(new THREE.CylinderGeometry(0.2, 0.17, 0.32, 14), mat('#ffd60a', 0.5));
  bucket.position.set(0.55, 0.16, 0.1);
  g.add(bucket);
  return g;
}

// Physical comedy props: tip-over carts, a wet floor with a janitor, vending machine detours.
export class Gags {
  readonly janitor: Agent;
  private carts: Cart[] = [];
  private puddle: THREE.Mesh;
  private sign: THREE.Group;
  private mopProp: THREE.Group;
  private puddleSpot: P2;
  private relocateT = 28;
  private puddleOpacity = 0;
  private moving = false;

  constructor(
    scene: THREE.Scene,
    private nav: NavGrid,
    private particles: Particles,
  ) {
    for (const [x, z, r] of CART_SPOTS) {
      const g = buildCart();
      // A cart tips over as one piece, so its parts can be one mesh per colour.
      mergeStatic(g, new Set());
      g.position.set(x, 0, z);
      g.rotation.y = r;
      scene.add(g);
      this.carts.push({ group: g, home: g.position.clone(), homeRot: r, knocked: -1, tipAxis: new THREE.Vector3(), pushDir: new THREE.Vector3(), t: 0 });
    }
    this.puddle = new THREE.Mesh(
      new THREE.CircleGeometry(PUDDLE_RADIUS, 40).rotateX(-Math.PI / 2),
      new THREE.MeshPhysicalMaterial({ color: '#a9d8ff', roughness: 0.02, metalness: 0.1, transparent: true, opacity: 0, clearcoat: 1 }),
    );
    this.puddle.position.y = 0.012;
    this.puddle.receiveShadow = true;
    scene.add(this.puddle);
    this.sign = wetFloorSign();
    scene.add(this.sign);
    this.janitor = new Agent(new Character(JANITOR_LOOK), 2.2);
    this.mopProp = mop();
    this.mopProp.position.set(0.32, 0, 0.35);
    this.mopProp.rotation.z = -0.35;
    this.janitor.ch.root.add(this.mopProp);
    scene.add(this.janitor.ch.root);
    // Start away from Dr. Mehra's office door, where every shift begins.
    this.puddleSpot = PUDDLE_SPOTS[1 + Math.floor(Math.random() * (PUDDLE_SPOTS.length - 1))];
    this.placePuddle(this.puddleSpot);
    this.janitor.place(this.puddleSpot.x + 1.6, this.puddleSpot.z + 0.4, -Math.PI / 2);
  }

  private placePuddle(p: P2): void {
    this.puddle.position.x = p.x;
    this.puddle.position.z = p.z;
    this.sign.position.set(p.x - 1.3, 0, p.z - 0.9);
    this.sign.rotation.y = 0.5;
  }

  isOnPuddle(x: number, z: number): boolean {
    return this.puddleOpacity > 0.3 && Math.hypot(x - this.puddle.position.x, z - this.puddle.position.z) < PUDDLE_RADIUS;
  }

  // Knocks over any cart the mover runs into. Returns true when something tipped.
  bumpCarts(pos: THREE.Vector3, speed: number): boolean {
    if (speed < 1.5) {
      return false;
    }
    let tipped = false;
    for (const c of this.carts) {
      if (c.knocked >= 0) {
        continue;
      }
      const dx = c.group.position.x - pos.x;
      const dz = c.group.position.z - pos.z;
      if (dx * dx + dz * dz > 0.75 * 0.75) {
        continue;
      }
      c.pushDir.set(dx, 0, dz).normalize();
      c.tipAxis.set(c.pushDir.z, 0, -c.pushDir.x);
      c.knocked = 0;
      c.t = 0;
      this.particles.clutter(c.group.position.clone(), 8);
      tipped = true;
    }
    return tipped;
  }

  update(dt: number, player: THREE.Vector3): void {
    for (const c of this.carts) {
      if (c.knocked < 0) {
        continue;
      }
      c.knocked += dt;
      const k = Math.min(1, c.knocked / 0.35);
      const ease = 1 - (1 - k) * (1 - k);
      c.group.quaternion.setFromAxisAngle(c.tipAxis, ease * (Math.PI / 2 - 0.05)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), c.homeRot));
      c.group.position.copy(c.home).addScaledVector(c.pushDir, ease * 0.55);
      c.group.position.y = Math.sin(ease * Math.PI / 2) * 0.3;
      if (c.knocked > 14 && player.distanceTo(c.home) > 9) {
        c.knocked = -1;
        c.group.position.copy(c.home);
        c.group.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), c.homeRot);
      }
    }

    // The janitor mops one spot, then moves on to make a new puddle elsewhere.
    this.relocateT -= dt;
    const j = this.janitor;
    if (!this.moving && this.relocateT <= 0) {
      this.moving = true;
      const options = PUDDLE_SPOTS.filter((p) => p !== this.puddleSpot && Math.hypot(p.x - player.x, p.z - player.z) > 6);
      this.puddleSpot = options[Math.floor(Math.random() * options.length)] ?? PUDDLE_SPOTS[0];
      const stand = this.nav.nearestWalkable(this.puddleSpot.x + 1.6, this.puddleSpot.z + 0.4);
      j.path = this.nav.findPath(j.pos, stand);
    }
    const target = this.moving ? 0 : 0.55;
    this.puddleOpacity += (target - this.puddleOpacity) * Math.min(1, dt * (this.moving ? 3 : 0.8));
    (this.puddle.material as THREE.MeshPhysicalMaterial).opacity = this.puddleOpacity;
    this.puddle.visible = this.puddleOpacity > 0.02;
    this.sign.visible = !this.moving;
    if (this.moving) {
      const walking = !j.ch.busy() && j.update(dt);
      if (!walking && j.path.length === 0) {
        this.moving = false;
        this.relocateT = 26 + Math.random() * 10;
        this.placePuddle(this.puddleSpot);
      }
    } else {
      j.faceTowards(this.puddle.position.x, this.puddle.position.z);
      j.idle(dt);
      // Mopping motion.
      this.mopProp.rotation.x = Math.sin(performance.now() / 180) * 0.35;
    }
    j.ch.update(dt);
  }
}
