import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readPortal, returnUrl, exitUrl, loadCarry, safeColor } from '../src/index.ts';

const fixture = (p: string) => readFileSync(new URL(`../../world/fixtures/${p}`, import.meta.url));
const BLOB = 'QeBpfDpYTqemWheTj9qd7RhZ57sc_Ugu7R8ORottwXY';
const fakeFetch = (pages: Record<string, { status?: number; body: Uint8Array | string }>) => async (url: string) => {
  const p = pages[url];
  const body = p ? (typeof p.body === 'string' ? new TextEncoder().encode(p.body) : p.body) : new Uint8Array();
  return { ok: !!p && (p.status ?? 200) < 300, status: p ? p.status ?? 200 : 404, arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) };
};
const AGG = 'https://aggregator.walrus-testnet.walrus.space/v1/blobs/';

test('reads the Vibe Jam parameters unchanged', () => {
  const s = readPortal('?portal=true&ref=https://a.example/game?x=1&username=pip&color=red&speed=5&hp=80&team=blue&rotation_y=1.5&speed_x=2');
  assert.equal(s.portal, true);
  assert.equal(s.ref, 'https://a.example/game?x=1');
  assert.equal(s.username, 'pip');
  assert.equal(s.color, 'red');
  assert.equal(s.speed, 5);
  assert.equal(s.hp, 80);
  assert.equal(s.team, 'blue');
  assert.equal(s.rotation_y, 1.5);
  assert.equal(s.speed_x, 2);
});

test('hostile parameters are dropped or clamped', () => {
  const huge = 'x'.repeat(10_000);
  const s = readPortal(new URLSearchParams({
    portal: 'true', ref: 'javascript:alert(1)', username: `<b>${huge}</b>\u0000\u202e`, color: 'url(evil)', speed: '1e9', hp: '-5',
    avatar_url: 'http://insecure.example/a.png', rotation_x: 'NaN', carry: 'walrus:../../etc', team: '\u0007',
  }));
  assert.equal(s.ref, undefined);
  assert.equal(s.username!.length, 32);
  assert.ok(!/[\u0000\u202e]/.test(s.username!));
  assert.equal(s.color, undefined);
  assert.equal(s.speed, 100);
  assert.equal(s.hp, 1);
  assert.equal(s.avatar_url, undefined); // https only
  assert.equal(s.rotation_x, undefined);
  assert.equal(s.carry, undefined);
  assert.equal(s.team, undefined);
  for (const bad of ['data:text/html,hi', 'https://user:pw@a.example/', `https://a.example/${huge}`, 'file:///etc/passwd', '//a.example']) assert.equal(readPortal(new URLSearchParams({ ref: bad })).ref, undefined, bad);
  for (const bad of ['icp:abc', 'walrus:short', 'https://a.example/r.json?x=1', 'walrus:' + BLOB + ' ; rm', 'sui:0xZZ']) assert.equal(readPortal(new URLSearchParams({ carry: bad })).carry, undefined, bad);
  assert.equal(safeColor('FF8800'), '#ff8800');
  assert.equal(safeColor('#f80'), '#ff8800');
});

test('unknown parameters ride along, capped, and come back on return', () => {
  const q = new URLSearchParams({ portal: 'true', ref: 'https://a.example/', mood: 'happy', 'bad key': 'x' });
  for (let i = 0; i < 40; i++) q.set(`k${i}`, 'v');
  const s = readPortal(q);
  assert.equal(s.extra.mood, 'happy');
  assert.equal(s.extra['bad key'], undefined);
  assert.equal(Object.keys(s.extra).length, 16);
});

