// What a game should end up with after loading a world, and a check of what it built (docs/expect.md).
//   node packages/world/bin/expect.ts <world.json>                     # checklist to build against
//   node packages/world/bin/expect.ts <world.json> --json              # the same, as continuum.expect/0
//   node packages/world/bin/expect.ts <world.json> --svg ref.svg       # reference top-down (layout games)
//   node packages/world/bin/expect.ts <world.json> --check build.json  # grade a continuum.build/0 report
import { readFileSync, writeFileSync } from 'node:fs';
import { parseWorld, expectWorld, checkBuild, layoutWorld, type Layout } from '../src/index.ts';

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
if (svg) { writeFileSync(svg, toSvg(layoutWorld(record), record.name)); console.log(`wrote ${svg}`); process.exit(0); }

const E = expectWorld(record);
if (args.includes('--json')) { console.log(JSON.stringify(E, null, 2)); process.exit(0); }
console.log(`${E.world}: ${E.places.length} places, ${E.parts.length} parts\n`);
for (const p of E.places) {
  const ex = p.exits.map((e) => `${e.dir ?? '?'}→${e.to}`).join(', ');
  console.log(`[ ] ${p.id} (${p.name})${ex ? `  exits: ${ex}` : ''}`);
  for (const t of E.parts.filter((t) => t.place === p.id)) console.log(`    [ ] ${t.id}: ${t.is}${t.count > 1 ? ` ×${t.count}` : ''}${t.link ? ` → ${t.link}` : ''}`);
}

function toSvg(L: Layout, title: string): string {
  const S = 10, P = 20, { x: X, y: Y, w: W, h: H } = L.bounds;
  const px = (x: number) => (x - X) * S + P, py = (y: number) => (y - Y) * S + P;
  const C: Record<string, string> = { water: '#5aa6d6', ground: '#a9c98a', path: '#b08a5a', structure: '#8a5a2b', plant: '#3f8a3f', rock: '#888', item: '#5a5', creature: '#f2643a', npc: '#7a3fbf', container: '#a65', seat: '#6b4a2a', light: '#f2b84b', sign: '#c9a46a', door: '#222', marker: '#e33' };
  const o: string[] = [];
  const keys = [...new Set(L.things.map((t) => t.as))];
  const w = Math.max(W * S + 2 * P, 240), per = Math.max(1, Math.floor((w - 2 * P) / 78)), rows = Math.ceil(keys.length / per);
  const h = H * S + 2 * P + rows * 16 + 8;
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="sans-serif">`);
  o.push(`<title>${esc(title)}: continuum.layout/0 reference, north up, 1 square = 1 cell</title><rect width="100%" height="100%" fill="#eef2ea"/><defs>`);
  L.places.forEach((r, i) => o.push(`<clipPath id="c${i}"><rect x="${px(r.x)}" y="${py(r.y)}" width="${r.w * S}" height="${r.h * S}"/></clipPath>`));
  o.push('</defs>');
  for (const p of L.paths) o.push(`<polyline fill="none" stroke="${C.path}" stroke-width="${S}" points="${p.points.map((q) => `${px(q.x) + S / 2},${py(q.y) + S / 2}`).join(' ')}"/>`);
  L.places.forEach((r, i) => {
    o.push(`<rect x="${px(r.x)}" y="${py(r.y)}" width="${r.w * S}" height="${r.h * S}" fill="#d3e6bd" stroke="#6b8a5a" stroke-width="2"/>`);
    for (const t of L.things.filter((t) => t.place === r.place && t.radius)) {
      const c = t.cells[0];
      o.push(`<circle clip-path="url(#c${i})" cx="${px(c.x) + S / 2}" cy="${py(c.y) + S / 2}" r="${(t.radius! + 0.5) * S}" fill="${C[t.as]}"><title>${esc(t.id)}</title></circle>`);
    }
  });
  for (const t of L.things) if (!t.radius) for (const c of t.cells) o.push(`<rect x="${px(c.x)}" y="${py(c.y)}" width="${S}" height="${S}" fill="${C[t.as] ?? C.marker}"><title>${esc(t.id)} (${t.as})</title></rect>`);
  for (const r of L.places) o.push(`<text x="${px(r.x) + 4}" y="${py(r.y) + 14}" font-size="12" font-weight="bold" fill="#24402f">${esc(r.place)}</text>`);
  keys.forEach((k, i) => { const x = P + (i % per) * 78, y = H * S + 2 * P + Math.floor(i / per) * 16; o.push(`<rect x="${x}" y="${y}" width="10" height="10" fill="${C[k] ?? C.marker}"/><text x="${x + 14}" y="${y + 9}" font-size="10" fill="#24402f">${k}</text>`); });
  o.push('</svg>');
  return o.join('\n');
}
function esc(s: string) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!); }
