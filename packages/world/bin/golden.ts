// Regenerates test/golden/pond-catch.json. Only run this when the roll spec changes on purpose:
// the golden file is what other engines (C#, GDScript, Rust) check themselves against.
import { readFileSync, writeFileSync } from 'node:fs';
import { roll, describeOutcome, type WorldRecord } from '../src/index.ts';

const pond = JSON.parse(readFileSync(new URL('../fixtures/pond.world.json', import.meta.url), 'utf8')) as WorldRecord;
const seeds = [...Array.from({ length: 40 }, (_, i) => `seed-${i}`), 'p-1a2b3c4d5e6f:1', 'p-1a2b3c4d5e6f:2', 'p-1a2b3c4d5e6f:3', '', 'koi 🐟', 'ñandú', '0', 'x'.repeat(200)];
const cases = seeds.map((seed) => {
  const o = roll(pond, 'pond-catch', seed);
  return { seed, entry: o.entry, size: o.size?.value ?? null, variant: o.variant ?? null, says: describeOutcome(o) };
});
const out = { world: 'suikoi/world:the-pond', table: 'pond-catch', roll: 'continuum.roll/0', note: 'Golden outcomes. Any engine implementing continuum.roll/0 must reproduce these exactly.', cases };
writeFileSync(new URL('../test/golden/pond-catch.json', import.meta.url), JSON.stringify(out, null, 2) + '\n');
console.log(`wrote ${cases.length} cases`);
