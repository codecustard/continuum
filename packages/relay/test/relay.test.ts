// Headless: two clients (a "2D" and a "3D" engine) join the pond and see each other at the dock.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { startRelay, type Relay } from '../src/relay.ts';

let relay: Relay;
before(async () => { relay = await startRelay({ port: 0, demoRecords: true }); });
after(async () => { await relay.close(); });

type Client = { ws: WebSocket; next: (t: string) => Promise<any>; send: (m: any) => void; inbox: any[] };

function connect(): Promise<Client> {
  return new Promise((ok, fail) => {
    const ws = new WebSocket(`ws://127.0.0.1:${relay.port}`);
    const inbox: any[] = [];
    const waiters: { t: string; ok: (m: any) => void }[] = [];
    ws.on('message', (d) => {
      const m = JSON.parse(d.toString());
      const i = waiters.findIndex((w) => w.t === m.t);
      if (i >= 0) waiters.splice(i, 1)[0].ok(m);
      else inbox.push(m);
    });
    const next = (t: string) =>
      new Promise<any>((res, rej) => {
        const i = inbox.findIndex((m) => m.t === t);
        if (i >= 0) return res(inbox.splice(i, 1)[0]);
        const timer = setTimeout(() => rej(new Error(`timeout waiting for ${t}`)), 2000);
        waiters.push({ t, ok: (m) => { clearTimeout(timer); res(m); } });
      });
    ws.on('open', () => ok({ ws, next, inbox, send: (m) => ws.send(JSON.stringify(m)) }));
    ws.on('error', fail);
  });
}

const POND = 'suikoi/world:the-pond';

test('two engines meet at the dock', async () => {
  const flat = await connect();
  const three = await connect();

  flat.send({ t: 'join', world: POND, handle: 'koi-custard', engine: 'portals-2d', look: { shape: 'custard', colors: ['#f2b544'] } });
  const w1 = await flat.next('welcome');
  assert.equal(w1.snapshot.players.length, 1);

  three.send({ t: 'join', world: POND, handle: 'cube-custard', engine: 'portals-3d', look: { shape: 'custard' } });
  const w2 = await three.next('welcome');
  assert.equal(w2.snapshot.players.length, 2);
  const joined = await flat.next('joined');
  assert.equal(joined.player.handle, 'cube-custard');

  flat.send({ t: 'move', place: 'dock', at: { x: 0.4, y: 0.8 } });
  const m1 = await three.next('moved');
  assert.deepEqual([m1.id, m1.place, m1.at], [w1.id, 'dock', { x: 0.4, y: 0.8 }]);

  three.send({ t: 'move', place: 'dock', at: { x: 0.6, y: 0.7 } });
  const m2 = await flat.next('moved');
  assert.deepEqual([m2.id, m2.place, m2.at], [w2.id, 'dock', { x: 0.6, y: 0.7 }]);

  // Snapshot agrees on the facts
  three.send({ t: 'snapshot' });
  const snap = await three.next('snapshot');
  const where = Object.fromEntries(snap.players.map((p: any) => [p.handle, [p.place, p.at]]));
  assert.deepEqual(where, { 'koi-custard': ['dock', { x: 0.4, y: 0.8 }], 'cube-custard': ['dock', { x: 0.6, y: 0.7 }] });

  // Actions and chat reach both (sender included, so both show the same thing)
  flat.send({ t: 'act', verb: 'fish', target: 'dock-water', seed: 'koi-custard:1', result: { entry: 1, size: { value: 30, unit: 'cm' } } });
  const a1 = await three.next('acted');
  const a2 = await flat.next('acted');
  assert.equal(a1.seed, 'koi-custard:1');
  assert.deepEqual(a1, a2);

  three.send({ t: 'say', text: 'hi from 3D' });
  assert.equal((await flat.next('said')).text, 'hi from 3D');

  three.ws.close();
  assert.equal((await flat.next('left')).id, w2.id);
  flat.ws.close();
});

