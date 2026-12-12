import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateKeyPairSync, sign } from 'node:crypto';
import { WebSocket } from 'ws';
import { serverMessage, verifyWitness } from '@continuum/world';
import { startRelay } from '../src/relay.ts';
import { startGameServer } from '../src/game-server.ts';

const pond = JSON.parse(readFileSync(new URL('../../world/fixtures/pond.world.json', import.meta.url), 'utf8'));
const PLACE = 'suikoi/world:the-pond';
const pub = (k: any) => (k.publicKey.export({ format: 'jwk' }) as any).x as string;

function client(port: number) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  const got: any[] = [];
  ws.on('message', (r) => got.push(JSON.parse(String(r))));
  const until = async (f: (m: any) => boolean, ms = 3000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { const m = got.find(f); if (m) return m; await new Promise((r) => setTimeout(r, 20)); }
    return null;
  };
  return { ws, got, until, open: new Promise((r) => ws.on('open', r)), send: (m: any) => ws.send(JSON.stringify(m)) };
}

test('two game servers meet in a shared place: visitors, rules, witnessed result stored at home', async () => {
  const ka = generateKeyPairSync('ed25519'), kb = generateKeyPairSync('ed25519');
  const logs: string[] = [];
  const shared = await startRelay({ places: [{ schema: 'continuum.place/0', place: PLACE, servers: [{ name: 'birdpals', key: pub(ka) }, { name: 'pixel-hop', key: pub(kb) }] }], logDropped: true, log: (s) => logs.push(s) });
  const url = `ws://127.0.0.1:${shared.port}`;
  const a = await startGameServer({ name: 'birdpals', key: ka, relayUrl: url, place: PLACE, visitors: ['fish', 'emote'], world: pond });
  const b = await startGameServer({ name: 'pixel-hop', key: kb, relayUrl: url, place: PLACE, visitors: ['fish'], world: pond });
  await Promise.all([a.ready, b.ready]);
  try {
    const pip = client(a.local.port), mika = client(b.local.port);
    await Promise.all([pip.open, mika.open]);
    mika.send({ t: 'join', world: PLACE, handle: 'mika', engine: 'pixel-hop' });
    pip.send({ t: 'join', world: PLACE, handle: 'pip', engine: 'cozy' });
    const welcome = await pip.until((m) => m.t === 'welcome');
    // pip appears in pixel-hop's world as a visitor, addressed by home server
    const seen = await mika.until((m) => m.t === 'joined' && m.player.id === `${welcome.id}@birdpals`);
    assert.ok(seen, 'pip appears in the other server');
    pip.send({ t: 'move', place: 'dock', at: { x: 0.5, y: 0.6 } });
    assert.ok(await mika.until((m) => m.t === 'moved' && m.id === `${welcome.id}@birdpals` && m.place === 'dock'));
    // a verb pixel-hop doesn't accept from visitors never reaches its clients
    pip.send({ t: 'act', verb: 'emote', target: null });
    assert.ok(await pip.until((m) => m.t === 'acted' && m.verb === 'emote'), 'home sees its own act');
    // a witnessed catch: both see it, the seed is signed by the shared relay, the item is stored at home only
    pip.send({ t: 'act', verb: 'fish', target: 'pond', seed: 'relay', req: 'r1' });
    const mine = await pip.until((m) => m.t === 'acted' && m.verb === 'fish' && m.req === 'r1');
    const theirs = await mika.until((m) => m.t === 'acted' && m.verb === 'fish');
    if (!(mine && theirs)) console.log("PIP", JSON.stringify(pip.got.slice(-4)), "MIKA", JSON.stringify(mika.got.slice(-4)));
    assert.ok(mine && theirs);
    assert.equal(mine.seed, theirs.seed);
    assert.equal(mine.witness.by, shared.publicKey);
    const v = await verifyWitness(mine.witness, { world: PLACE, handle: `${welcome.id}@birdpals`, verb: 'fish', seed: mine.seed }, [shared.publicKey]);
    assert.equal(v.ok, true, v.reason);
    assert.equal(mika.got.some((m) => m.t === 'acted' && m.verb === 'emote'), false, 'emote is outside pixel-hop\'s visitor rules');
    assert.ok(logs.some((l) => l === `dropped emote from ${welcome.id}@birdpals for pixel-hop (not in its visitor rules)`), 'logDropped logs it');
    assert.equal(logs.some((l) => l.startsWith('dropped fish')), false, 'fish is allowed: not dropped');
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(a.items.length, 1);
    assert.equal(a.items[0].player, `${welcome.id}@birdpals`);
    assert.equal(b.items.length, 0, 'not stored by the visitor\'s server');
    // leaving: the visitor disappears from the other world
    pip.ws.close();
    assert.ok(await mika.until((m) => m.t === 'left' && m.id === `${welcome.id}@birdpals`));
    mika.ws.close();
  } finally {
    await a.close(); await b.close(); await shared.close();
  }
});

