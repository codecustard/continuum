// Each demo place gets the backdrop its own words describe (setting.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { settingOf, detailsOf, nightOf } from '../src/setting.js';

// the demo's worlds come from these sources (scripts/build.mjs copies them)
const SRC = { 'pond.world.json': '../../../packages/world/fixtures/', 'savanna.world.json': '../../../packages/world/fixtures/' };
const world = (f) => JSON.parse(readFileSync(new URL(`${SRC[f] ?? '../../../examples/worlds/'}${f}`, import.meta.url), 'utf8'));
const places = (f) => Object.fromEntries(world(f).body.places.map((p) => [p.id, settingOf(p)]));

test('the Lantern Mine: entrance outside, tunnel, shaft and cave underground', () => {
  assert.deepEqual(places('lantern-mine.world.json'), { entrance: 'outdoors', tunnel: 'underground', shaft: 'underground', 'glitter-cave': 'underground' });
  const tunnel = world('lantern-mine.world.json').body.places.find((p) => p.id === 'tunnel');
  assert.deepEqual(detailsOf(tunnel), { rails: true, lanterns: true, crystals: false, water: false });
});

test('the haunted lighthouse: rooms indoors, cellar and sea cave underground', () => {
  assert.deepEqual(places('haunted-lighthouse.world.json'), { 'keepers-rooms': 'indoors', cellar: 'underground', 'spiral-stair': 'indoors', 'lamp-room': 'indoors', 'sea-cave': 'underground' });
});

test('the pond, the savanna, the night market and the garden are outdoors; the market at night', () => {
  for (const f of ['pond.world.json', 'savanna.world.json', 'night-market.world.json', 'sculpture-garden.world.json']) {
    for (const [id, s] of Object.entries(places(f))) assert.equal(s, 'outdoors', `${f} ${id}`);
  }
  const market = world('night-market.world.json');
  assert.ok(market.body.places.every((p) => nightOf(p, market)));
  const pond = world('pond.world.json');
  assert.ok(pond.body.places.every((p) => !nightOf(p, pond)));
});

test("a place's own like (draft 0012) wins over its words; unknown likes are ignored", () => {
  assert.equal(settingOf({ name: 'The tunnel', description: 'A tunnel.', like: 'field' }), 'outdoors');
  assert.equal(settingOf({ name: 'Meadow', description: 'Grass.', like: 'cave' }), 'underground');
  assert.equal(settingOf({ name: 'The tunnel', description: 'A tunnel.', like: 'spaceship' }), 'underground');
  assert.equal(settingOf({}), 'outdoors');
});
