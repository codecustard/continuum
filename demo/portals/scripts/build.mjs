// Bundles both views and copies the pond world record into public/.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
rmSync(here('public/build'), { recursive: true, force: true });
mkdirSync(here('public/worlds'), { recursive: true });
copyFileSync(here('../../packages/world/fixtures/pond.world.json'), here('public/worlds/pond.world.json'));
copyFileSync(here('../../packages/world/fixtures/savanna.world.json'), here('public/worlds/savanna.world.json'));
copyFileSync(here('../../packages/world/fixtures/pond-forest.chunk.json'), here('public/worlds/pond-forest.chunk.json'));
// Every world in examples/worlds/ (and any you drop there to preview) loads as ?world=<game>/world:<id>.
const examples = {};
for (const f of readdirSync(here('../../examples/worlds')).filter((f) => f.endsWith('.world.json'))) {
  const rec = JSON.parse(readFileSync(here(`../../examples/worlds/${f}`), 'utf8'));
  copyFileSync(here(`../../examples/worlds/${f}`), here(`public/worlds/${f}`));
  examples[`${rec.game}/world:${rec.id}`] = f;
}
writeFileSync(here('public/worlds/index.json'), JSON.stringify({
  'suikoi/world:the-pond': 'pond.world.json',
  'suikoi/world:the-pond#forest': 'pond-forest.chunk.json',
  'custard-savanna/world:the-savanna': 'savanna.world.json',
  ...examples,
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