test('the shared relay refuses unsigned, unknown and replayed server messages', async () => {
  const ka = generateKeyPairSync('ed25519'), stranger = generateKeyPairSync('ed25519');
  const shared = await startRelay({ places: [{ schema: 'continuum.place/0', place: PLACE, servers: [{ name: 'birdpals', key: pub(ka) }] }] });
  try {
    const c = client(shared.port); await c.open;
    const env = (from: string, key: any, n: number, body: object, signed = true) => {
      const e: any = { v: 'continuum.server/0', place: PLACE, from, n, at: '2026-12-08T20:00:00Z', body: JSON.stringify(body) };
      if (signed) e.sig = sign(null, Buffer.from(serverMessage(e)), key.privateKey).toString('base64url');
      return e;
    };
    c.send(env('birdpals', ka, 0, { t: 'join', visitors: [] }, false));
    assert.ok(await c.until((m) => m.t === 'error' && m.error === 'unsigned'));
    c.send(env('stranger', stranger, 0, { t: 'join', visitors: [] }));
    assert.ok(await c.until((m) => m.t === 'error' && m.error === 'unknown-server'));
    const hello = await c.until((m) => m.t === 'hello');
    c.send(env('birdpals', ka, 1, { t: 'join', visitors: [] }));
    assert.ok(await c.until((m) => m.t === 'error' && m.error === 'stale-join'), 'a join without the relay nonce is refused');
    // wrong clock too: `at` is fixed in 2026-12-08 here, so sign a fresh one
    const fresh = (n: number, body: object) => { const e: any = { v: 'continuum.server/0', place: PLACE, from: 'birdpals', n, at: new Date().toISOString(), body: JSON.stringify(body) }; e.sig = sign(null, Buffer.from(serverMessage(e)), ka.privateKey).toString('base64url'); return e; };
    c.send(env('birdpals', ka, 2, { t: 'join', visitors: [], nonce: hello.nonce }));
    assert.ok(await c.until((m) => m.t === 'error' && m.error === 'stale-join' && c.got.filter((x) => x.error === 'stale-join').length === 2), 'a join with an old `at` is refused');
    c.send(fresh(3, { t: 'join', visitors: [], nonce: hello.nonce }));
    assert.ok(await c.until((m) => m.t === 'welcome'));
    c.send(fresh(3, { t: 'enter', player: 'pip', handle: 'pip' }));
    assert.ok(await c.until((m) => m.t === 'error' && m.error === 'replay'));
    c.ws.close();
  } finally { await shared.close(); }
});

