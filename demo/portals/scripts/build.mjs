// Bundles both views and copies the pond world record into public/.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
rmSync(here('public/build'), { recursive: true, force: true });
mkdirSync(here('public/worlds'), { recursive: true });
copyFileSync(here('../../packages/world/fixtures/pond.world.json'), here('public/worlds/pond.world.json'));
copyFileSync(here('../../packages/world/fixtures/savanna.world.json'), here('public/worlds/savanna.world.json'));
copyFileSync(here('../../packages/world/fixtures/pond-forest.chunk.json'), here('public/worlds/pond-forest.chunk.json'));
copyFileSync(here('../../examples/worlds/lantern-mine.world.json'), here('public/worlds/lantern-mine.world.json'));
copyFileSync(here('../../examples/worlds/sculpture-garden.world.json'), here('public/worlds/sculpture-garden.world.json'));
writeFileSync(here('public/worlds/index.json'), JSON.stringify({
  'suikoi/world:the-pond': 'pond.world.json',
  'suikoi/world:the-pond#forest': 'pond-forest.chunk.json',
  'custard-savanna/world:the-savanna': 'savanna.world.json',
  'continuum-examples/world:lantern-mine': 'lantern-mine.world.json',
  'continuum-examples/world:sculpture-garden': 'sculpture-garden.world.json',
}, null, 2));
// The savanna is written against three r158's classic build (window.THREE); vendored at build time.
copyFileSync(here('../../node_modules/three-r158/build/three.min.js'), here('public/savanna/three.min.js'));
await build({
  entryPoints: { flat: here('src/flat.js'), '3d': here('src/three-view.js'), savanna: here('src/savanna.js'), side: here('src/sidescroll.js'), 'local-relay-worker': here('src/local-relay-worker.js') },
  outdir: here('public/build'),
  bundle: true,
  format: 'esm',
  splitting: true, // the wallet/Sui code loads only when someone publishes
  target: 'es2022',
  minify: true,
  sourcemap: false,
  logLevel: 'warning',
});
console.log('built public/build/{flat,3d,savanna}.js');
