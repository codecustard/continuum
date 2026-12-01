// Builds the demo and copies it to site/portals/ for GitHub Pages (static: the in-browser relay
// links tabs on one device; no server). Run from the repo root: npm run site -w demo/portals
import { execFileSync } from 'node:child_process';
import { cpSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
execFileSync('node', [here('scripts/build.mjs')], { stdio: 'inherit' });
const out = here('../../site/portals');
rmSync(out, { recursive: true, force: true });
cpSync(here('public'), out, { recursive: true });
for (const f of ['index.html', 'dev.html', 'trio.html', 'flat.html', 'side.html', '3d.html', 'savanna/index.html']) {
  const p = `${out}/${f}`;
  writeFileSync(p, readFileSync(p, 'utf8').replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="continuum-static" content="1">'));
}
console.log('copied to site/portals/');
