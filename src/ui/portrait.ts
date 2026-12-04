import * as THREE from 'three';
import type { Look } from '../data/cases';
import { Character } from '../world/character';

let renderer: THREE.WebGLRenderer | null = null;
const cache = new Map<string, string>();

export function portraitFor(key: string, look: Look, bg: string): string {
  const hit = cache.get(key);
  if (hit) {
    return hit;
  }
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(256, 256, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
  }
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(bg);
  scene.add(new THREE.HemisphereLight('#ffffff', '#8899aa', 2.2));
  const key1 = new THREE.DirectionalLight('#fff4e0', 2.4);
  key1.position.set(1.5, 2.5, 3);
  scene.add(key1);
  const ch = new Character(look);
  ch.root.rotation.y = -0.35;
  scene.add(ch.root);
  ch.root.updateMatrixWorld(true);
  const head = ch.headWorldPosition();
  const cam = new THREE.PerspectiveCamera(30, 1, 0.05, 20);
  // The Head bone sits at the neck; these characters have big heads, so aim well above it.
  const s = look.scale;
  cam.position.set(head.x + 0.25 * s, head.y + 0.42 * s, head.z + 1.9 * s);
  cam.lookAt(head.x, head.y + 0.24 * s, head.z);
  renderer.render(scene, cam);
  const url = renderer.domElement.toDataURL('image/png');
  cache.set(key, url);
  return url;
}
