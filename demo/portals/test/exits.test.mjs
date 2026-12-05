import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PortalSession } from '../src/session.js';

const market = JSON.parse(readFileSync(new URL('../../../examples/worlds/night-market.world.json', import.meta.url), 'utf8'));
const session = () => new PortalSession({ world: market, engine: 'test', handle: 'tester', WebSocket: class { send() {} close() {} } });

test('an in/out exit is a doorway you can walk onto, not an edge', async () => {
  const s = session();
  s.place = 'square';
  const lane = s.currentPlace.exits.find((e) => e.dir === 'in');
  const spot = s.exitSpot(lane);
  assert.ok(spot.x > 0.06 && spot.x < 0.94 && spot.y > 0.06 && spot.y < 0.94, 'inside the place');
  assert.equal(s.exitAt(spot), lane);
  assert.equal(s.exitAt({ x: 0.5, y: 0.5 }), null);
  // compass exits still sit on their edge
  assert.equal(s.exitAt({ x: 0.5, y: 0.99 })?.to, 'gate');
});

test('going through a doorway and back lands next to it, not on it', async () => {
  const s = session();
  s.place = 'square';
  await s.go(s.currentPlace.exits.find((e) => e.dir === 'in'));
  assert.equal(s.place, 'sweet-lane');
  const out = s.currentPlace.exits[0];
  assert.equal(s.exitAt(), null, 'not standing on the way back');
  await s.go(out);
  assert.equal(s.place, 'square');
  assert.equal(s.exitAt(), null, 'not bounced straight back in');
  assert.ok(Math.abs(s.at.x - s.exitSpot(s.currentPlace.exits.find((e) => e.dir === 'in')).x) < 0.01, 'beside the doorway');
});
