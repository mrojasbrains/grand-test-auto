import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { clip, partColors, template, type ModelName, type PartRange } from './assets';

export interface Look {
  model: ModelName;
  scale: number;
  colors?: Record<string, string>;
}

export type Pose = 'stand' | 'sit' | 'lie' | 'carry' | 'float';

const BASE_HEIGHT = 1.75;

// The source models ship with near-black skin and white eye patches; give everyone a human
// skin tone and dark eyes instead.
const SKIN_TONES = ['#f6d3b3', '#eabf94', '#d9a173', '#c68642', '#a8693f', '#8d5524', '#6b3e22', '#f1c9a5'];
const EYE_COLOR = '#24201f';

// Stable per look, so a patient's portrait matches the patient in the world.
function skinFor(look: Look): string {
  const key = `${look.model}|${look.scale}|${JSON.stringify(look.colors ?? {})}`;
  let h = 0;
  for (let i = 0; i < key.length; i++) {
    h = (h * 31 + key.charCodeAt(i)) | 0;
  }
  return SKIN_TONES[Math.abs(h) % SKIN_TONES.length];
}
// Ground speeds (m/s) the Walk and Run clips look right at, for a full-size character.
const WALK_REF = 1.9;
const RUN_REF = 5.2;

// Looks with identical colours (a patient and their portrait) share one geometry.
const geometryCache = new Map<string, THREE.BufferGeometry>();

function recolored(model: string, base: THREE.BufferGeometry, parts: PartRange[], colors: Record<string, string>): THREE.BufferGeometry {
  const key = `${model}|${JSON.stringify(colors)}`;
  const hit = geometryCache.get(key);
  if (hit) {
    return hit;
  }
  // Shares every buffer with the template except the colours.
  const g = new THREE.BufferGeometry();
  g.setIndex(base.index);
  for (const [name, attr] of Object.entries(base.attributes)) {
    g.setAttribute(name, attr);
  }
  g.setAttribute('color', partColors(parts, colors));
  geometryCache.set(key, g);
  return g;
}

export class Character {
  readonly root = new THREE.Group();
  readonly height: number;
  speed = 0;
  // Extra height for standing on something, like a skateboard.
  lift = 0;
  private pivot = new THREE.Group();
  private model: THREE.Object3D;
  private head: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  private current: THREE.AnimationAction | null = null;
  private oneShot: { action: THREE.AnimationAction; onDone?: () => void } | null = null;
  private pose: Pose = 'stand';
  private t = Math.random() * 10;

  constructor(readonly look: Look) {
    const tpl = template(look.model);
    this.model = cloneSkinned(tpl.scene);
    this.model.scale.setScalar((BASE_HEIGHT / tpl.height) * look.scale);
    this.height = BASE_HEIGHT * look.scale;
    const colors: Record<string, string> = { Skin: skinFor(look), Face: EYE_COLOR, ...look.colors };
    this.model.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isMesh) {
        return;
      }
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = true;
      const parts = mesh.userData.parts as PartRange[] | undefined;
      if (parts) {
        mesh.geometry = recolored(look.model, mesh.geometry, parts, colors);
      }
    });
    this.pivot.add(this.model);
    this.root.add(this.pivot);
    this.head = this.model.getObjectByName('Head') ?? this.model;
    this.mixer = new THREE.AnimationMixer(this.model);
    this.mixer.addEventListener('finished', (e) => {
      const os = this.oneShot;
      if (os && e.action === os.action) {
        this.oneShot = null;
        os.onDone?.();
      }
    });
    this.fadeTo('Idle', 0);
    this.mixer.update(0);
  }

  private action(name: string): THREE.AnimationAction {
    return this.mixer.clipAction(clip(name));
  }

  private fadeTo(name: string, dur: number, once = false): THREE.AnimationAction {
    const next = this.action(name);
    if (this.current === next && !once) {
      return next;
    }
    next.reset();
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = once;
    next.timeScale = 1;
    next.setEffectiveWeight(1);
    next.play();
    if (this.current && this.current !== next && dur > 0) {
      this.current.crossFadeTo(next, dur, false);
    } else if (this.current && this.current !== next) {
      this.current.stop();
    }
    this.current = next;
    return next;
  }

  headObject(): THREE.Object3D {
    return this.head;
  }

  headWorldPosition(target = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.head.getWorldPosition(target);
  }

  getPose(): Pose {
    return this.pose;
  }

  setPose(p: Pose): void {
    this.pose = p;
    this.oneShot = null;
    this.pivot.rotation.set(0, 0, 0);
    this.pivot.position.set(0, 0, 0);
    if (p === 'sit' || p === 'float') {
      const a = this.fadeTo('SitDown', 0, true);
      a.time = a.getClip().duration;
    }
    if (p === 'lie') {
      this.fadeTo('Idle', 0);
      this.pivot.rotation.x = -Math.PI / 2;
      this.pivot.position.y = 0.16 * this.look.scale;
    }
    if (p === 'stand' || p === 'carry') {
      this.fadeTo('Idle', 0.15);
    }
    this.mixer.update(0);
  }

  // Plays a clip once, then returns to normal movement.
  playOnce(name: string, onDone?: () => void, timeScale = 1): void {
    const a = this.fadeTo(name, 0.12, true);
    a.timeScale = timeScale;
    this.oneShot = { action: a, onDone };
  }

  busy(): boolean {
    return this.oneShot !== null;
  }

  update(dt: number): void {
    this.t += dt;
    // A seated pose is a single held frame: nothing to animate until something else plays.
    if (this.pose === 'sit' && !this.oneShot) {
      return;
    }
    if (!this.oneShot) {
      this.locomotion();
    }
    if (this.pose === 'float') {
      this.pivot.position.y = 0.45 + Math.sin(this.t * 1.6) * 0.08;
    }
    if (this.pose === 'stand' || this.pose === 'carry') {
      this.pivot.position.y = this.lift;
    }
    this.mixer.update(dt);
  }

  private locomotion(): void {
    if (this.pose === 'sit' || this.pose === 'float' || this.pose === 'lie') {
      return;
    }
    const s = this.speed / this.look.scale;
    const carry = this.pose === 'carry';
    if (this.speed < 0.15) {
      const a = this.fadeTo(carry ? 'Walk_Carry' : 'Idle', 0.2);
      a.timeScale = carry ? 0.05 : 1;
      return;
    }
    if (s < 3.4) {
      const a = this.fadeTo(carry ? 'Walk_Carry' : 'Walk', 0.2);
      a.timeScale = THREE.MathUtils.clamp(s / WALK_REF, 0.6, 1.9);
      return;
    }
    const a = this.fadeTo(carry ? 'Run_Carry' : 'Run', 0.2);
    a.timeScale = THREE.MathUtils.clamp(s / RUN_REF, 0.7, 1.6);
  }
}

