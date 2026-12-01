import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const [pkg, worldFile, goldenFile] = process.argv.slice(2);
const { checkTakeout } = await import(join(pkg, 'src/index.ts'));
const world = JSON.parse(readFileSync(worldFile, 'utf8'));
const golden = JSON.parse(readFileSync(goldenFile, 'utf8'));
let pass = 0, total = 0;
const run = (wf, seed) => { try { return JSON.parse(execFileSync('node', ['takeout.mjs', wf, seed, 'p-agent'], { encoding: 'utf8', timeout: 10000 })); } catch (e) { return { error: e.message }; } };
for (const c of golden.cases.slice(0, 12)) {
  total++;
  const rec = run(worldFile, c.seed);
  if (c.entry === 0) { if (rec === null) pass++; else console.log('expected null for', c.seed); continue; }
  const chk = checkTakeout(rec, world);
  const okFields = rec?.game === 'koi-hut' && rec?.origin?.author === 'p-agent' && rec?.kind === 'takeout';
  if (chk.ok && chk.checked && okFields) pass++; else console.log('bad record for', c.seed, chk.reason, JSON.stringify(rec).slice(0, 200));
}
total++;
const closed = { ...world, body: { ...world.body, takeout: [] } };
writeFileSync('closed.world.json', JSON.stringify(closed));
const seed = golden.cases.find((c) => c.size !== null).seed;
if (run('closed.world.json', seed) === null) pass++; else console.log('took from a world that allows nothing');
console.log(`${pass}/${total}`);
process.exit(pass === total ? 0 : 1);
