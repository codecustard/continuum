// continuum.layout/0: one deterministic way to lay a world out on a grid of cells, so a block,
// voxel or tile game can build it and every such game puts things in the same spots.
// Optional: engines may draw a world any way they like (docs/world.md "Facts vs. presentation").
// Spec: docs/layout.md. Integers in, integers out; the only float step is round(at * (side - 1)).

import type { WorldRecord } from './types.ts';
import { nounKind, VOCAB } from './vocab.ts';
import { meaning } from './meaning.ts';

export const LAYOUT = {
  /** Footprint (cells, square) per place size. */
  size: { small: 12, medium: 20, large: 32 } as Record<string, number>,
  /** Empty cells between neighbouring places (paths run through it). */
  gap: 6,
  /** Exit dir -> step on the grid (x right, y down, seen from above). */
  dir: { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0], up: [0, -1], down: [0, 1], in: [1, 0], out: [-1, 0] } as Record<string, [number, number]>,
  /** Nouns drawn as an area (a disc of cells) rather than one object. */
  area: ['water', 'ground'],
  maxTries: 64,
};

export type Rect = { place: string; x: number; y: number; w: number; h: number };
export type Cell = { x: number; y: number };
export type Placed = {
  place: string;
  /** thing or door id */
  id: string;
  kind: 'thing' | 'door';
  /** What to build: a core noun ("water", "seat"…), "door", or "marker" for anything the vocabulary can't name. */
  as: string;
  is?: string;
  cells: Cell[];
  /** Area nouns only: fill a disc of this radius (cells) around cells[0]. */
  radius?: number;
};
export type Path = { from: string; to: string; points: Cell[] };
export type Layout = { layout: 'continuum.layout/0'; places: Rect[]; paths: Path[]; things: Placed[]; bounds: { x: number; y: number; w: number; h: number } };

const coreNoun = (n: unknown) => typeof n === 'string' && nounKind(n) === 'core';
const overlaps = (a: Rect, b: Rect, gap: number) =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
const center = (r: Rect): Cell => ({ x: r.x + Math.floor(r.w / 2), y: r.y + Math.floor(r.h / 2) });
/** at (0..1) -> cell inside a rect; round half up. */
const at = (r: Rect, a: { x: number; y: number }): Cell => ({
  x: r.x + Math.floor(Math.min(1, Math.max(0, a.x)) * (r.w - 1) + 0.5),
  y: r.y + Math.floor(Math.min(1, Math.max(0, a.y)) * (r.h - 1) + 0.5),
});