test('round trip: exit, arrive, return with every parameter and ref pointing back', () => {
  const out = exitUrl('https://b.example/play', { username: 'pip', color: '#ff8800', speed: 4, carry: `walrus:${BLOB}`, extra: { mood: 'happy' } }, 'https://a.example/pond');
  const u = new URL(out);
  assert.equal(u.origin + u.pathname, 'https://b.example/play');
  const s = readPortal(u.search);
  assert.deepEqual([s.portal, s.ref, s.username, s.color, s.speed, s.carry, s.extra.mood], [true, 'https://a.example/pond', 'pip', '#ff8800', 4, `walrus:${BLOB}`, 'happy']);
  const back = new URL(returnUrl(s, 'https://b.example/play')!);
  assert.equal(back.origin + back.pathname, 'https://a.example/pond');
  const s2 = readPortal(back.search);
  assert.deepEqual([s2.portal, s2.ref, s2.username, s2.color, s2.speed, s2.carry, s2.extra.mood], [true, 'https://b.example/play', 'pip', '#ff8800', 4, `walrus:${BLOB}`, 'happy']);
  assert.equal(returnUrl(readPortal('?username=pip'), 'https://b.example/'), null); // not via a portal: no way back
  assert.throws(() => exitUrl('javascript:alert(1)'));
});

test('loadCarry: a valid record comes with its credit; an invalid, oversized or mismatched one is refused', async () => {
  const pond = fixture('pond.world.json');
  const ok = await loadCarry(`walrus:${BLOB}`, { fetch: fakeFetch({ [AGG + BLOB]: { body: pond } }) });
  assert.equal(ok.ok, true);
  if (ok.ok) { assert.equal(ok.record.kind, 'world'); assert.equal(typeof ok.credit.author, 'string'); }

  const bad = JSON.parse(pond.toString()); delete bad.body.places;
  const r1 = await loadCarry(`walrus:${BLOB}`, { fetch: fakeFetch({ [AGG + BLOB]: { body: JSON.stringify(bad) } }) });
  assert.equal(r1.ok, false);
  assert.match((r1 as any).error, /not a valid record/);

  const r2 = await loadCarry(`walrus:${BLOB}`, { fetch: fakeFetch({ [AGG + BLOB]: { body: 'x'.repeat(600 * 1024) } }) });
  assert.equal(r2.ok, false);
  const r3 = await loadCarry(`walrus:${BLOB}#sha256-${'A'.repeat(43)}`, { fetch: fakeFetch({ [AGG + BLOB]: { body: pond } }) });
  assert.match((r3 as any).error, /pin/);
  const r4 = await loadCarry('javascript:alert(1)', { fetch: fakeFetch({}) });
  assert.equal(r4.ok, false);
  const r5 = await loadCarry(`walrus:${BLOB}`, { fetch: fakeFetch({}) });
  assert.match((r5 as any).error, /HTTP 404/);
  const r6 = await loadCarry(`walrus:${BLOB}`, { fetch: fakeFetch({ [AGG + BLOB]: { body: 'not json' } }) });
  assert.match((r6 as any).error, /not JSON/);
});

test('loadCarry: a matching pin passes', async () => {
  const pond = fixture('pond.world.json');
  const { createHash } = await import('node:crypto');
  const pin = 'sha256-' + createHash('sha256').update(pond).digest('base64url');
  const r = await loadCarry(`walrus:${BLOB}#${pin}`, { fetch: fakeFetch({ [AGG + BLOB]: { body: pond } }) });
  assert.equal(r.ok, true);
});

test('pass: kept if it looks like base64url, never sent back on return', () => {
  const s = readPortal('?portal=true&ref=https://a.example/&pass=eyJ2IjoiY29udGludXVtLnBhc3MvMCJ9');
  assert.equal(s.pass, 'eyJ2IjoiY29udGludXVtLnBhc3MvMCJ9');
  assert.equal(new URL(returnUrl(s, 'https://b.example/')!).searchParams.get('pass'), null);
  assert.equal(readPortal('?pass=' + 'a'.repeat(2000)).pass, undefined);
  assert.equal(readPortal('?pass=<script>').pass, undefined);
  assert.equal(new URL(exitUrl('https://b.example/', { pass: 'abc_-' })).searchParams.get('pass'), 'abc_-');
});
