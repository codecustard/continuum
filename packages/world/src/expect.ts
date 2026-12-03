// continuum.expect/0: what a game should end up with after loading a world, and a check of
// what it says it built. Answers "did it import right?" with a pass/fail instead of a feeling.
//   Meaning (every game): every place, every thing (with its count), every door, every exit.
//   Layout (only games that use continuum.layout/0): every thing on the cell the layout gives it,
//   allowing one constant offset (where the game put the world's corner is its own business).
// Spec: docs/expect.md.

import type { WorldRecord } from './types.ts';
import { layoutWorld, type Cell } from './layout.ts';

export type ExpectedPart = { place: string; id: string; kind: 'thing' | 'door'; is: string; count: number; link?: string };
export type Expected = {
  expect: 'continuum.expect/0';
  world: string;
  places: { id: string; name: string; exits: { to: string; dir?: string }[] }[];
  parts: ExpectedPart[];
};

/** What a game reports after building a world. Cells are optional and only checked for layout. */
export type BuildReport = {
  report: 'continuum.build/0';
  /** Place ids the game made a room, area or region for. */
  places: string[];
  /** One entry per thing or door it built. count defaults to the number of cells, else 1. */
  parts: { id: string; place?: string; count?: number; cells?: Cell[] }[];
  /** Exits it connected, as [from, to] place ids. */
  exits?: [string, string][];
};

export type CheckResult = {
  ok: boolean;
  meaning: { ok: boolean; have: number; want: number; problems: string[] };
  /** null when the report has no cells: the game doesn't claim layout. */
  layout: null | { ok: boolean; matched: number; checked: number; offset: Cell; problems: string[] };
  summary: string;
};

const countOf = (n?: number) => Math.max(1, Math.min(n ?? 1, 64));

export function expectWorld(record: WorldRecord): Expected {
  const b = record.body;
  const parts: ExpectedPart[] = [];
  for (const p of b.places) for (const t of p.things ?? []) parts.push({ place: p.id, id: t.id, kind: 'thing', is: t.is, count: countOf(t.count) });
  for (const d of b.doors ?? []) {
    const part: ExpectedPart = { place: d.place, id: d.id, kind: 'door', is: 'door', count: 1 };
    if (d.link) part.link = d.link.world;
    parts.push(part);
  }
  return {
    expect: 'continuum.expect/0',
    world: record.name ?? record.id,
    places: b.places.map((p) => ({ id: p.id, name: p.name, exits: (p.exits ?? []).map((e) => (e.dir ? { to: e.to, dir: e.dir } : { to: e.to })) })),
    parts,
  };
}

export function checkBuild(record: WorldRecord, report: BuildReport): CheckResult {
  const E = expectWorld(record);
  const problems: string[] = [];
  const local = new Set(E.places.map((p) => p.id));
  const built = new Set(report.places ?? []);
  const got = new Map((report.parts ?? []).map((p) => [p.id, p]));
  let have = 0, want = 0;

  for (const p of E.places) { want++; if (built.has(p.id)) have++; else problems.push(`place ${p.id} (${p.name}) missing`); }
  for (const e of E.parts) {
    want++;
    const g = got.get(e.id);
    if (!g) { problems.push(`${e.kind} ${e.id} (${e.is}) missing from ${e.place}`); continue; }
    if (g.place && g.place !== e.place) { problems.push(`${e.id} is in ${g.place}, should be in ${e.place}`); continue; }
    const n = g.count ?? g.cells?.length ?? 1;
    if (n !== e.count) { problems.push(`${e.id}: ${n} built, ${e.count} expected`); continue; }
    have++;
  }
  const joined = new Set((report.exits ?? []).map(([a, z]) => [a, z].sort().join('\u0000')));
  const wantExits = new Set<string>();
  for (const p of E.places) for (const x of p.exits) if (local.has(x.to)) wantExits.add([p.id, x.to].sort().join('\u0000'));
  if (report.exits) for (const k of wantExits) {
    want++;
    if (joined.has(k)) have++; else problems.push(`no way between ${k.split('\u0000').join(' and ')}`);
  }
  for (const g of report.parts ?? []) if (!E.parts.some((e) => e.id === g.id)) problems.push(`${g.id} built but not in the world (extra)`);

  const meaning = { ok: problems.length === 0, have, want, problems };

  // Layout: compare the first cell of every reported part (the center, for water and ground areas)
  // after removing the most common offset.
  let layout: CheckResult['layout'] = null;
  const withCells = (report.parts ?? []).filter((p) => p.cells?.length);
  if (withCells.length) {
    const L = layoutWorld(record);
    const ref = new Map(L.things.map((t) => [t.id, t.cells]));
    const pairs: { id: string; want: Cell[]; got: Cell[] }[] = [];
    for (const g of withCells) { const w = ref.get(g.id); if (w) pairs.push({ id: g.id, want: w, got: g.cells! }); }
    const votes = new Map<string, number>();
    for (const p of pairs) { const k = `${p.got[0].x - p.want[0].x},${p.got[0].y - p.want[0].y}`; votes.set(k, (votes.get(k) ?? 0) + 1); }
    const [best] = [...votes.entries()].sort((a, b) => b[1] - a[1]);
    const [ox, oy] = (best?.[0] ?? '0,0').split(',').map(Number);
    const lp: string[] = [];
    let matched = 0;
    for (const p of pairs) {
      const n = Math.min(p.want.length, p.got.length);
      const off = [];
      for (let i = 0; i < n; i++) if (p.got[i].x - ox !== p.want[i].x || p.got[i].y - oy !== p.want[i].y) off.push(i);
      if (!off.length && p.want.length === p.got.length) { matched++; continue; }
      const i = off[0] ?? n;
      const w = p.want[Math.min(i, p.want.length - 1)], g = p.got[Math.min(i, p.got.length - 1)];
      lp.push(`${p.id}: at (${g.x - ox}, ${g.y - oy}), layout says (${w.x}, ${w.y})${p.want.length !== p.got.length ? `; ${p.got.length} cells, layout has ${p.want.length}` : ''}`);
    }
    for (const t of L.things) if (!withCells.some((g) => g.id === t.id)) lp.push(`${t.id}: no cells reported`);
    layout = { ok: lp.length === 0, matched, checked: L.things.length, offset: { x: ox, y: oy }, problems: lp };
  }

  const ok = meaning.ok && (layout?.ok ?? true);
  const summary = `${have}/${want} parts present${meaning.ok ? '' : ` (${problems.length} problem${problems.length === 1 ? '' : 's'})`}; ` +
    (layout ? (layout.ok ? `layout matches (${layout.matched}/${layout.checked})` : `layout off (${layout.matched}/${layout.checked} on their cells)`) : 'layout not claimed');
  return { ok, meaning, layout, summary };
}
