import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { expectWorld, checkBuild, layoutWorld, type BuildReport } from '../src/index.ts';

const pond = JSON.parse(readFileSync(new URL('../fixtures/pond.world.json', import.meta.url), 'utf8'));

/** A report from a game that built everything, optionally on the layout's cells shifted by (dx, dy). */
function perfect(cells: boolean, dx = 0, dy = 0): BuildReport {
  const E = expectWorld(pond);
  const L = layoutWorld(pond);
  const local = new Set(E.places.map((p) => p.id));
  return {
    report: 'continuum.build/0',
    places: E.places.map((p) => p.id),
    parts: E.parts.map((e) => {
      const t = L.things.find((t) => t.id === e.id)!;
      return cells ? { id: e.id, place: e.place, cells: t.cells.map((c) => ({ x: c.x + dx, y: c.y + dy })) } : { id: e.id, place: e.place, count: e.count };
    }),
    exits: E.places.flatMap((p) => p.exits.filter((x) => local.has(x.to)).map((x) => [p.id, x.to] as [string, string])),
  };
}

test('expect: pond lists every place, thing (with count) and door', () => {
  const E = expectWorld(pond);
  assert.deepEqual(E.places.map((p) => p.id).sort(), ['dock', 'path', 'pond']);
  assert.equal(E.parts.find((p) => p.id === 'pond-koi')!.count, 5);
  assert.equal(E.parts.find((p) => p.id === 'savanna-gate')!.link, 'custard-savanna/world:the-savanna');
  assert.equal(E.parts.length, 16);
});

test('check: everything built, no cells -> passes, layout not claimed', () => {
  const r = checkBuild(pond, perfect(false));
  assert.ok(r.ok, r.summary);
  assert.equal(r.layout, null);
  assert.match(r.summary, /^21\/21 parts present; layout not claimed$/);
});

test('check: missing part, wrong count, wrong place, missing exit and extras are each caught', () => {
  const rep = perfect(false);
  rep.parts = rep.parts.filter((p) => p.id !== 'dock-bench');
  rep.parts.find((p) => p.id === 'pond-koi')!.count = 2;
  rep.parts.find((p) => p.id === 'path-rock')!.place = 'pond';
  rep.parts.push({ id: 'a-castle' });
  rep.exits = rep.exits!.filter(([a, z]) => !(a === 'pond' || z === 'pond'));
  const r = checkBuild(pond, rep);
  assert.equal(r.ok, false);
  const all = r.meaning.problems.join('\n');
  for (const s of ['dock-bench (seat) missing', 'pond-koi: 2 built, 5 expected', 'path-rock is in pond', 'no way between dock and pond', 'a-castle built but not in the world']) assert.ok(all.includes(s), s);
});

test('check: layout cells at any constant offset match; a moved part is named', () => {
  assert.ok(checkBuild(pond, perfect(true, 100, -40)).ok);
  const rep = perfect(true, 100, -40);
  const w = rep.parts.find((p) => p.id === 'pond-water')!;
  w.cells = [{ x: w.cells![0].x + 7, y: w.cells![0].y }];
  const r = checkBuild(pond, rep);
  assert.equal(r.meaning.ok, true);
  assert.equal(r.layout!.ok, false);
  assert.deepEqual(r.layout!.offset, { x: 100, y: -40 });
  assert.equal(r.layout!.problems.length, 1);
  assert.match(r.layout!.problems[0], /^pond-water: at /);
  assert.match(r.summary, /layout off \(15\/16/);
});
