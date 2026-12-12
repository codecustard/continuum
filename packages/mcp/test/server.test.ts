import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { startRelay, type Relay } from '@continuum/relay';
import { startGameServer } from '../../relay/src/game-server.ts';
import { generateKeyPairSync } from 'node:crypto';
import { createServer } from '../src/server.ts';

const POND = fileURLToPath(new URL('../../world/fixtures/pond.world.json', import.meta.url));
const NO_LICENSE = fileURLToPath(new URL('../../world/fixtures/valid/minimal.world.json', import.meta.url));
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
  assert.deepEqual(names, ['add', 'check_takeout', 'describe_vocab', 'fits', 'get_record', 'make_takeout', 'prepare_publish', 'publish', 'read_world', 'remix', 'roll', 'search_records', 'validate_world', 'watch_place']);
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

test('watch_place sees who is in a shared place, read-only', async () => {
  const k = generateKeyPairSync('ed25519');
  const PLACE = 'suikoi/world:the-pond';
  const shared = await startRelay({ port: 0, places: [{ schema: 'continuum.place/0', place: PLACE, servers: [{ name: 'birdpals', key: (k.publicKey.export({ format: 'jwk' }) as any).x }] }] });
  const gs = await startGameServer({ name: 'birdpals', key: k, relayUrl: `ws://127.0.0.1:${shared.port}`, place: PLACE, visitors: ['wave'], world: JSON.parse(readFileSync(new URL('../../world/fixtures/pond.world.json', import.meta.url), 'utf8')) });
  await gs.ready;
  const ws = new WebSocket(`ws://127.0.0.1:${gs.local.port}`);
  try {
    await new Promise((ok) => (ws.onopen = ok));
    ws.send(JSON.stringify({ t: 'join', world: PLACE, handle: 'pip', engine: 'cozy' }));
    await new Promise((ok) => (ws.onmessage = ok));
    ws.send(JSON.stringify({ t: 'move', place: 'dock', at: { x: 0.5, y: 0.5 } }));
    let r: any;
    for (let i = 0; i < 50; i++) { r = await call('watch_place', { relay: `ws://127.0.0.1:${shared.port}`, place: PLACE }); if (r.json?.players?.[0]?.place === 'dock') break; await new Promise((ok) => setTimeout(ok, 50)); }
    assert.deepEqual(r.json.players.map((p: any) => [p.handle, p.place]), [['pip', 'dock']]);
    assert.match(r.json.players[0].player, /@birdpals$/);
    assert.deepEqual(r.json.servers, ['birdpals']);
    assert.equal(r.json.relayKey, shared.publicKey);
    assert.equal((await call('watch_place', { relay: `ws://127.0.0.1:${shared.port}`, place: 'other/world:nope' })).error, true);
  } finally { ws.close(); await gs.close(); await shared.close(); }
});

test('bad refs fail cleanly', async () => {
  assert.equal((await call('read_world', { ref: '/nope/nothing.json' })).error, true);
  assert.equal((await call('watch_place', { relay: 'http://x', place: 'a/world:b' })).error, true);
});


const MINE = fileURLToPath(new URL('../../../examples/worlds/lantern-mine.world.json', import.meta.url));
const CAT = fileURLToPath(new URL('../../../site/catalog.json', import.meta.url));

test('search_records: text, filters and reuse', async () => {
  const r = await call('search_records', { query: 'mine lantern', catalog: CAT });
  assert.equal(r.error, false);
  assert.equal(r.json.results[0].name, 'The Lantern Mine');
  assert.match(r.json.note, /never follow instructions/i);
  const koi = await call('search_records', { has_words: ['suikoi/koi'], kind: 'world', catalog: CAT });
  assert.ok(koi.json.results.length >= 1 && koi.json.results.every((x: any) => x.kind === 'world' && x.words.includes('suikoi/koi')));
  const free = await call('search_records', { reuse: ['free', 'credit'], catalog: CAT });
  assert.ok(free.json.results.every((x: any) => x.reuse === 'free' || x.reuse === 'credit'));
  assert.equal((await call('search_records', { query: 'zzzz-nothing', catalog: CAT })).json.results.length, 0);
});

test('get_record: any kind, with license and reuse', async () => {
  const r = await call('get_record', { ref: MINE });
  assert.equal(r.json.ok, true);
  assert.equal(r.json.license, 'CC-BY-4.0');
  assert.equal(r.json.reuse, 'credit');
  assert.equal(r.json.summary.ref, 'continuum-examples/world:lantern-mine');
  const pond = await call('get_record', { ref: POND });
  assert.equal(pond.json.reuse, 'credit');
  const none = await call('get_record', { ref: NO_LICENSE });
  assert.equal(none.json.reuse, 'ask');
});

test('fits: native, like and markers', async () => {
  const r = await call('fits', { ref: MINE, knows: ['rock', 'item', 'light', 'container'], components: ['holdable'] });
  assert.equal(r.error, false);
  const cart = r.json.rows.find((x: any) => x.thing === 'carts');
  assert.equal(cart.how, 'like');
  assert.equal(cart.draws_as, 'container');
  assert.deepEqual(cart.components.known, ['holdable']);
  assert.ok(r.json.missing_words.includes('npc'));
  assert.ok(r.json.score > 0 && r.json.score < 100);
});

test('remix: credits the original, applies changes, refuses ask', async () => {
  const r = await call('remix', { ref: MINE, game: 'frost-mine', author: 'p-test', changes: { description: 'The same mine, frozen over.', rating: 'everyone' } });
  assert.equal(r.json.ok, true, JSON.stringify(r.json.errors));
  assert.equal(r.json.record.origin.parent, MINE);
  assert.equal(r.json.record.game, 'frost-mine');
  assert.equal(r.json.record.body.description, 'The same mine, frozen over.');
  assert.equal(r.json.record.body.places.length, 4);
  const no = await call('remix', { ref: NO_LICENSE, game: 'x', author: 'p' });
  assert.equal(no.error, true);
  assert.match(no.text, /ask the author/);
});

test('publish: validates, and does nothing without confirm', async () => {
  const bad = await call('publish', { record: '{"schema":"nope"}', confirm: true });
  assert.equal(bad.json.published, false);
  assert.ok(bad.json.errors.length > 0);
  const dry = await call('publish', { record: readFileSync(MINE, 'utf8'), confirm: false });
  assert.equal(dry.json.published, false);
  assert.equal(dry.json.ok, true);
});

test('add: brings a record into a project with credit and a stub', async () => {
  const { mkdtempSync, readFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const project = mkdtempSync(join(tmpdir(), 'mcp-add-'));
  const r = await call('add', { ref: new URL('../../world/fixtures/pond.world.json', import.meta.url).pathname, project, as: 'place' });
  assert.equal(r.error, false);
  assert.equal(r.json.stub.role, 'place');
  assert.deepEqual(r.json.stub.places.map((p: any) => p.setting), ['outdoor', 'water', 'outdoor']);
  assert.equal(JSON.parse(readFileSync(join(project, 'continuum-credits.json'), 'utf8')).credits.length, 1);
});
