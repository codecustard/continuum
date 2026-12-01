import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWorld, componentKind, roll, makeTakeout, checkTakeout } from '../src/index.ts';
import { load, clone } from './helpers.ts';

const room = () => load('fixtures/valid/components.world.json');
const crate = (w: any) => w.body.places[0].things.at(-1);

test('shared and namespaced components are valid; unknown namespaced ones are not even warnings', () => {
  const r = validateWorld(room());
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
});

test('component words: shared, a game\'s own, unknown bare, malformed', () => {
  assert.equal(componentKind('size'), 'core');
  assert.equal(componentKind('suikoi/koi'), 'extension');
  assert.equal(componentKind('hp'), 'unknown-core');
  assert.equal(componentKind('Bad Name'), 'malformed');
});

test('a game\'s own component must be namespaced (bare unknown names are errors under vocab/0)', () => {
  const w = room();
  crate(w).components = { hp: { value: 3 } };
  const r = validateWorld(w);
  assert.equal(r.ok, false);
  assert.match(r.errors[0].message, /namespaced/);
});

test('under a newer vocabulary, an unknown bare component is a warning (it may be shared there)', () => {
  const w = room();
  w.body.vocab = 'continuum.vocab/2';
  crate(w).components = { glow: { on: true } };
  const r = validateWorld(w);
  assert.equal(r.ok, true);
  assert.ok(r.warnings.some((x) => x.message.includes('"glow"')));
});

test('component data is plain objects; shared shapes are checked; size is capped', () => {
  for (const bad of [
    { 'eoc/stats': 5 },
    { size: { value: 'big', unit: 'cm' } },
    { owner: {} },
    { 'eoc/blob': { s: 'x'.repeat(5000) } },
  ]) {
    const w = room();
    crate(w).components = bad;
    assert.equal(validateWorld(w).ok, false, JSON.stringify(bad).slice(0, 60));
  }
  const w = room();
  crate(w).components = Object.fromEntries(Array.from({ length: 33 }, (_, i) => [`g/c${i}`, {}]));
  assert.equal(validateWorld(w).ok, false);
});

test('components on table entries are checked too', () => {
  const w = load('fixtures/pond.world.json');
  w.body.tables['pond-catch'].entries[1].thing.components = { pattern: { v: 'kohaku' } };
  assert.equal(validateWorld(w).ok, false);
});

test('a take-out carries the caught thing\'s components, plus the rolled size as the shared size component', () => {
  const w = load('fixtures/pond.world.json');
  const o = roll(w, 'pond-catch', 'seed-1'); // Showa, 22 cm (golden)
  const t = makeTakeout(w, o, { game: 'pixel-hop', author: 'ana', now: new Date('2026-12-01T00:00:00Z') });
  assert.equal(t.body.thing.components?.['suikoi/koi']?.pattern, 'showa');
  assert.deepEqual(t.body.thing.components?.size, { value: 22, unit: 'cm' });
  assert.deepEqual(t.body.size, { value: 22, unit: 'cm' }); // still there for older readers
  assert.equal(checkTakeout(t, w).checked, true);
  const bad = clone(t);
  (bad.body.thing.components as any).hp = { v: 1 };
  assert.equal(checkTakeout(bad, w).ok, false);
});
