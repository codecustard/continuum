import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roll, makeTakeout, checkTakeout, makeTranslation } from '../src/index.ts';
import { load, clone } from './helpers.ts';

const pond = load('fixtures/pond.world.json');
const now = new Date('2026-12-01T08:10:00Z');
const catchSeed = load('test/golden/pond-catch.json').cases.find((c: any) => c.size !== null).seed;

test('take-out record credits the world and checks out', () => {
  const o = roll(pond, 'pond-catch', catchSeed);
  const t = makeTakeout(pond, o, { game: 'custard-3d', author: 'p-aaaaaaaaaaaa', now });
  assert.equal(t.origin.parent, 'suikoi/world:the-pond');
  assert.equal(t.body.derive.from, 'suikoi/world:the-pond');
  assert.equal(t.body.derive.via, 'roll');
  const c = checkTakeout(t, pond);
  assert.equal(c.ok, true);
  assert.equal(c.checked, true);
});

test('edited take-out fails the check', () => {
  const o = roll(pond, 'pond-catch', catchSeed);
  const t = clone(makeTakeout(pond, o, { game: 'custard-3d', author: 'p-a', now }));
  t.body.size!.value = 99;
  assert.equal(checkTakeout(t, pond).ok, false);
});

test('without the world, a take-out is a claim, not checked', () => {
  const o = roll(pond, 'pond-catch', catchSeed);
  const c = checkTakeout(makeTakeout(pond, o, { game: 'g', author: 'a', now }), null);
  assert.equal(c.ok, true);
  assert.equal(c.checked, false);
});

test('nothing caught: nothing to take', () => {
  const seed = load('test/golden/pond-catch.json').cases.find((c: any) => c.entry === 0).seed;
  assert.throws(() => makeTakeout(pond, roll(pond, 'pond-catch', seed), { game: 'g', author: 'a' }));
});

test('world without a takeout entry: nothing leaves', () => {
  const w = clone(pond);
  w.body.takeout = [];
  assert.throws(() => makeTakeout(w, roll(w, 'pond-catch', catchSeed), { game: 'g', author: 'a' }));
});

test('translation record credits the world', () => {
  const lantern = pond.body.places[0].things.find((t: any) => t.id === 'dock-lantern');
  const x = makeTranslation(pond, 'dock-lantern', lantern, { piece: 'lamp', scale: 0.5, tint: '#ff9a3c', by: 'rules/0' }, { game: 'custard-3d', author: '0xccgg', now });
  assert.equal(x.kind, 'translation');
  assert.equal(x.body.derive.from, 'suikoi/world:the-pond');
  assert.equal(x.body.derive.thing, 'dock-lantern');
  assert.equal(x.origin.parent, 'suikoi/world:the-pond');
});

test('a take-out crediting the published pond (sui:<ContentRef>) checks when that ref is known', () => {
  const o = roll(pond, 'pond-catch', catchSeed);
  const sui = 'sui:0x3ccabbacb395002f1991d7c1bdd0ec9a1e49a2911da08611b5891a76b483ea80';
  const t = makeTakeout(pond, o, { game: 'portals-2d', author: 'a', now, from: sui });
  assert.equal(t.origin.parent, sui);
  assert.equal(checkTakeout(t, pond).ok, false);
  const c = checkTakeout(t, pond, [sui]);
  assert.equal(c.checked, true);
});