test('game servers clear visitors when the shared relay goes, then reconnect and see each other again', async () => {
  const ka = generateKeyPairSync('ed25519'), kb = generateKeyPairSync('ed25519');
  const list = [{ schema: 'continuum.place/0', place: PLACE, servers: [{ name: 'birdpals', key: pub(ka) }, { name: 'pixel-hop', key: pub(kb) }] }];
  let shared = await startRelay({ places: list });
  const port = shared.port, url = `ws://127.0.0.1:${port}`;
  const reconnect = { min: 100, max: 400 };
  const a = await startGameServer({ name: 'birdpals', key: ka, relayUrl: url, place: PLACE, visitors: ['wave'], reconnect });
  const b = await startGameServer({ name: 'pixel-hop', key: kb, relayUrl: url, place: PLACE, visitors: ['wave'], reconnect });
  await Promise.all([a.ready, b.ready]);
  const pip = client(a.local.port), mika = client(b.local.port);
  try {
    await Promise.all([pip.open, mika.open]);
    mika.send({ t: 'join', world: PLACE, handle: 'mika', engine: 'pixel-hop' });
    pip.send({ t: 'join', world: PLACE, handle: 'pip', engine: 'cozy' });
    const welcome = await pip.until((m) => m.t === 'welcome');
    pip.send({ t: 'move', place: 'dock', at: { x: 0.3, y: 0.5 } });
    const addr = `${welcome.id}@birdpals`;
    assert.ok(await mika.until((m) => m.t === 'moved' && m.id === addr), 'pip shows in pixel-hop');
    // the shared relay goes away: pixel-hop's players stop seeing pip (no frozen visitor)
    await shared.close();
    assert.ok(await mika.until((m) => m.t === 'left' && m.id === addr), 'visitor cleared when the shared relay goes');
    // a new shared relay on the same port: both servers come back by themselves and say their players again
    mika.got.length = 0;
    shared = await startRelay({ places: list, port });
    const back = await mika.until((m) => (m.t === 'joined' && m.player?.id === addr) || (m.t === 'moved' && m.id === addr), 5000);
    assert.ok(back, 'pip shows in pixel-hop again, with no restart');
    assert.ok(await mika.until((m) => m.t === 'moved' && m.id === addr && m.place === 'dock', 5000), 'with where pip stood');
    // and the other way round
    mika.send({ t: 'act', verb: 'wave' });
    assert.ok(await pip.until((m) => m.t === 'acted' && m.verb === 'wave' && String(m.id).endsWith('@pixel-hop'), 3000), 'pixel-hop\'s wave reaches birdpals');
  } finally {
    pip.ws.close(); mika.ws.close();
    await a.close(); await b.close(); await shared.close();
  }
});

