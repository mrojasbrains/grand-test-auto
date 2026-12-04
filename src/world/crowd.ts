import * as THREE from 'three';
import { Agent } from './agent';
import { CHEF_LOOK, CROWD_LOOKS, Character, SEATED_LOOKS } from './character';
import { WANDER_SPOTS } from './layout';
import type { NavGrid } from './nav';

export interface Body {
  agent: Agent;
  radius: number;
  // Heavier bodies get pushed less; Infinity never moves.
  mass: number;
  isPlayer?: boolean;
}

interface Walker {
  agent: Agent;
  wait: number;
  bumpCooldown: number;
}

interface Seat {
  x: number;
  z: number;
  facing: number;
}

// Chairs in the lobby rows and around cafe tables.
const SEATS: Seat[] = [
  ...[-1.5, 0.5, 2.5, 3.5].map((x) => ({ x, z: 10.8, facing: Math.PI })),
  ...[-0.5, 1.5, 4.5].map((x) => ({ x, z: 12.0, facing: 0 })),
  { x: 13.6 + Math.cos(0.4) * 0.95, z: 11.6 + Math.sin(0.4) * 0.95, facing: Math.atan2(-Math.cos(0.4), -Math.sin(0.4)) },
  { x: 18 + Math.cos(0.4 + 2.09) * 0.95, z: 7.4 + Math.sin(0.4 + 2.09) * 0.95, facing: Math.atan2(-Math.cos(2.49), -Math.sin(2.49)) },
  { x: 25 + Math.cos(0.4 + 4.19) * 0.95, z: 9.8 + Math.sin(0.4 + 4.19) * 0.95, facing: Math.atan2(-Math.cos(4.59), -Math.sin(4.59)) },
];

const CHATTER = [
  'Has anyone seen my stethoscope?',
  'Who keeps parking wheelchairs next to the MRI?',
  'I have been on shift for 31 hours.',
  'The cafe is out of samosas. Again.',
  'Is the magnet supposed to hum like that?',
  'Code beige in the cafe. Someone spilled soup.',
  'My pager just said "lol".',
  'Did the interns get faster this year?',
  'I think the vending machine ate my coin.',
  'Brainwaves are just brain vibes, right?',
];

export type BumpEffect = 'papers' | 'coffee' | 'none';

export interface BumpReaction {
  line: string;
  effect: BumpEffect;
}

// What a bumped person says always matches what visibly goes flying.
export const BUMP_REACTIONS: BumpReaction[] = [
  { line: 'My notes!', effect: 'papers' },
  { line: 'I had those in ORDER!', effect: 'papers' },
  { line: 'I\'m a doctor, not a bowling pin!', effect: 'papers' },
  { line: 'My coffee!', effect: 'coffee' },
  { line: 'That was my last coffee!', effect: 'coffee' },
  { line: 'Watch it!', effect: 'none' },
  { line: 'Rude.', effect: 'none' },
  { line: 'Walk, don\'t run!', effect: 'none' },
  { line: 'Excuse YOU.', effect: 'none' },
  { line: 'Interns these days...', effect: 'none' },
];

export class Crowd {
  readonly walkers: Walker[] = [];
  readonly seated: Character[] = [];
  private chatterT = 4;
  // Weaker devices show fewer people; the rest are hidden and skipped entirely.
  private activeWalkers: number;

  constructor(
    scene: THREE.Scene,
    private nav: NavGrid,
  ) {
    for (let k = 0; k < CROWD_LOOKS.length; k++) {
      const look = CROWD_LOOKS[k % CROWD_LOOKS.length];
      const a = new Agent(new Character(look), 1.3 + Math.random() * 0.7);
      const s = WANDER_SPOTS[k % WANDER_SPOTS.length];
      const p = nav.nearestWalkable(s.x + Math.random() * 2 - 1, s.z + Math.random() * 2 - 1);
      a.place(p.x, p.z, Math.random() * Math.PI * 2);
      scene.add(a.ch.root);
      this.walkers.push({ agent: a, wait: Math.random() * 4, bumpCooldown: 0 });
    }
    const seats = [...SEATS].sort(() => Math.random() - 0.5).slice(0, SEATED_LOOKS.length);
    seats.forEach((seat, k) => {
      const c = new Character(SEATED_LOOKS[k % SEATED_LOOKS.length]);
      c.setPose('sit');
      c.root.position.set(seat.x, 0.18, seat.z);
      c.root.rotation.y = seat.facing;
      scene.add(c.root);
      this.seated.push(c);
    });
    const chef = new Character(CHEF_LOOK);
    chef.root.position.set(20, 0, 16.4);
    chef.root.rotation.y = Math.PI;
    scene.add(chef.root);
    this.seated.push(chef);
    this.activeWalkers = this.walkers.length;
  }

