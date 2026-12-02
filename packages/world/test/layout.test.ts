import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { layoutWorld } from '../src/index.ts';

const pond = JSON.parse(readFileSync(new URL('../fixtures/pond.world.json', import.meta.url), 'utf8'));

test('layout: pond reads as a pond with a dock south of it', () => {
  const L = layoutWorld(pond);
  const sq = Object.fromEntries(L.places.map((r) => [r.place, r]));
  assert.ok(sq.pond.y + sq.pond.h <= sq.dock.y, 'pond is north of the dock');
  assert.ok(sq.path.y >= sq.dock.y + sq.dock.h, 'path is south of the dock');
  const water = L.things.find((t) => t.id === 'pond-water')!;
  assert.equal(water.as, 'water');
  assert.ok(water.radius! >= 5);
  const koi = L.things.find((t) => t.id === 'pond-koi')!;
  assert.equal(koi.as, 'creature');
  assert.equal(koi.cells.length, 5);
  for (const t of L.things) for (const c of t.cells) {
    const r = sq[t.place];
    assert.ok(c.x >= r.x && c.x < r.x + r.w && c.y >= r.y && c.y < r.y + r.h, `${t.id} inside ${t.place}`);
  }
  assert.equal(L.paths.length, 2);
});

test('layout: no two places overlap; deterministic', () => {
  for (const f of ['../fixtures/pond.world.json', '../fixtures/savanna.world.json', '../../../examples/worlds/lantern-mine.world.json']) {
    const w = JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
    const L = layoutWorld(w);
    for (const a of L.places) for (const b of L.places) if (a !== b)
      assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.place}/${b.place} in ${f}`);
    assert.deepEqual(layoutWorld(w), L);
  }
});