export const INTERN_LOOK: Look = {
  model: 'Doctor_Male_Young',
  scale: 1,
  colors: { Main: '#2a9d8f' },
};

export const BOSS_LOOK: Look = {
  model: 'Doctor_Female_Old',
  scale: 1.02,
};

// Hospital staff and visitors who walk around.
export const CROWD_LOOKS: Look[] = [
  { model: 'Doctor_Female_Young', scale: 0.97 },
  { model: 'Doctor_Male_Old', scale: 1.0 },
  { model: 'Doctor_Female_Young', scale: 0.98, colors: { Main: '#f4a3b5' } },
  { model: 'Doctor_Male_Young', scale: 1.02, colors: { Main: '#5c7cfa' } },
  { model: 'Suit_Male', scale: 1.0 },
  { model: 'Suit_Female', scale: 0.97 },
  { model: 'OldClassy_Female', scale: 0.95 },
  { model: 'OldClassy_Male', scale: 0.97, colors: { Shirt: '#7a9e7e' } },
  { model: 'Casual_Male', scale: 1.0, colors: { Shirt: '#e76f51' } },
  { model: 'Casual_Female', scale: 0.96, colors: { Shirt: '#2a9d8f' } },
  { model: 'Casual2_Male', scale: 1.0, colors: { Shirt: '#6d597a' } },
  { model: 'Casual2_Female', scale: 0.95, colors: { Shirt: '#e9c46a' } },
  { model: 'Casual3_Male', scale: 1.03, colors: { Shirt: '#264653' } },
  { model: 'Casual3_Female', scale: 0.96, colors: { Shirt: '#f28482' } },
  { model: 'Doctor_Male_Old', scale: 0.98, colors: { Main: '#a8dadc' } },
  { model: 'Casual_Bald', scale: 1.0, colors: { Shirt: '#adb5bd' } },
];

export const SEATED_LOOKS: Look[] = [
  { model: 'OldClassy_Male', scale: 0.96 },
  { model: 'Casual_Female', scale: 0.95, colors: { Shirt: '#ffafcc' } },
  { model: 'Casual3_Male', scale: 1.0, colors: { Shirt: '#90be6d' } },
  { model: 'Casual2_Female', scale: 0.9, colors: { Shirt: '#4cc9f0' } },
  { model: 'Suit_Male', scale: 1.0, colors: { Shirt: '#ffd6a5' } },
  { model: 'Casual_Bald', scale: 0.98, colors: { Shirt: '#f4a261' } },
  { model: 'OldClassy_Female', scale: 0.93, colors: { Shirt: '#cdb4db' } },
  { model: 'Casual_Male', scale: 0.7, colors: { Shirt: '#06d6a0' } },
];

export const JANITOR_LOOK: Look = { model: 'Worker_Female', scale: 0.98 };
export const CHEF_LOOK: Look = { model: 'Chef_Male', scale: 1.02 };
