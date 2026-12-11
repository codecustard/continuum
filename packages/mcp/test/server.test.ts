import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { startRelay, type Relay } from '@continuum/relay';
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
  assert.deepEqual(names, ['add', 'check_takeout', 'describe_vocab', 'fits', 'get_record', 'make_takeout', 'map_pieces', 'prepare_publish', 'publish', 'read_world', 'relay_probe', 'remix', 'roll', 'search_records', 'validate_world']);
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

test('draft 0001: icp: references load only when opted in, and a #sha256 suffix must match', async () => {
  const { createServer: httpServer } = await import('node:http');
  const { createHash } = await import('node:crypto');
  const { loadRecordText, DEFAULTS } = await import('../src/server.ts');
  const bytes = readFileSync(POND);
  const srv = httpServer((req, res) => {
    if (req.url === '/aaaaa-aaaaa-aaaaa-aaaaa-aaa/pond.json') { res.writeHead(200); res.end(bytes); } else { res.writeHead(404); res.end(); }
  });
  await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok));
  const port = (srv.address() as any).port;
  const ref = 'icp:aaaaa-aaaaa-aaaaa-aaaaa-aaa/pond.json';
  const hash = createHash('sha256').update(bytes).digest('base64url');
  const opts = { ...DEFAULTS, drafts: ['0001'], icpGateway: `http://127.0.0.1:${port}/{id}` };
  try {
    await assert.rejects(loadRecordText(ref, { ...opts, drafts: [] }), 'not opted in: treated as a file path');
    const r = await loadRecordText(ref, opts);
    assert.equal(r.text, bytes.toString('utf8'));
    assert.match(r.source, /icp/);
    assert.deepEqual((await loadRecordText(`${ref}#sha256-${hash}`, opts)).knownRefs, [`${ref}#sha256-${hash}`, ref]);
    const wrong = hash.slice(0, -1) + (hash.endsWith('A') ? 'B' : 'A');
    await assert.rejects(loadRecordText(`${ref}#sha256-${wrong}`, opts), /don't match/);
    await assert.rejects(loadRecordText('icp:aaaaa-aaaaa-aaaaa-aaaaa-aaa/missing.json', opts), /HTTP 404/);
  } finally { srv.close(); }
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