test('positions are clamped and bad messages rejected', async () => {
  const a = await connect();
  a.send({ t: 'move', place: 'dock', at: { x: 0, y: 0 } });
  assert.equal((await a.next('error')).error, 'join first');
  a.send({ t: 'join', world: 'not a world', handle: 'x', engine: 'y' });
  assert.match((await a.next('error')).error, /join needs/);
  a.send({ t: 'join', world: POND, handle: 'a', engine: 'test' });
  await a.next('welcome');
  const b = await connect();
  b.send({ t: 'join', world: POND, handle: 'b', engine: 'test' });
  await b.next('welcome');
  a.send({ t: 'move', place: 'dock', at: { x: 7, y: -2 } });
  assert.deepEqual((await b.next('moved')).at, { x: 1, y: 0 });
  a.send({ t: 'move', place: 'Dock!', at: { x: 0.5, y: 0.5 } });
  assert.match((await a.next('error')).error, /move needs/);
  a.send({ t: 'wat' });
  assert.match((await a.next('error')).error, /unknown/);
  a.ws.send('not json');
  assert.equal((await a.next('error')).error, 'not JSON');
  a.ws.close();
  b.ws.close();
});

test('worlds are separate rooms', async () => {
  const a = await connect();
  const b = await connect();
  a.send({ t: 'join', world: POND, handle: 'a', engine: 'test' });
  await a.next('welcome');
  b.send({ t: 'join', world: 'other/world:elsewhere', handle: 'b', engine: 'test' });
  const w = await b.next('welcome');
  assert.equal(w.snapshot.players.length, 1);
  b.send({ t: 'say', text: 'anyone?' });
  await b.next('said');
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(a.inbox.filter((m) => m.t === 'said' || m.t === 'joined').length, 0);
  a.ws.close();
  b.ws.close();
});

test('control characters stripped from chat', async () => {
  const a = await connect();
  a.send({ t: 'join', world: POND, handle: 'a\u0007', engine: 'test' });
  const w = await a.next('welcome');
  assert.equal(w.snapshot.players[0].handle, 'a ');
  a.send({ t: 'say', text: 'line1\nline2' });
  assert.equal((await a.next('said')).text, 'line1 line2');
  a.ws.close();
});

test('mock record store: a take-out record reaches the other engine and the snapshot', async () => {
  const a = await connect();
  const b = await connect();
  a.send({ t: 'join', world: POND, handle: 'a', engine: 'portals-2d' });
  await a.next('welcome');
  b.send({ t: 'join', world: POND, handle: 'b', engine: 'portals-3d' });
  await b.next('welcome');
  a.send({ t: 'record', record: { schema: 'continuum.content/0', kind: 'takeout', id: 't-1' } });
  assert.equal((await b.next('recorded')).record.id, 't-1');
  b.send({ t: 'snapshot' });
  assert.equal((await b.next('snapshot')).records.length >= 1, true);
  a.ws.close();
  b.ws.close();
});

test('mute: a muted player is not forwarded to the muter', async () => {
  const a = await connect();
  const b = await connect();
  a.send({ t: 'join', world: POND, handle: 'quiet', engine: 'test' });
  await a.next('welcome');
  b.send({ t: 'join', world: POND, handle: 'loud', engine: 'test' });
  const wb = await b.next('welcome');
  a.send({ t: 'mute', id: wb.id });
  await a.next('ok');
  b.send({ t: 'say', text: 'spam' });
  await b.next('said');
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(a.inbox.filter((m) => m.t === 'said').length, 0);
  a.send({ t: 'unmute', id: wb.id });
  await a.next('ok');
  b.send({ t: 'say', text: 'ok now' });
  assert.equal((await a.next('said')).text, 'ok now');
  a.ws.close();
  b.ws.close();
});