  setDensity(walkers: number, seated: number): void {
    this.activeWalkers = Math.min(walkers, this.walkers.length);
    this.walkers.forEach((w, k) => {
      w.agent.ch.root.visible = k < this.activeWalkers;
    });
    // The chef (last) always stays.
    this.seated.forEach((c, k) => {
      c.root.visible = k >= this.seated.length - 1 || k < seated;
    });
  }

  private active(): Walker[] {
    return this.walkers.slice(0, this.activeWalkers);
  }

  bodies(): Body[] {
    return this.active().map((w) => ({ agent: w.agent, radius: 0.36, mass: 1 }));
  }

  walker(agent: Agent): Walker | undefined {
    return this.active().find((w) => w.agent === agent);
  }

  update(dt: number, wanders: (a: Agent) => THREE.Vector3 | null): void {
    for (const w of this.active()) {
      w.bumpCooldown = Math.max(0, w.bumpCooldown - dt);
      if (w.agent.ch.busy()) {
        w.agent.idle(dt);
      } else if (w.agent.path.length > 0) {
        w.agent.update(dt);
      } else {
        w.agent.idle(dt);
        w.wait -= dt;
        if (w.wait <= 0) {
          const override = wanders(w.agent);
          const s = WANDER_SPOTS[Math.floor(Math.random() * WANDER_SPOTS.length)];
          const target = override ?? new THREE.Vector3(s.x + Math.random() * 3 - 1.5, 0, s.z + Math.random() * 3 - 1.5);
          w.agent.path = this.nav.findPath(w.agent.pos, { x: target.x, z: target.z });
          w.wait = 1 + Math.random() * 5;
        }
      }
      w.agent.ch.update(dt);
    }
    for (const c of this.seated) {
      if (c.root.visible) {
        c.update(dt);
      }
    }
  }

  // Picks someone nearby to say something, now and then.
  chatter(dt: number, near: THREE.Vector3, say: (target: THREE.Object3D, text: string) => void): void {
    this.chatterT -= dt;
    if (this.chatterT > 0) {
      return;
    }
    this.chatterT = 5 + Math.random() * 6;
    const close = this.active().filter((w) => w.agent.pos.distanceTo(near) < 14);
    if (close.length === 0) {
      return;
    }
    const w = close[Math.floor(Math.random() * close.length)];
    say(w.agent.ch.root, CHATTER[Math.floor(Math.random() * CHATTER.length)]);
  }
}

// Pushes overlapping people apart; reports the bodies the player ran into.
export function resolveCollisions(bodies: Body[], nav: NavGrid): Body[] {
  const hits: Body[] = [];
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i];
      const b = bodies[j];
      const dx = b.agent.pos.x - a.agent.pos.x;
      const dz = b.agent.pos.z - a.agent.pos.z;
      const min = a.radius + b.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min) {
        continue;
      }
      const d = Math.sqrt(d2) || 0.001;
      const overlap = min - d;
      const nx = d2 > 0 ? dx / d : 1;
      const nz = d2 > 0 ? dz / d : 0;
      const wa = a.mass === Infinity ? 0 : b.mass === Infinity ? 1 : b.mass / (a.mass + b.mass);
      const wb = 1 - wa;
      push(a, -nx * overlap * wa, -nz * overlap * wa, nav);
      push(b, nx * overlap * wb, nz * overlap * wb, nav);
      if (a.isPlayer) {
        hits.push(b);
      } else if (b.isPlayer) {
        hits.push(a);
      }
    }
  }
  return hits;
}

function push(b: Body, dx: number, dz: number, nav: NavGrid): void {
  if (dx === 0 && dz === 0) {
    return;
  }
  const p = b.agent.pos;
  if (nav.isWalkable(p.x + dx, p.z)) {
    p.x += dx;
  }
  if (nav.isWalkable(p.x, p.z + dz)) {
    p.z += dz;
  }
}
