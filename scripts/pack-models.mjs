// Converts the Quaternius .gltf characters into compact .glb files for the web.
// Animations are kept only in anims.glb; every character shares that skeleton.
// Usage: node scripts/pack-models.mjs <srcDir> <outDir>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, quantize, meshopt, resample } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const [src, out] = process.argv.slice(2);
await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.encoder': MeshoptEncoder,
  'meshopt.decoder': MeshoptDecoder,
});

for (const f of readdirSync(src).filter((x) => x.endsWith('.gltf'))) {
  const name = path.basename(f, '.gltf');
  const doc = await io.read(path.join(src, f));
  for (const a of doc.getRoot().listAnimations()) {
    a.dispose();
  }
  await doc.transform(prune(), dedup(), quantize(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const dst = path.join(out, `${name}.glb`);
  await io.write(dst, doc);
  console.log(name, statSync(dst).size);
}

// Animation library: the base character with its clips, mesh dropped.
const animDoc = await io.read(path.join(src, 'BaseCharacter.gltf'));
for (const m of animDoc.getRoot().listMeshes()) {
  m.dispose();
}
await animDoc.transform(resample(), prune({ keepLeaves: true }), dedup(), quantize(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(path.join(out, 'anims.glb'), animDoc);
console.log('anims', statSync(path.join(out, 'anims.glb')).size);
