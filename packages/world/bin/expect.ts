// What a game should end up with after loading a world, and a check of what it built (docs/expect.md).
//   node packages/world/bin/expect.ts <world.json>                     # checklist to build against
//   node packages/world/bin/expect.ts <world.json> --json              # the same, as continuum.expect/0
//   node packages/world/bin/expect.ts <world.json> --svg ref.svg       # reference top-down (layout games)
//   node packages/world/bin/expect.ts <world.json> --check build.json  # grade a continuum.build/0 report
import { readFileSync, writeFileSync } from 'node:fs';
import { parseWorld, expectWorld, checkBuild, layoutWorld, layoutSvg } from '../src/index.ts';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--svg' && args[args.indexOf(a) - 1] !== '--check');
const opt = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
if (!file) { console.error('usage: expect.ts <world.json> [--json | --svg out.svg | --check build.json]'); process.exit(2); }
const { record, errors } = parseWorld(readFileSync(file, 'utf8'));
if (!record) { console.error(errors.map((e) => `${e.path}: ${e.message}`).join('\n')); process.exit(1); }

const check = opt('--check');
if (check) {
  const r = checkBuild(record, JSON.parse(readFileSync(check, 'utf8')));
  if (args.includes('--json')) console.log(JSON.stringify(r, null, 2));
  else {
    console.log(r.summary);
    for (const p of r.meaning.problems) console.log(`  - ${p}`);
    if (r.layout && r.layout.problems.length) { console.log('  layout:'); for (const p of r.layout.problems) console.log(`  - ${p}`); }
  }
  process.exit(r.ok ? 0 : 1);
}

const svg = opt('--svg');
if (svg) { writeFileSync(svg, layoutSvg(layoutWorld(record), record.name, record)); console.log(`wrote ${svg}`); process.exit(0); }

const E = expectWorld(record);
if (args.includes('--json')) { console.log(JSON.stringify(E, null, 2)); process.exit(0); }
console.log(`${E.world}: ${E.places.length} places, ${E.parts.length} parts\n`);
for (const p of E.places) {
  const ex = p.exits.map((e) => `${e.dir ?? '?'}→${e.to}`).join(', ');
  console.log(`[ ] ${p.id} (${p.name})${ex ? `  exits: ${ex}` : ''}`);
  for (const t of E.parts.filter((t) => t.place === p.id)) console.log(`    [ ] ${t.id}: ${t.is}${t.count > 1 ? ` ×${t.count}` : ''}${t.link ? ` → ${t.link}` : ''}`);
}