test('report is recorded for the relay operator', async () => {
  const a = await connect();
  const b = await connect();
  a.send({ t: 'join', world: POND, handle: 'reporter', engine: 'test' });
  await a.next('welcome');
  b.send({ t: 'join', world: POND, handle: 'rude', engine: 'test' });
  const wb = await b.next('welcome');
  a.send({ t: 'report', id: wb.id, reason: 'rude words' });
  await a.next('ok');
  const r = relay.reports.at(-1)!;
  assert.deepEqual([r.byHandle, r.aboutHandle, r.reason], ['reporter', 'rude', 'rude words']);
  a.ws.close();
  b.ws.close();
});

test('kick needs the moderator token and keeps the player out for a while', async () => {
  const modRelay = await startRelay({ port: 0, modToken: 'sekrit' });
  const open = (): Promise<WebSocket> => new Promise((ok) => { const ws = new WebSocket(`ws://127.0.0.1:${modRelay.port}`); ws.on('open', () => ok(ws)); });
  const read = (ws: WebSocket, t: string) => new Promise<any>((ok) => { const h = (d: any) => { const m = JSON.parse(d.toString()); if (m.t === t) { ws.off('message', h); ok(m); } }; ws.on('message', h); });
  const mod = await open();
  const bad = await open();
  mod.send(JSON.stringify({ t: 'join', world: POND, handle: 'mod', engine: 'test' }));
  await read(mod, 'welcome');
  bad.send(JSON.stringify({ t: 'join', world: POND, handle: 'troll', engine: 'test' }));
  const wb = await read(bad, 'welcome');
  mod.send(JSON.stringify({ t: 'kick', id: wb.id, token: 'wrong' }));
  assert.equal((await read(mod, 'error')).error, 'not a moderator');
  const kicked = read(bad, 'kicked');
  mod.send(JSON.stringify({ t: 'kick', id: wb.id, token: 'sekrit', minutes: 5 }));
  assert.equal((await kicked).minutes, 5);
  const again = await open();
  again.send(JSON.stringify({ t: 'join', world: POND, handle: 'troll', engine: 'test' }));
  assert.match((await read(again, 'error')).error, /removed/);
  for (const ws of [mod, again]) ws.close();
  await modRelay.close();
});

test('relay-picked seed is signed and verifies with the relay key', async () => {
  const { verifyWitness } = await import('../../world/src/index.ts');
  const a = await connect();
  a.send({ t: 'join', world: POND, handle: 'fisher', engine: 'test' });
  const w = await a.next('welcome');
  assert.equal(w.relayKey, relay.publicKey);
  a.send({ t: 'act', verb: 'fish', target: 'dock-water', seed: 'relay', req: 'q1' });
  const m = await a.next('acted');
  assert.match(m.seed, /^r-/);
  assert.equal(m.req, 'q1');
  const fact = { world: POND, handle: 'fisher', verb: 'fish', seed: m.seed };
  assert.equal((await verifyWitness(m.witness, fact)).ok, true);
  assert.equal((await verifyWitness(m.witness, { ...fact, handle: 'someone' })).ok, false);
  a.ws.close();
});

test('record is demo-only: refused unless the relay was started with demoRecords', async () => {
  const plain = await startRelay({ port: 0 });
  const ws = await new Promise<WebSocket>((ok) => { const w = new WebSocket(`ws://127.0.0.1:${plain.port}`); w.on('open', () => ok(w)); });
  const read = (t: string) => new Promise<any>((ok) => { const h = (d: any) => { const m = JSON.parse(d.toString()); if (m.t === t) { ws.off('message', h); ok(m); } }; ws.on('message', h); });
  ws.send(JSON.stringify({ t: 'join', world: POND, handle: 'p', engine: 'test' }));
  const welcome = await read('welcome');
  assert.equal('records' in welcome.snapshot, false);
  ws.send(JSON.stringify({ t: 'record', record: { kind: 'takeout' } }));
  assert.match((await read('error')).error, /demo-only/);
  ws.close();
  await plain.close();
});
