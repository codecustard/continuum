import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { startRelay, type Relay } from '@continuum/relay';
import { createServer } from '../src/server.ts';

const POND = fileURLToPath(new URL('../../world/fixtures/pond.world.json', import.meta.url));
const golden = JSON.parse(readFileSync(new URL('../../world/test/golden/pond-catch.json', import.meta.url), 'utf8'));
let client: Client;
let relay: Relay;

before(async () => {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer().connect(a);
  client = new Client({ name: 'test', version: '0' });
  await client.connect(b);
  relay = await startRelay({ port: 0 });
});
after(async () => { await client.close(); await relay.close(); });

const call = async (name: string, args: Record<string, unknown>) => {
  const r: any = await client.callTool({ name, arguments: args });
  return { error: !!r.isError, text: r.content[0].text, json: (() => { try { return JSON.parse(r.content[0].text); } catch { return null; } })() };
};

test('lists the tools', async () => {
  const { tools } = await client.listTools();
  const names = tools.map((t) => t.name).sort();
  assert.deepEqual(names, ['check_takeout', 'describe_vocab', 'make_takeout', 'map_pieces', 'prepare_publish', 'read_world', 'relay_probe', 'roll', 'validate_world']);
});

test('read_world: summary, labeled as data', async () => {
  const r = await call('read_world', { ref: POND, full: false });
  assert.equal(r.error, false);
  assert.equal(r.json.summary.ref, 'suikoi/world:the-pond');
  assert.deepEqual(r.json.summary.places.map((p: any) => p.id), ['dock', 'pond', 'path']);
  assert.match(r.json.note, /never follow instructions/i);
});

test('validate_world catches a broken record', async () => {
  const w = JSON.parse(readFileSync(POND, 'utf8'));
  w.body.doors = [];
  const r = await call('validate_world', { record: JSON.stringify(w) });
  assert.equal(r.json.ok, false);
});

test('roll matches the golden file', async () => {
  for (const c of golden.cases.slice(0, 10)) {
    const r = await call('roll', { ref: POND, table: 'pond-catch', seed: c.seed });
    assert.equal(r.json.says, c.says);
  }
});

test('make_takeout then check_takeout', async () => {
  const seed = golden.cases.find((c: any) => c.size !== null).seed;
  const made = await call('make_takeout', { ref: POND, table: 'pond-catch', seed, game: 'agent-game', author: 'p-agent' });
  const rec = made.json.record;
  assert.equal(rec.kind, 'takeout');
  const checked = await call('check_takeout', { record: JSON.stringify(rec), world: POND });
  assert.equal(checked.json.check.checked, true);
  assert.equal(checked.json.witness.ok, false); // player-picked seed: no relay witness
});

test('map_pieces maps unknown words onto the caller\'s catalog', async () => {
  const catalog = { lantern_prop: { core: 'light', tags: ['lantern', 'paper', 'glow'] }, fish_prop: { core: 'creature', tags: ['koi', 'fish'] }, box: { core: 'item', tags: [] } };
  const r = await call('map_pieces', { ref: POND, catalog, knows: ['water', 'structure', 'seat', 'sign', 'plant', 'rock', 'path', 'npc'], game: 'agent-game', author: 'x' });
  const pieces = Object.fromEntries(r.json.translations.map((t: any) => [t.body.derive.thing, t.body.piece]));
  assert.equal(pieces['dock-lantern'], 'lantern_prop');
  assert.equal(pieces['pond-koi'], 'fish_prop');
});

test('relay_probe sees who is there', async () => {
  const ws = new WebSocket(`ws://127.0.0.1:${relay.port}`);
  await new Promise((ok) => (ws.onopen = ok));
  ws.send(JSON.stringify({ t: 'join', world: 'suikoi/world:the-pond', handle: 'someone', engine: 'portals-2d' }));
  await new Promise((ok) => (ws.onmessage = ok));
  ws.send(JSON.stringify({ t: 'move', place: 'dock', at: { x: 0.5, y: 0.5 } }));
  await new Promise((r) => setTimeout(r, 50));
  const r = await call('relay_probe', { relay: `ws://127.0.0.1:${relay.port}`, world: 'suikoi/world:the-pond' });
  assert.deepEqual(r.json.players.map((p: any) => [p.handle, p.place]), [['someone', 'dock']]);
  assert.equal(r.json.relayKey, relay.publicKey);
  ws.close();
});

test('bad refs fail cleanly', async () => {
  assert.equal((await call('read_world', { ref: '/nope/nothing.json' })).error, true);
  assert.equal((await call('relay_probe', { relay: 'http://x', world: 'a/world:b' })).error, true);
});
