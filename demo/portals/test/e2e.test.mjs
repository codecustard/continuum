// Headless end-to-end: steps 3–7 without a browser.
// A 2D player and a 3D player join the pond through the relay, meet at the dock, fish with the
// same seed and get the same catch, re-check each other's catches, and a kept koi shows up on
// the shelf of the other engine on the same device.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startRelay } from '@continuum/relay';
import { validateWorld, roll, describeOutcome } from '@continuum/world';
import { PortalSession, memoryStorage } from '../src/session.js';

const pond = JSON.parse(readFileSync(new URL('../../../packages/world/fixtures/pond.world.json', import.meta.url), 'utf8'));
const golden = JSON.parse(readFileSync(new URL('../../../packages/world/test/golden/pond-catch.json', import.meta.url), 'utf8'));
let relay, url;
before(async () => { relay = await startRelay({ port: 0, demoRecords: true }); url = `ws://127.0.0.1:${relay.port}`; });
after(() => relay.close());

const until = (s, ev, pred) => new Promise((ok, fail) => {
  const timer = setTimeout(() => fail(new Error(`timeout: ${ev}`)), 2000);
  const off = s.on(ev, (d) => { if (pred(d)) { clearTimeout(timer); off(); ok(d); } });
});

test('the pond is a valid world', () => assert.equal(validateWorld(pond).ok, true));

test('two engines, one pond: meet at the dock, same catch, souvenir crosses over', async () => {
  const device = memoryStorage(); // same device: both engines share local storage
  const flat = new PortalSession({ world: pond, engine: 'portals-2d', handle: 'k-flat', look: { shape: 'custard' }, storage: device });
  const three = new PortalSession({ world: pond, engine: 'portals-3d', handle: 'c-three', look: { shape: 'custard' }, storage: device });
  await flat.connect(url);
  const seen = until(flat, 'players', (ps) => [...ps.values()].some((p) => p.handle === 'c-three' && p.place === 'dock'));
  await three.connect(url);
  await seen;

  // Both start at the dock door; move and see each other's normalized positions.
  assert.equal(flat.place, 'dock');
  assert.equal(three.place, 'dock');
  const sawMove = until(three, 'players', (ps) => [...ps.values()].some((p) => p.handle === 'k-flat' && p.at?.x === 0.4 && p.at?.y === 0.3));
  flat.moveTo({ x: 0.4, y: 0.3 });
  await sawMove;

  // Same seed, same catch, in either engine.
  const c = golden.cases.find((g) => g.size !== null);
  const o2d = await flat.fish(c.seed);
  const o3d = roll(three.world, 'pond-catch', c.seed);
  assert.deepEqual(o2d, o3d);
  assert.equal(describeOutcome(o2d), c.says);

  // The 3D engine receives the 2D catch and re-rolls it: facts agree.
  const acted = await until(three, 'acted', (a) => a.who === 'k-flat');
  assert.equal(acted.checked, true);
  assert.equal(describeOutcome(acted.outcome), c.says);

  // Keep it: take-out record with derive → shows on the 3D engine's shelf (same device).
  const rec = flat.keep(o2d);
  assert.equal(rec.body.derive.from, 'suikoi/world:the-pond');
  const shelf = three.souvenirList();
  assert.equal(shelf.length, 1);
  assert.equal(shelf[0].record.id, rec.id);
  assert.equal(shelf[0].check.checked, true);

  // Walk: dock → pond via the north exit; the other side sees the place change.
  const sawPond = until(three, 'players', (ps) => [...ps.values()].some((p) => p.handle === 'k-flat' && p.place === 'pond'));
  flat.go(pond.body.places[0].exits.find((e) => e.to === 'pond'));
  await sawPond;

  flat.close();
  three.close();
});

test('a forged catch is flagged, not believed', async () => {
  const a = new PortalSession({ world: pond, engine: 'portals-2d', handle: 'honest', storage: memoryStorage() });
  const b = new PortalSession({ world: pond, engine: 'portals-3d', handle: 'liar', storage: memoryStorage() });
  await a.connect(url);
  await b.connect(url);
  const nothingSeed = golden.cases.find((g) => g.entry === 0).seed;
  b.send({ t: 'act', verb: 'fish', target: 'dock-water', seed: nothingSeed, result: { table: 'pond-catch', entry: 4, size: { value: 55, unit: 'cm' } } });
  const acted = await until(a, 'acted', (x) => x.who === 'liar');
  assert.equal(acted.checked, false);
  a.close();
  b.close();
});

