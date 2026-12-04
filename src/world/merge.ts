import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const SHARED = ['position', 'normal', 'uv'];

// Materials that look identical can share a draw call even if they are separate objects
// (e.g. every tree got its own copy of the same green). Textured or animated ones match by identity.
function signature(m: THREE.Material, unique: Set<THREE.Material>): string {
  const sm = m as THREE.MeshStandardMaterial;
  if (unique.has(m) || sm.map || !sm.isMeshStandardMaterial) {
    return m.uuid;
  }
  return [
    m.type,
    sm.color.getHexString(),
    sm.emissive.getHexString(),
    sm.emissiveIntensity,
    sm.roughness,
    sm.metalness,
    sm.flatShading,
    m.side,
    sm.vertexColors,
    m.opacity,
  ].join('|');
}

// Static props that share a material become one mesh: hundreds of draw calls become dozens.
// Objects in `keep` (and everything under them) stay separate because they move, fade or toggle.
export function mergeStatic(root: THREE.Object3D, keep: Set<THREE.Object3D>, unique = new Set<THREE.Material>()): void {
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert();
  const groups = new Map<string, THREE.Mesh[]>();
  const visit = (o: THREE.Object3D): void => {
    if (keep.has(o) || !o.visible) {
      return;
    }
    const mesh = o as THREE.Mesh;
    const material = mesh.material as THREE.Material;
    const mergeable =
      mesh.isMesh && !(mesh as THREE.SkinnedMesh).isSkinnedMesh && !Array.isArray(mesh.material) && !material.transparent && o.children.length === 0;
    if (mergeable) {
      const key = `${signature(material, unique)}|${mesh.castShadow}|${mesh.receiveShadow}`;
      const list = groups.get(key) ?? [];
      list.push(mesh);
      groups.set(key, list);
    }
    for (const c of [...o.children]) {
      visit(c);
    }
  };
  visit(root);

  for (const list of groups.values()) {
    if (list.length < 2) {
      continue;
    }
    const names = SHARED.filter((n) => list.every((m) => m.geometry.getAttribute(n) !== undefined));
    const mixedIndex = list.some((m) => m.geometry.index) && list.some((m) => !m.geometry.index);
    const geos = list.map((m) => {
      let g = m.geometry.clone();
      if (mixedIndex && g.index) {
        g = g.toNonIndexed();
      }
      for (const n of Object.keys(g.attributes)) {
        if (!names.includes(n)) {
          g.deleteAttribute(n);
        }
      }
      g.morphAttributes = {};
      g.clearGroups();
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toRoot, m.matrixWorld));
      return g;
    });
    const merged = mergeGeometries(geos, false);
    for (const g of geos) {
      g.dispose();
    }
    if (!merged) {
      continue;
    }
    const first = list[0];
    const out = new THREE.Mesh(merged, first.material);
    out.castShadow = first.castShadow;
    out.receiveShadow = first.receiveShadow;
    root.add(out);
    for (const m of list) {
      m.removeFromParent();
    }
  }
}
