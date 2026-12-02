// Lay a world out on a grid (continuum.layout/0) and print it, to compare with what your game built.
//   node packages/world/bin/layout.ts <world.json>          # ASCII map
//   node packages/world/bin/layout.ts <world.json> --json   # the layout itself
import { readFileSync } from 'node:fs';
import { parseWorld, layoutWorld } from '../src/index.ts';

const [file, flag] = process.argv.slice(2);
if (!file) { console.error('usage: layout.ts <world.json> [--json]'); process.exit(2); }
const { record, errors } = parseWorld(readFileSync(file, 'utf8'));
if (!record) { console.error(errors.map((e) => `${e.path}: ${e.message}`).join('\n')); process.exit(1); }
const L = layoutWorld(record);
if (flag === '--json') { console.log(JSON.stringify(L, null, 2)); process.exit(0); }

const CH: Record<string, string> = { water: '~', ground: ',', path: '=', structure: '#', plant: '*', rock: 'o', item: 'i', creature: 'c', npc: '@', container: 'b', seat: 'h', light: '!', sign: '?', door: 'D', marker: 'x' };
const { x: X, y: Y, w: W, h: H } = L.bounds;
const g = Array.from({ length: H }, () => Array(W).fill(' '));
const put = (x: number, y: number, c: string) => { if (y - Y >= 0 && y - Y < H && x - X >= 0 && x - X < W) g[y - Y][x - X] = c; };
for (const p of L.paths) for (let i = 1; i < p.points.length; i++) {
  const a = p.points[i - 1], b = p.points[i];
  for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x++) for (let y = Math.min(a.y, b.y); y <= Math.max(a.y, b.y); y++) put(x, y, ':');
}
for (const r of L.places) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) put(x, y, y === r.y || y === r.y + r.h - 1 || x === r.x || x === r.x + r.w - 1 ? '.' : ' ');
for (const t of L.things) if (t.radius) { const c = t.cells[0]; for (let y = -t.radius; y <= t.radius; y++) for (let x = -t.radius; x <= t.radius; x++) if (x * x + y * y <= t.radius * t.radius) put(c.x + x, c.y + y, CH[t.as]); }
for (const t of L.things) if (!t.radius) for (const c of t.cells) put(c.x, c.y, CH[t.as] ?? 'x');
for (const r of L.places) [...r.place.slice(0, r.w - 2)].forEach((ch, i) => put(r.x + 1 + i, r.y, ch));
console.log(g.map((row) => row.join('').trimEnd()).join('\n'));
console.log('\n~ water  , ground  = path  # structure  * plant  o rock  i item  c creature  @ npc  b container  h seat  ! light  ? sign  D door  x marker  : path between places');