test('a take-out from a different engine on another device arrives through the relay and is checked', async () => {
  const a = new PortalSession({ world: pond, engine: 'portals-2d', handle: 'same-person', storage: memoryStorage() });
  const b = new PortalSession({ world: pond, engine: 'portals-3d', handle: 'same-person', storage: memoryStorage() });
  await a.connect(url);
  await b.connect(url);
  const seed = golden.cases.find((g) => g.size !== null).seed;
  const got = until(b, 'souvenirs', (l) => l.length > 0);
  a.keep(await a.fish(seed));
  const list = await got;
  assert.equal(list[0].check.checked, true);
  a.close();
  b.close();
});

test("offline still works: fishing and keeping need no relay", async () => {
  const s = new PortalSession({ world: pond, engine: 'portals-2d', handle: 'solo', storage: memoryStorage(), WebSocket: null });
  const seed = golden.cases.find((g) => g.size !== null).seed;
  const o = await s.fish(seed);
  assert.equal(s.keep(o).origin.parent, 'suikoi/world:the-pond');
});

test('fair fishing: the relay picks and signs the seed; the take-out carries the witness', async () => {
  const { verifyTakeoutWitness } = await import('@continuum/world');
  const a = new PortalSession({ world: pond, engine: 'portals-2d', handle: 'fair-a', storage: memoryStorage() });
  const b = new PortalSession({ world: pond, engine: 'custard-savanna', handle: 'fair-b', storage: memoryStorage() });
  await a.connect(url);
  await b.connect(url);
  const seen = until(b, 'acted', (x) => x.who === 'fair-a' && x.seedBy === 'relay');
  // Fish until something is caught (relay seeds are random).
  let o;
  for (let i = 0; i < 20; i++) { o = await a.fish(); if (!o.nothing) break; }
  assert.match(o.seed, /^r-[0-9a-f]{16}$/);
  assert.ok(o.witness?.sig);
  const other = await seen;
  assert.equal(other.checked, true);
  const rec = a.keep(o);
  assert.ok(rec.body.derive.witness);
  assert.equal((await verifyTakeoutWitness(rec)).ok, true);
  assert.equal((await verifyTakeoutWitness(rec, [relay.publicKey])).ok, true);
  assert.equal((await verifyTakeoutWitness(rec, ['someone-else'])).ok, false);
  // Changing the seed (to re-roll for a better koi) breaks the signature.
  const forged = JSON.parse(JSON.stringify(rec));
  forged.body.derive.seed = 'r-0000000000000000';
  assert.equal((await verifyTakeoutWitness(forged)).ok, false);
  // Claiming someone else's catch breaks it too.
  const stolen = JSON.parse(JSON.stringify(rec));
  stolen.origin.author = 'fair-b';
  assert.equal((await verifyTakeoutWitness(stolen)).ok, false);
  a.close();
  b.close();
});

test('chunks: walking west off the path loads the forest chunk; the other engine sees you there', async () => {
  const { readFile } = await import('node:fs/promises');
  const fresh = () => JSON.parse(readFileSync(new URL('../../../packages/world/fixtures/pond.world.json', import.meta.url), 'utf8'));
  const chunkLoader = async (decl) => {
    assert.equal(decl.ref, 'suikoi/world:the-pond#forest');
    return readFile(new URL('../../../packages/world/fixtures/pond-forest.chunk.json', import.meta.url), 'utf8');
  };
  const a = new PortalSession({ world: fresh(), engine: 'portals-2d', handle: 'walker', storage: memoryStorage(), chunkLoader });
  const b = new PortalSession({ world: fresh(), engine: 'portals-3d', handle: 'watcher', storage: memoryStorage(), chunkLoader });
  await a.connect(url);
  await b.connect(url);
  await a.go(a.currentPlace.exits.find((e) => e.to === 'path'));
  assert.equal(a.place, 'path');
  const seen = until(b, 'players', (ps) => [...ps.values()].some((p) => p.handle === 'walker' && p.place === 'clearing'));
  const west = a.currentPlace.exits.find((e) => e.to === 'forest:clearing');
  const [r1, r2] = await Promise.all([a.go(west), a.go(west)]); // double call while loading: only one goes
  assert.deepEqual([r1, r2].sort(), [false, true]);
  assert.equal(a.place, 'clearing');
  assert.deepEqual(a.at, { x: 0.9, y: 0.5 }); // arrives on the east edge, where the way back is
  await seen;
  assert.ok(a.thingById('fox'));
  await a.go(a.currentPlace.exits.find((e) => e.to === 'path'));
  assert.equal(a.place, 'path');
  a.close();
  b.close();
});
