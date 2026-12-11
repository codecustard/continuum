// Each demo place gets the backdrop its own words describe (meaning() from packages/world, via backdrop.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { backdropOf } from '../src/backdrop.js';

// the demo's worlds come from these sources (scripts/build.mjs copies them)
const SRC = { 'pond.world.json': '../../../packages/world/fixtures/', 'savanna.world.json': '../../../packages/world/fixtures/' };
const world = (f) => JSON.parse(readFileSync(new URL(`${SRC[f] ?? '../../../examples/worlds/'}${f}`, import.meta.url), 'utf8'));
const stages = (f) => { const w = world(f); return Object.fromEntries(w.body.places.map((p) => [p.id, backdropOf(p, w).stage])); };

test('the Lantern Mine: entrance outside, tunnel, shaft and cave underground', () => {
  assert.deepEqual(stages('lantern-mine.world.json'), { entrance: 'outdoors', tunnel: 'underground', shaft: 'underground', 'glitter-cave': 'underground' });
  const w = world('lantern-mine.world.json');
  assert.deepEqual(backdropOf(w.body.places.find((p) => p.id === 'tunnel'), w).details, { rails: true, lanterns: true, crystals: false, water: false });
});

test('the haunted lighthouse: rooms indoors, cellar and sea cave underground', () => {
  assert.deepEqual(stages('haunted-lighthouse.world.json'), { 'keepers-rooms': 'indoors', cellar: 'underground', 'spiral-stair': 'indoors', 'lamp-room': 'indoors', 'sea-cave': 'underground' });
});

test('the pond, the savanna, the night market and the garden are drawn outdoors; the market at night', () => {
  for (const f of ['pond.world.json', 'savanna.world.json', 'night-market.world.json', 'sculpture-garden.world.json']) {
    for (const [id, s] of Object.entries(stages(f))) assert.equal(s, 'outdoors', `${f} ${id}`);
  }
  const market = world('night-market.world.json');
  assert.ok(market.body.places.every((p) => backdropOf(p, market).night));
  const pond = world('pond.world.json');
  assert.ok(pond.body.places.every((p) => !backdropOf(p, pond).night));
});

test("a place's own like (draft 0012) wins; underwater gets the deep backdrop; unknown is drawn outdoors", () => {
  assert.equal(backdropOf({ name: 'The tunnel', description: 'A tunnel.', like: 'field' }).stage, 'outdoors');
  assert.equal(backdropOf({ name: 'Meadow', description: 'Grass.', like: 'cave' }).stage, 'underground');
  assert.equal(backdropOf({ name: 'Reef', like: 'underwater' }).stage, 'underwater');
  assert.equal(backdropOf({}).stage, 'outdoors');
});
