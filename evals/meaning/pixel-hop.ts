// Pixel Hop's reading of places, before and after it moved to the shared meaning(): setting only (what it
// decided to draw). Before #61 it drew every place outdoors; #61 had its own guess (pixel-hop-61.js); now
// it calls packages/world meaning() through demo/portals/src/backdrop.js.
//   node evals/meaning/pixel-hop.ts
import { readFileSync } from 'node:fs';
import { score } from './check.ts';
import { settingOf } from './pixel-hop-61.js';
import { backdropOf } from '../../demo/portals/src/backdrop.js';

const kit = JSON.parse(readFileSync(new URL('../../conformance/cases/meaning.json', import.meta.url), 'utf8'));
const places = kit.cases.filter((c: any) => typeof c.input.item?.is !== 'string' && 'setting' in c.expect);
const rename: Record<string, string> = { outdoors: 'outdoor', indoors: 'indoor' };
const versions: [string, (item: any, world: any) => string][] = [
  ['before #61 (everything outdoors)', () => 'outdoor'],
  ['#61 (its own guess in the demo)', (item) => rename[settingOf(item)] ?? settingOf(item)],
  ['now (shared meaning())', (item, world) => backdropOf(item, world).meaning.setting],
];
for (const [label, read] of versions) {
  const notes = places.map((c: any) => ({ name: c.name, note: { setting: read(c.input.item, c.input.world) } }));
  const s = score(notes, ['setting'], true);
  const tunnel = s.failed.some((f) => f.name === 'tunnel') ? 'FAIL' : 'pass';
  console.log(`${label}: ${s.fields - s.fieldMisses}/${s.fields} place settings; tunnel ${tunnel}`);
  for (const f of s.failed) console.log(`    ${f.name}: ${f.got} (want ${f.want})`);
}
