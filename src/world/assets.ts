import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const MODEL_NAMES = [
  'BaseCharacter',
  'Casual_Male',
  'Casual_Female',
  'Casual2_Male',
  'Casual2_Female',
  'Casual3_Male',
  'Casual3_Female',
  'Casual_Bald',
  'OldClassy_Male',
  'OldClassy_Female',
  'Doctor_Female_Old',
  'Doctor_Female_Young',
  'Doctor_Male_Young',
  'Doctor_Male_Old',
  'Worker_Male',
  'Worker_Female',
  'Soldier_Male',
  'Kimono_Male',
  'Suit_Male',
  'Suit_Female',
  'Chef_Male',
] as const;

export type ModelName = (typeof MODEL_NAMES)[number];

export interface ModelTemplate {
  scene: THREE.Group;
  height: number;
}

// A run of vertices in a merged character mesh that came from one source material.
export interface PartRange {
  name: string;
  start: number;
  count: number;
  // A hex number, not a Color: clones copy userData through JSON.
  color: number;
}

// Every character shares one material; per-part colours live in a vertex colour attribute.
export const CHARACTER_MATERIAL = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.5,
  metalness: 0,
  side: THREE.DoubleSide,
});

const templates = new Map<ModelName, ModelTemplate>();
const clips = new Map<string, THREE.AnimationClip>();

export async function loadAssets(onProgress: (done: number, total: number) => void): Promise<void> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const base = `${import.meta.env.BASE_URL}models/`;
  const total = MODEL_NAMES.length + 1;
  let done = 0;
  const tick = (): void => {
    done++;
    onProgress(done, total);
  };
  const animTask = loader.loadAsync(`${base}anims.glb`).then((g) => {
    for (const c of g.animations) {
      clips.set(c.name, c);
    }
    tick();
  });
  const modelTasks = MODEL_NAMES.map((name) =>
    loader.loadAsync(`${base}${name}.glb`).then((g) => {
      mergeParts(g.scene);
      const box = new THREE.Box3().setFromObject(g.scene);
      templates.set(name, { scene: g.scene, height: box.max.y - box.min.y });
      tick();
    }),
  );
  await Promise.all([animTask, ...modelTasks]);
}

export function template(name: ModelName): ModelTemplate {
  const t = templates.get(name);
  if (!t) {
    throw new Error(`model ${name} not loaded`);
  }
  return t;
}

export function clip(name: string): THREE.AnimationClip {
  const c = clips.get(name);
  if (!c) {
    throw new Error(`clip ${name} not loaded`);
  }
  return c;
}

// Dequantised copy with only what skinning needs, so parts with different encodings merge.
function plainGeometry(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const n = src.attributes.position.count;
  const vec = (name: string, size: number): Float32Array => {
    const a = src.getAttribute(name);
    const out = new Float32Array(n * size);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < size; k++) {
        out[i * size + k] = a.getComponent(i, k);
      }
    }
    return out;
  };
  g.setAttribute('position', new THREE.BufferAttribute(vec('position', 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(vec('normal', 3), 3));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(vec('skinWeight', 4), 4));
  const si = src.getAttribute('skinIndex');
  const idx = new Uint16Array(n * 4);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 4; k++) {
      idx[i * 4 + k] = si.getComponent(i, k);
    }
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(idx, 4));
  const index = src.index;
  g.setIndex(index ? Array.from(index.array as ArrayLike<number>) : [...Array(n).keys()]);
  return g;
}

export function partColors(parts: PartRange[], overrides: Record<string, string>): THREE.BufferAttribute {
  const total = parts.reduce((a, p) => a + p.count, 0);
  const arr = new Float32Array(total * 3);
  const c = new THREE.Color();
  for (const p of parts) {
    const hex = overrides[p.name];
    if (hex) {
      c.set(hex);
    } else {
      c.setHex(p.color);
    }
    for (let i = p.start; i < p.start + p.count; i++) {
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
    }
  }
  return new THREE.BufferAttribute(arr, 3);
}

// Each source model is ~6 skinned meshes (one per material). Merging them into one mesh cuts a
// character from 6 draw calls (12 with shadows) to 1 (2).
function mergeParts(scene: THREE.Group): void {
  const byParent = new Map<THREE.Object3D, THREE.SkinnedMesh[]>();
  scene.traverse((o) => {
    const sm = o as THREE.SkinnedMesh;
    if (sm.isSkinnedMesh && sm.parent) {
      const list = byParent.get(sm.parent) ?? [];
      list.push(sm);
      byParent.set(sm.parent, list);
    }
  });
  scene.updateMatrixWorld(true);
  for (const [parent, list] of byParent) {
    const parts: PartRange[] = [];
    let start = 0;
    const geos = list.map((sm) => {
      const g = plainGeometry(sm.geometry);
      const material = sm.material as THREE.MeshStandardMaterial;
      const count = g.attributes.position.count;
      parts.push({ name: material.name, start, count, color: material.color.getHex() });
      start += count;
      return g;
    });
    const merged = mergeGeometries(geos, false);
    if (!merged) {
      continue;
    }
    merged.setAttribute('color', partColors(parts, {}));
    const first = list[0];
    const body = new THREE.SkinnedMesh(merged, CHARACTER_MATERIAL);
    body.name = 'body';
    body.userData.parts = parts;
    body.position.copy(first.position);
    body.quaternion.copy(first.quaternion);
    body.scale.copy(first.scale);
    parent.add(body);
    body.updateMatrixWorld(true);
    body.bind(first.skeleton, first.bindMatrix);
    for (const sm of list) {
      sm.removeFromParent();
    }
    // Culling sphere from the rest pose, padded for animations that swing limbs or fall over.
    body.computeBoundingSphere();
    body.boundingSphere!.radius *= 1.6;
  }
}