export function layoutWorld(record: WorldRecord): Layout {
  const b = record.body;
  const places = b.places;
  const byId = new Map(places.map((p) => [p.id, p]));
  const side = (id: string) => LAYOUT.size[byId.get(id)!.size] ?? LAYOUT.size.medium;
  const rects = new Map<string, Rect>();
  const order: string[] = [];
  const free = (r: Rect) => [...rects.values()].every((o) => !overlaps(r, o, LAYOUT.gap));

  // 1. Breadth-first from start, along exits in the order they're written.
  const start = byId.has(b.start) ? b.start : places[0].id;
  rects.set(start, { place: start, x: 0, y: 0, w: side(start), h: side(start) });
  order.push(start);
  const edges: [string, string][] = [];
  for (let i = 0; i < order.length; i++) {
    const from = rects.get(order[i])!;
    for (const ex of byId.get(order[i])!.exits ?? []) {
      if (!byId.has(ex.to)) continue; // chunk places and links are laid out elsewhere
      edges.push([order[i], ex.to]);
      if (rects.has(ex.to)) continue;
      const [dx, dy] = LAYOUT.dir[ex.dir ?? ''] ?? LAYOUT.dir.e;
      const s = side(ex.to);
      const c = center(from);
      let r: Rect = {
        place: ex.to,
        x: dx > 0 ? from.x + from.w + LAYOUT.gap : dx < 0 ? from.x - LAYOUT.gap - s : c.x - Math.floor(s / 2),
        y: dy > 0 ? from.y + from.h + LAYOUT.gap : dy < 0 ? from.y - LAYOUT.gap - s : c.y - Math.floor(s / 2),
        w: s,
        h: s,
      };
      for (let t = 0; t < LAYOUT.maxTries && !free(r); t++) r = { ...r, x: r.x + dx * (s + LAYOUT.gap), y: r.y + dy * (s + LAYOUT.gap) };
      rects.set(ex.to, r);
      order.push(ex.to);
    }
  }
  // 2. Places no exit reaches: a row below everything, in the order they're written.
  const unplaced = places.filter((p) => !rects.has(p.id));
  if (unplaced.length) {
    let x = Math.min(...[...rects.values()].map((r) => r.x));
    const y = Math.max(...[...rects.values()].map((r) => r.y + r.h)) + LAYOUT.gap;
    for (const p of unplaced) {
      const s = side(p.id);
      rects.set(p.id, { place: p.id, x, y, w: s, h: s });
      order.push(p.id);
      x += s + LAYOUT.gap;
    }
  }

  // 3. Paths: one per pair of places joined by an exit, center to center, horizontal leg first.
  const seen = new Set<string>();
  const paths: Path[] = [];
  for (const [a, z] of edges) {
    const k = a < z ? `${a}\u0000${z}` : `${z}\u0000${a}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const p = center(rects.get(a)!), q = center(rects.get(z)!);
    paths.push({ from: a, to: z, points: p.x === q.x || p.y === q.y ? [p, q] : [p, { x: q.x, y: p.y }, q] });
  }

  // 4. Things and doors.
  const things: Placed[] = [];
  for (const p of places) {
    const r = rects.get(p.id)!;
    let loose = 0;
    for (const t of p.things ?? []) {
      const as = coreNoun(t.is) ? t.is : coreNoun(t.like) ? t.like! : 'marker';
      const base = t.at ? at(r, t.at) : { x: r.x + 2 + ((loose * 3) % (r.w - 4)), y: r.y + 2 + Math.floor((loose * 3) / (r.w - 4)) * 3 };
      if (!t.at) loose++;
      const n = Math.max(1, Math.min(t.count ?? 1, 64));
      const cells: Cell[] = [];
      for (let i = 0; i < n; i++) {
        cells.push({ x: Math.min(r.x + r.w - 1, base.x + 2 * (i % 4)), y: Math.min(r.y + r.h - 1, base.y + 2 * Math.floor(i / 4)) });
      }
      const out: Placed = { place: p.id, id: t.id, kind: 'thing', as, is: t.is, cells };
      if (LAYOUT.area.includes(as)) out.radius = Math.floor(Math.min(r.w, r.h) / 3);
      things.push(out);
    }
  }
  for (const d of b.doors ?? []) {
    const r = rects.get(d.place);
    if (!r) continue;
    things.push({ place: d.place, id: d.id, kind: 'door', as: 'door', cells: [d.at ? at(r, d.at) : center(r)] });
  }

  const all = [...rects.values()];
  const minX = Math.min(...all.map((r) => r.x)), minY = Math.min(...all.map((r) => r.y));
  const maxX = Math.max(...all.map((r) => r.x + r.w)), maxY = Math.max(...all.map((r) => r.y + r.h));
  return {
    layout: 'continuum.layout/0',
    places: order.map((id) => rects.get(id)!),
    paths,
    things,
    bounds: { x: minX, y: minY, w: maxX - minX, h: maxY - minY },
  };
}

/** Core nouns a block game should have a block or prop for (VOCAB order), plus "door" and "marker". */
export const LAYOUT_AS = [...(VOCAB.nouns as string[]), "door", "marker"];

/** A top-down SVG of a layout (expect.ts --svg, the hub and the record page draw worlds with it).
 *  Given the world record too, each thing is a small labelled shape for its family (from meaning(): its core noun
 *  and usual size), so a frog the vocabulary can't name still shows as "Frogs", a small animal, never a bare dot. */
export function layoutSvg(L: Layout, title: string, world?: WorldRecord): string {
  const named = !!world;
  const S = named ? 14 : 10, P = 20, { x: X, y: Y, w: W, h: H } = L.bounds;
  const px = (x: number) => (x - X) * S + P, py = (y: number) => (y - Y) * S + P;
  const C: Record<string, string> = { water: '#5aa6d6', ground: '#a9c98a', path: '#b08a5a', structure: '#8a5a2b', plant: '#3f8a3f', rock: '#888', item: '#5a5', creature: '#f2643a', npc: '#7a3fbf', container: '#a65', seat: '#6b4a2a', light: '#f2b84b', sign: '#c9a46a', door: '#222', marker: '#e33' };
  const info = new Map<string, { name: string; count: number; size: number }>();
  const placeName = new Map<string, string>();
  if (world) for (const p of world.body?.places ?? []) {
    placeName.set(p.id, typeof p.name === 'string' && p.name ? p.name : p.id);
    for (const t of p.things ?? []) {
      const m = meaning(t);
      const size = ({ tiny: 0.6, small: 0.8, medium: 1, large: 1.3, huge: 1.6 } as Record<string, number>)[m.size_class ?? ''] ?? 1;
      info.set(`${p.id}\u0000${t.id}`, { name: typeof t.name === 'string' && t.name ? t.name : t.id, count: Math.max(1, Math.min(t.count ?? 1, 64)), size });
    }
  }
  const o: string[] = [];
  const keys = [...new Set(L.things.map((t) => t.as))];
  const LW = named ? 96 : 78;
  const w = Math.max(W * S + 2 * P, 240), per = Math.max(1, Math.floor((w - 2 * P) / LW)), rows = Math.ceil(keys.length / per);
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
  const labels: string[] = [];
  for (const t of L.things) {
    if (t.radius) continue;
    const it = info.get(`${t.place}\u0000${t.id}`);
    if (!named || !it) { for (const c of t.cells) o.push(`<rect x="${px(c.x)}" y="${py(c.y)}" width="${S}" height="${S}" fill="${C[t.as] ?? C.marker}"><title>${esc(t.id)} (${t.as})</title></rect>`); continue; }
    const r = S * 0.7 * it.size * (t.cells.length > 1 ? 0.85 : 1);
    for (const c of t.cells) o.push(glyph(t.as, px(c.x) + S / 2, py(c.y) + S / 2, r, C[t.as] ?? C.marker, `${it.name} (${FAMILY[t.as] ?? 'something'})`));
    const c0 = t.cells[0];
    const text = clip(it.name, 22) + (it.count > 1 ? ` \u00d7${it.count}` : '');
    labels.push(`<text x="${px(c0.x) + S / 2}" y="${py(c0.y) + S / 2 + r + 10}" font-size="10" font-weight="600" text-anchor="middle" fill="#24402f" stroke="#fff" stroke-width="3" stroke-linejoin="round" paint-order="stroke">${esc(text)}</text>`);
  }
  o.push(...labels);
  for (const r of L.places) o.push(`<text x="${px(r.x) + 4}" y="${py(r.y) + 14}" font-size="12" font-weight="bold" fill="#24402f"${named ? ' stroke="#d3e6bd" stroke-width="3" paint-order="stroke"' : ''}>${esc(named ? clip(placeName.get(r.place) ?? r.place, 28) : r.place)}</text>`);
  keys.forEach((k, i) => { const x = P + (i % per) * LW, y = H * S + 2 * P + Math.floor(i / per) * 16; o.push(`<rect x="${x}" y="${y}" width="10" height="10" fill="${C[k] ?? C.marker}"/><text x="${x + 14}" y="${y + 9}" font-size="10" fill="#24402f">${named ? FAMILY[k] ?? k : k}</text>`); });
  o.push('</svg>');
  return o.join('\n');
}

/** Plain words for each shape family (legend and hover text of the labelled drawing). */
const FAMILY: Record<string, string> = { water: 'water', ground: 'ground', path: 'path', structure: 'building', plant: 'plant', rock: 'rock', item: 'item', creature: 'animal', npc: 'character', container: 'storage', seat: 'seat', light: 'light', sign: 'sign', door: 'door', marker: 'other' };
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '\u2026' : s);
/** A small generic shape for a family, centred on (x, y), about r across from the centre. */
function glyph(as: string, x: number, y: number, r: number, fill: string, hover: string): string {
  const f = (n: number) => Math.round(n * 10) / 10;
  const k = '#24402f', sw = 'stroke-width="1"';
  const body = ((): string => {
    switch (as) {
      case 'creature': return `<ellipse cx="${f(x - r * 0.15)}" cy="${f(y + r * 0.1)}" rx="${f(r * 0.85)}" ry="${f(r * 0.55)}" fill="${fill}" stroke="${k}" ${sw}/><circle cx="${f(x + r * 0.65)}" cy="${f(y - r * 0.3)}" r="${f(r * 0.4)}" fill="${fill}" stroke="${k}" ${sw}/><circle cx="${f(x + r * 0.75)}" cy="${f(y - r * 0.38)}" r="${f(r * 0.1)}" fill="${k}"/>`;
      case 'npc': return `<path d="M${f(x - r * 0.7)} ${f(y + r)} Q${f(x)} ${f(y - r * 0.2)} ${f(x + r * 0.7)} ${f(y + r)} Z" fill="${fill}" stroke="${k}" ${sw}/><circle cx="${f(x)}" cy="${f(y - r * 0.4)}" r="${f(r * 0.45)}" fill="${fill}" stroke="${k}" ${sw}/>`;
      case 'plant': return `<rect x="${f(x - r * 0.12)}" y="${f(y)}" width="${f(r * 0.24)}" height="${f(r)}" fill="#6b4a2a"/><circle cx="${f(x)}" cy="${f(y - r * 0.2)}" r="${f(r * 0.75)}" fill="${fill}" stroke="${k}" ${sw}/>`;
      case 'light': return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${fill}" opacity=".35"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 0.5)}" fill="${fill}" stroke="${k}" ${sw}/>`;
      case 'seat': return `<rect x="${f(x - r * 0.8)}" y="${f(y - r * 0.7)}" width="${f(r * 1.6)}" height="${f(r * 0.45)}" rx="${f(r * 0.15)}" fill="${fill}" stroke="${k}" ${sw}/><rect x="${f(x - r * 0.8)}" y="${f(y - r * 0.15)}" width="${f(r * 1.6)}" height="${f(r * 0.6)}" rx="${f(r * 0.15)}" fill="${fill}" stroke="${k}" ${sw}/>`;
      case 'container': return `<rect x="${f(x - r * 0.75)}" y="${f(y - r * 0.45)}" width="${f(r * 1.5)}" height="${f(r * 1.1)}" fill="${fill}" stroke="${k}" ${sw}/><rect x="${f(x - r * 0.85)}" y="${f(y - r * 0.75)}" width="${f(r * 1.7)}" height="${f(r * 0.35)}" fill="${fill}" stroke="${k}" ${sw}/>`;
      case 'structure': return `<path d="M${f(x - r)} ${f(y - r * 0.1)} L${f(x)} ${f(y - r)} L${f(x + r)} ${f(y - r * 0.1)} Z" fill="${fill}" stroke="${k}" ${sw}/><rect x="${f(x - r * 0.75)}" y="${f(y - r * 0.1)}" width="${f(r * 1.5)}" height="${f(r * 1.05)}" fill="${fill}" stroke="${k}" ${sw}/>`;
      case 'sign': return `<rect x="${f(x - r * 0.1)}" y="${f(y)}" width="${f(r * 0.2)}" height="${f(r)}" fill="#6b4a2a"/><rect x="${f(x - r * 0.8)}" y="${f(y - r * 0.7)}" width="${f(r * 1.6)}" height="${f(r * 0.9)}" fill="${fill}" stroke="${k}" ${sw}/>`;
      case 'rock': return `<path d="M${f(x - r)} ${f(y + r * 0.6)} L${f(x - r * 0.6)} ${f(y - r * 0.3)} L${f(x + r * 0.1)} ${f(y - r * 0.7)} L${f(x + r)} ${f(y - r * 0.1)} L${f(x + r * 0.9)} ${f(y + r * 0.6)} Z" fill="${fill}" stroke="${k}" ${sw}/>`;
      case 'path': return `<rect x="${f(x - r * 0.9)}" y="${f(y - r * 0.35)}" width="${f(r * 1.8)}" height="${f(r * 0.7)}" fill="${fill}" stroke="${k}" ${sw}/>`;
      case 'door': return `<rect x="${f(x - r * 0.5)}" y="${f(y - r * 0.8)}" width="${f(r)}" height="${f(r * 1.6)}" rx="${f(r * 0.2)}" fill="${fill}"/>`;
      case 'item': return `<rect x="${f(x - r * 0.55)}" y="${f(y - r * 0.55)}" width="${f(r * 1.1)}" height="${f(r * 1.1)}" rx="${f(r * 0.25)}" fill="${fill}" stroke="${k}" ${sw}/>`;
      default: return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 0.7)}" fill="#fff" stroke="${fill}" stroke-width="1.5" stroke-dasharray="2 2"/>`;
    }
  })();
  return `<g>${body}<title>${esc(hover)}</title></g>`;
}
function esc(s: string) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!); }
