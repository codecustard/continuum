// continuum.layout/0: one deterministic way to lay a world out on a grid of cells, so a block,
// voxel or tile game can build it and every such game puts things in the same spots.
// Optional: engines may draw a world any way they like (docs/world.md "Facts vs. presentation").
// Spec: docs/layout.md. Integers in, integers out; the only float step is round(at * (side - 1)).

import type { WorldRecord } from './types.ts';
import { nounKind, VOCAB } from './vocab.ts';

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
