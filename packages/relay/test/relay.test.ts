// Headless: two clients (a "2D" and a "3D" engine) join the pond and see each other at the dock.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { startRelay, type Relay } from '../src/relay.ts';

let relay: Relay;
before(async () => { relay = await startRelay({ port: 0 }); });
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
