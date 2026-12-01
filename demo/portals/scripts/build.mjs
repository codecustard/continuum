// Bundles both views and copies the pond world record into public/.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
mkdirSync(here('public/worlds'), { recursive: true });
copyFileSync(here('../../packages/world/fixtures/pond.world.json'), here('public/worlds/pond.world.json'));
await build({
  entryPoints: { flat: here('src/flat.js'), '3d': here('src/three-view.js') },
  outdir: here('public/build'),
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  sourcemap: false,
  logLevel: 'warning',
});
console.log('built public/build/{flat,3d}.js');
