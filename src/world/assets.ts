import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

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
