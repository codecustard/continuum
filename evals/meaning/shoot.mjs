// Layer 2 (by hand): screenshot every demo place in Pixel Hop's side, top-down and 3D views.
//   (cd demo/portals && npm run build && cd public && python3 -m http.server 8833) &
//   node evals/meaning/shoot.mjs [side,flat,3d]    # needs playwright; writes /tmp/mz/shots, then python3 evals/meaning/sheet.py
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = new URL('../../demo/portals/public/worlds/', import.meta.url).pathname;
process.chdir('/tmp'); mkdirSync('/tmp/mz/shots', { recursive: true }); process.chdir('/tmp/mz');
const worlds = { 'lantern-mine': 'continuum-examples/world:lantern-mine', 'haunted-lighthouse': null, 'pond': 'suikoi/world:the-pond', 'night-market': null, 'savanna': null, 'sculpture-garden': null };
const idx = JSON.parse(readFileSync(ROOT + 'index.json'));
const views = (process.argv[2] ?? 'side,flat,3d').split(',');
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const out = [];
for (const [file, ref0] of Object.entries(worlds)) {
  const rec = JSON.parse(readFileSync(ROOT + file + '.world.json'));
  const ref = ref0 ?? `${rec.game}/world:${rec.id}`;
  const W = rec.body; const byId = Object.fromEntries(W.places.map((p) => [p.id, p]));
  // shortest paths from start
  const prev = { [W.start]: null }; const q = [W.start];
  while (q.length) { const c = q.shift(); for (const e of byId[c].exits ?? []) if (byId[e.to] && !(e.to in prev)) { prev[e.to] = c; q.push(e.to); } }
  let places = W.places.map((p) => p.id).filter((id) => id in prev);
  if (file === 'night-market') places = places.filter((id) => ['gate', 'grill-alley', 'drinks-corner', 'seafood-pier'].includes(id) || places.indexOf(id) < 1);
  for (const view of views) for (const id of places) {
    const path = []; for (let c = id; c !== W.start; c = prev[c]) path.unshift(c);
    const p = await b.newPage({ viewport: { width: 1100, height: 700 } });
    const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
    await p.goto(`http://127.0.0.1:8833/${view}.html?world=${encodeURIComponent(ref)}&handle=Judge`);
    await p.waitForTimeout(2500);
    for (const step of path) { await p.getByRole('button', { name: byId[step].name }).first().click({ timeout: 4000 }).catch((e) => errs.push('nav ' + step)); await p.waitForTimeout(1800); }
    const name = `${file}--${id}--${view}`;
    await p.locator('canvas').first().screenshot({ path: `shots/${name}.png` }).catch((e) => errs.push('shot ' + e));
    out.push({ name, world: file, place: id, view, errs });
    console.log(name, errs.join(' | '));
    await p.close();
  }
}
writeFileSync('shots/index.json', JSON.stringify(out, null, 1));
await b.close();
