import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { serverMessage, checkServerEnvelope, visitorAction, visitorRules, playerAddress, homeServer, type PlaceList } from '../src/index.ts';

const keys = () => { const k = generateKeyPairSync('ed25519'); return { k: k.privateKey, pub: (k.publicKey.export({ format: 'jwk' }) as any).x as string }; };
const a = keys(), b = keys();
const list: PlaceList = { schema: 'continuum.place/0', place: 'suikoi/world:the-pond', servers: [{ name: 'birdpals', key: a.pub }, { name: 'pixel-hop', key: b.pub }] };
const env = (from: string, key: any, n: number, body: string) => {
  const e: any = { v: 'continuum.server/0', place: list.place, from, n, at: '2026-12-08T20:00:00Z', body };
  e.sig = sign(null, Buffer.from(serverMessage(e)), key.k).toString('base64url');
  return e;
};

test('a listed server\'s signed message is accepted, and only once', async () => {
  const e = env('birdpals', a, 3, '{"t":"enter","player":"pip","handle":"Pip"}');
  const r = await checkServerEnvelope(e, list, 2);
  assert.equal(r.ok, true);
  assert.equal(r.ok && r.body.t, 'enter');
  assert.deepEqual(await checkServerEnvelope(e, list, 3), { ok: false, error: 'replay' });
});

test('unsigned, unknown and forged messages are refused', async () => {
  const e = env('birdpals', a, 1, '{"t":"move"}');
  assert.deepEqual(await checkServerEnvelope({ ...e, sig: undefined }, list), { ok: false, error: 'unsigned' });
  assert.deepEqual(await checkServerEnvelope(env('stranger', keys(), 1, '{"t":"move"}'), list), { ok: false, error: 'unknown-server' });
  assert.deepEqual(await checkServerEnvelope(env('birdpals', b, 1, '{"t":"move"}'), list), { ok: false, error: 'bad-signature' });
  assert.deepEqual(await checkServerEnvelope({ ...e, place: 'x/world:y' }, list), { ok: false, error: 'wrong-place' });
  assert.deepEqual(await checkServerEnvelope({ ...e, body: 'x'.repeat(9000) }, list), { ok: false, error: 'malformed' });
});

test('visitor rules: presence always, listed verbs only, the rest ignored', () => {
  const rules = visitorRules(['fish', 'look', 'Not A Verb', 'fish']);
  assert.deepEqual(rules, ['fish', 'look']);
  assert.equal(visitorAction(rules, { t: 'move' }), 'apply');
  assert.equal(visitorAction(rules, { t: 'act', verb: 'fish' }), 'apply');
  assert.equal(visitorAction(rules, { t: 'act', verb: 'attack' }), 'ignore');
  assert.equal(visitorAction(rules, { t: 'trade' }), 'ignore');
  assert.deepEqual(visitorRules('fish'), []);
});

test('addresses name the home server', () => {
  assert.equal(playerAddress('pip', 'birdpals'), 'pip@birdpals');
  assert.equal(playerAddress('pip', 'Bird Pals'), null);
  assert.equal(homeServer('pip@birdpals'), 'birdpals');
  assert.equal(homeServer('pip'), null);
});

test('spawnSpot: a visitor with no place yet goes to the arrival door (unlinked, in the start place)', async () => {
  const { spawnSpot } = await import('../src/server.ts');
  const pond = JSON.parse(readFileSync(new URL('../fixtures/pond.world.json', import.meta.url), 'utf8'));
  assert.deepEqual(spawnSpot(pond), { place: 'dock', at: { x: 0.5, y: 0.9 } });
  const noDoors = { body: { ...pond.body, doors: [pond.body.doors[1]] } }; // only the linked gate: not an arrival door
  assert.deepEqual(spawnSpot(noDoors), { place: 'dock', at: { x: 0.5, y: 0.9 } });
  const elsewhere = { body: { ...pond.body, doors: [{ id: 'x', place: 'path', at: { x: 0.2, y: 0.3 }, description: 'd' }] } };
  assert.deepEqual(spawnSpot(elsewhere), { place: 'path', at: { x: 0.2, y: 0.3 } });
  assert.equal(spawnSpot(null), null);
});
