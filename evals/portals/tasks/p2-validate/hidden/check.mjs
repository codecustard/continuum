import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
const { loadWorld } = await import(join(process.cwd(), 'load.mjs'));
const fx = process.argv[2];
let pass = 0, total = 0;
const expect = (file, ok) => {
  total++;
  let r;
  try { r = loadWorld(readFileSync(file, 'utf8')); } catch (e) { console.log('THREW', file, e.message); return; }
  if (!!r?.ok === ok) pass++; else console.log('WRONG', file, 'expected', ok);
};
expect(join(fx, 'pond.world.json'), true);
for (const f of readdirSync(join(fx, 'valid'))) expect(join(fx, 'valid', f), true);
for (const f of readdirSync(join(fx, 'invalid'))) expect(join(fx, 'invalid', f), false);
total++; try { if (loadWorld('{').ok === false && loadWorld('x'.repeat(600 * 1024)).ok === false) pass++; else console.log('WRONG junk'); } catch { console.log('THREW junk'); }
console.log(`${pass}/${total}`);
process.exit(pass === total ? 0 : 1);