test('runBots: test players walk a game server room and log every visitor they see, side views on the path line', async () => {
  const { runBots } = await import('../src/cli.ts');
  const { mkdtempSync, readFileSync: rf } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const ka = generateKeyPairSync('ed25519'), kb = generateKeyPairSync('ed25519');
  const shared = await startRelay({ places: [{ schema: 'continuum.place/0', place: PLACE, servers: [{ name: 'birdpals', key: pub(ka) }, { name: 'pixel-hop', key: pub(kb) }] }] });
  const url = `ws://127.0.0.1:${shared.port}`;
  const a = await startGameServer({ name: 'birdpals', key: ka, relayUrl: url, place: PLACE, visitors: ['wave'], world: pond });
  const b = await startGameServer({ name: 'pixel-hop', key: kb, relayUrl: url, place: PLACE, visitors: ['wave'], world: pond });
  await Promise.all([a.ready, b.ready]);
  const d = mkdtempSync(join(tmpdir(), 'bots-'));
  try {
    await Promise.all([
      runBots({ to: `ws://127.0.0.1:${a.local.port}`, world: PLACE, players: 2, seconds: 3, log: join(d, 'a.jsonl'), engine: 'birdpals' }),
      runBots({ to: `ws://127.0.0.1:${b.local.port}`, world: PLACE, players: 2, seconds: 3, side: true, axis: 'y', log: join(d, 'b.jsonl'), engine: 'pixel-hop' }),
    ]);
    const seenByA = rf(join(d, 'a.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    const fromB = seenByA.filter((e) => e.player.endsWith('@pixel-hop'));
    assert.ok(fromB.some((e) => e.t === 'entered' && e.handle === 'bot1'), 'A sees B arrive');
    const moves = fromB.filter((e) => e.t === 'moved');
    assert.ok(moves.length >= 5, 'A sees B move');
    assert.ok(moves.every((e) => e.at.x === 0.5) && new Set(moves.map((e) => e.at.y)).size > 1, "B's side-view players walk the dock's axis (y) and keep its path line (x = 0.5)");
    assert.ok(fromB.some((e) => e.t === 'acted' && e.verb === 'wave'), 'A sees the wave');
    assert.equal(fromB.filter((e) => e.t === 'exited' && /^u[12]@/.test(e.player)).length, 2, "A sees B's walkers leave");
  } finally { await a.close(); await b.close(); await shared.close?.(); }
});

test('heartbeat: a game server that stops answering pings is dropped, and its players exit for everyone', async () => {
  const ka = generateKeyPairSync('ed25519'), kb = generateKeyPairSync('ed25519');
  const shared = await startRelay({ heartbeatMs: 200, places: [{ schema: 'continuum.place/0', place: PLACE, servers: [{ name: 'birdpals', key: pub(ka) }, { name: 'frozen', key: pub(kb) }] }] });
  const env = (from: string, key: any, n: number, body: object) => {
    const e: any = { v: 'continuum.server/0', place: PLACE, from, n, at: new Date().toISOString(), body: JSON.stringify(body) };
    e.sig = sign(null, Buffer.from(serverMessage(e)), key.privateKey).toString('base64url');
    return e;
  };
  // "frozen" never answers pings (a stuck host); "birdpals" is a normal client and does
  const frozen = new WebSocket(`ws://127.0.0.1:${shared.port}`, { autoPong: false } as any);
  const frozenNonce = new Promise<string>((r) => frozen.on('message', (raw) => { const m = JSON.parse(String(raw)); if (m.t === 'hello') r(m.nonce); }));
  const ok = client(shared.port);
  try {
    await new Promise((r) => frozen.on('open', r)); await ok.open;
    const okHello = await ok.until((m) => m.t === 'hello');
    ok.send(env('birdpals', ka, 0, { t: 'join', visitors: [], nonce: okHello.nonce }));
    assert.ok(await ok.until((m) => m.t === 'welcome'));
    frozen.send(JSON.stringify(env('frozen', kb, 0, { t: 'join', visitors: [], nonce: await frozenNonce })));
    frozen.send(JSON.stringify(env('frozen', kb, 1, { t: 'enter', player: 'ice', handle: 'ice' })));
    assert.ok(await ok.until((m) => m.t === 'entered' && m.player === 'ice@frozen'), 'the frozen server\'s player arrives');
    assert.ok(await ok.until((m) => m.t === 'exited' && m.player === 'ice@frozen', 2000), 'and leaves once its server stops answering pings');
    assert.equal(ok.ws.readyState, WebSocket.OPEN, 'a server that answers stays connected');
  } finally { frozen.terminate(); ok.ws.close(); await shared.close(); }
});

const signed = (from: string, key: any, n: number, body: object, at = new Date().toISOString()) => {
  const e: any = { v: 'continuum.server/0', place: PLACE, from, n, at, body: JSON.stringify(body) };
  e.sig = sign(null, Buffer.from(serverMessage(e)), key.privateKey).toString('base64url');
  return e;
};

test('join replay: a join captured from one connection is refused on a fresh one; --allow-legacy-join lets a nonce-less join in', async () => {
  const ka = generateKeyPairSync('ed25519');
  const list = [{ schema: 'continuum.place/0' as const, place: PLACE, servers: [{ name: 'birdpals', key: pub(ka) }] }];
  const shared = await startRelay({ places: list });
  try {
    const a = client(shared.port); await a.open;
    const hello = await a.until((m) => m.t === 'hello');
    const join = signed('birdpals', ka, 0, { t: 'join', visitors: [], nonce: hello.nonce });
    a.send(join);
    assert.ok(await a.until((m) => m.t === 'welcome'));
    const thief = client(shared.port); await thief.open;
    await thief.until((m) => m.t === 'hello');
    thief.send(join); // same bytes, new socket
    assert.ok(await thief.until((m) => m.t === 'error' && m.error === 'stale-join'), 'replayed join refused');
    assert.ok(!thief.got.some((m) => m.t === 'welcome'));
    assert.equal(a.ws.readyState, WebSocket.OPEN, 'the real server was not kicked out');
    a.ws.close(); thief.ws.close();
  } finally { await shared.close(); }
  const legacy = await startRelay({ places: list, allowLegacyJoin: true });
  try {
    const c = client(legacy.port); await c.open;
    c.send(signed('birdpals', ka, 0, { t: 'join', visitors: [] }));
    assert.ok(await c.until((m) => m.t === 'welcome'), 'legacy join accepted when allowed');
    c.ws.close();
  } finally { await legacy.close(); }
});

test('watch: a keyless connection sees visitors read-only, sends nothing, is never shown; --no-watch and the cap refuse it', async () => {
  const ka = generateKeyPairSync('ed25519');
  const list = [{ schema: 'continuum.place/0' as const, place: PLACE, servers: [{ name: 'birdpals', key: pub(ka) }] }];
  const shared = await startRelay({ places: list, maxWatchers: 1 });
  try {
    const w = client(shared.port); await w.open;
    w.send({ t: 'watch', place: PLACE });
    assert.ok(await w.until((m) => m.t === 'watching' && Array.isArray(m.players)));
    const s = client(shared.port); await s.open;
    const h = await s.until((m) => m.t === 'hello');
    s.send(signed('birdpals', ka, 0, { t: 'join', visitors: ['emote'], nonce: h.nonce }));
    const welcome = await s.until((m) => m.t === 'welcome');
    assert.deepEqual(welcome.players, [], 'the watcher is not a player');
    assert.deepEqual(welcome.servers, ['birdpals'], 'the watcher is not a server');
    s.send(signed('birdpals', ka, 1, { t: 'enter', player: 'pip', handle: 'pip' }));
    assert.ok(await w.until((m) => m.t === 'entered' && m.player === 'pip@birdpals'));
    s.send(signed('birdpals', ka, 2, { t: 'move', player: 'pip', place: 'dock', at: { x: 0.5, y: 0.4 } }));
    assert.ok(await w.until((m) => m.t === 'moved' && m.player === 'pip@birdpals' && m.handle === 'pip'), 'moved carries the handle');
    s.send(signed('birdpals', ka, 3, { t: 'act', player: 'pip', verb: 'wave' }));
    assert.ok(await w.until((m) => m.t === 'acted' && m.verb === 'wave' && m.handle === 'pip'), 'emotes reach watchers, with the handle');
    w.send({ t: 'join', world: PLACE, handle: 'sneaky', engine: 'x' });
    assert.ok(await w.until((m) => m.t === 'error' && m.error === 'a watcher sends nothing'));
    w.send(signed('birdpals', ka, 9, { t: 'enter', player: 'evil', handle: 'evil' }));
    await new Promise((r) => setTimeout(r, 200));
    assert.ok(!s.got.some((m) => m.t === 'entered'), 'nothing from the watcher reaches the server');
    const w2 = client(shared.port); await w2.open;
    w2.send({ t: 'watch', place: PLACE });
    assert.ok(await w2.until((m) => m.t === 'error' && m.error === 'too many watchers'));
    s.send(signed('birdpals', ka, 4, { t: 'exit', player: 'pip' }));
    assert.ok(await w.until((m) => m.t === 'exited' && m.player === 'pip@birdpals'));
    w.ws.close(); w2.ws.close(); s.ws.close();
  } finally { await shared.close(); }
  const off = await startRelay({ places: list, watch: false });
  try {
    const w = client(off.port); await w.open;
    w.send({ t: 'watch', place: PLACE });
    assert.ok(await w.until((m) => m.t === 'error' && m.error === 'watching is off on this relay'));
    w.ws.close();
  } finally { await off.close(); }
});

test('watch limits: a per-address cap across places, and a place list can turn watching off', async () => {
  const ka = generateKeyPairSync('ed25519');
  const OTHER = 'pixel-hop/world:the-street';
  const list = [
    { schema: 'continuum.place/0' as const, place: PLACE, servers: [{ name: 'birdpals', key: pub(ka) }] },
    { schema: 'continuum.place/0' as const, place: OTHER, servers: [{ name: 'birdpals', key: pub(ka) }] },
    { schema: 'continuum.place/0' as const, place: 'quiet/world:den', servers: [{ name: 'birdpals', key: pub(ka) }], watch: false },
  ];
  const shared = await startRelay({ places: list, maxWatchersPerAddress: 2 });
  const open: ReturnType<typeof client>[] = [];
  try {
    for (const p of [PLACE, OTHER]) {
      const w = client(shared.port); await w.open; open.push(w);
      w.send({ t: 'watch', place: p });
      assert.ok(await w.until((m) => m.t === 'watching'), `watching ${p}`);
    }
    const third = client(shared.port); await third.open; open.push(third);
    third.send({ t: 'watch', place: PLACE });
    assert.ok(await third.until((m) => m.t === 'error' && m.error === 'too many watchers from your address'), 'the cap counts every place');
    open[0].ws.close();
    await new Promise((r) => setTimeout(r, 100));
    const again = client(shared.port); await again.open; open.push(again);
    again.send({ t: 'watch', place: PLACE });
    assert.ok(await again.until((m) => m.t === 'watching'), 'a closed watcher frees its slot');
    const den = client(shared.port); await den.open; open.push(den);
    den.send({ t: 'watch', place: 'quiet/world:den' });
    assert.ok(await den.until((m) => m.t === 'error' && m.error === 'watching is off for this place'));
  } finally { for (const w of open) w.ws.close(); await shared.close(); }
});
