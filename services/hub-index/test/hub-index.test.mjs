// node --test services/hub-index/test/   (LIVE=1 also reads one real Ronin and one real ICP collection)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classify } from '../ids.mjs';
import { openStore, seed } from '../store.mjs';
import { makeLookup } from '../lookup.mjs';
import { limiter } from '../ratelimit.mjs';
import { makeServer } from '../server.mjs';
import { safeFetch, isPrivate } from '../safefetch.mjs';
import { junk, shape } from '../readers/shape.mjs';

const tmp = () => mkdtempSync(join(tmpdir(), 'hub-index-'));
const HUB = new URL('../../../site/hub/', import.meta.url).pathname;
const cfg = { allowOrigin: '*', trustProxy: true };
async function serve(store, lookup, limits = limiter({ perMinute: 1000, lookupsPerHour: 100 })) {
  const srv = makeServer(store, lookup, limits, cfg);
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${srv.address().port}`;
  return { get: async (p, ip = '1.1.1.1') => { const r = await fetch(base + p, { headers: { 'x-forwarded-for': ip } }); return { status: r.status, cors: r.headers.get('access-control-allow-origin'), body: await r.json() }; }, close: () => srv.close() };
}
// a fake ERC-721 collection: 60 items in 6 designs (type 1..6), or numbered pictures with no data
const fakeReader = (kind) => () => ({
  probe: async () => ({ name: kind === 'pfp' ? 'Faces' : 'Fake Units', total: 60, link: 'https://example.org/c' }),
  read: async (from, n, total) => {
    const items = []; let used = 0;
    for (let i = from; i < Math.min(from + n, total); i++, used++) items.push(kind === 'pfp'
      ? shape({ name: `Face #${i}`, image: `https://pics.example.org/${i}.png` })
      : shape({ name: `Unit ${i % 6}`, image: `https://pics.example.org/u${i % 6}.png`, description: `Tier ${i % 3}`, type_id: i % 6 }));
    return { items, used };
  },
});

test('classify: addresses and ids vs words', () => {
  assert.equal(classify('0xA038c593115f6fcd673f6833e15462b475994879').chain, 'ronin');
  assert.equal(classify('ronin:a038c593115f6fcd673f6833e15462b475994879').address, '0xa038c593115f6fcd673f6833e15462b475994879');
  assert.equal(classify('qp3v2-yyaaa-aaaaj-a63ua-cai').chain, 'icp');
  assert.equal(classify('0x' + 'a'.repeat(64)).chain, 'sui');
  assert.equal(classify('knight').kind, 'words');
});

test('search by name over the seeded lists, with CORS', async () => {
  const store = openStore(tmp()); assert.equal(seed(store, HUB), 2);
  const s = await serve(store, makeLookup(store));
  const r = await s.get('/search?q=knight');
  assert.equal(r.status, 200); assert.equal(r.cors, '*');
  assert.ok(r.body.results.some((x) => x.source === 'goblox' && x.name === "Knight's Torc"));
  assert.ok(r.body.results.some((x) => x.source === 'wildforest' && x.name === 'Knight'));
  assert.equal((await s.get('/source/wildforest?page=1')).body.items.length, 12);
  assert.equal((await s.get('/source/nope')).status, 404);
  assert.equal((await s.get('/index.json')).body.sources.length, 2);
  s.close();
});

test('unknown id: first page right away, marked new, the rest queued and finished gently', async () => {
  const store = openStore(tmp());
  const lookup = makeLookup(store, { readers: { ronin: fakeReader('units') } });
  const s = await serve(store, lookup);
  const q = '0x' + '1'.repeat(40);
  const r = await s.get(`/search?q=${q}`);
  assert.equal(r.body.lookup.ok, true); assert.equal(r.body.lookup.new, true);
  assert.equal(r.body.source.status, 'indexing');
  assert.equal(r.body.items.length, 6, 'one per design (type field), not 20 copies');
  await lookup.work({ pause: 0 });
  const again = await s.get(`/search?q=${q}`);
  assert.equal(again.body.source.status, 'done'); assert.equal(again.body.source.count, 6);
  assert.equal((await s.get('/search?q=unit 3')).body.results[0].name, 'Unit 3');
  s.close();
});

test('profile-picture sets with no game data are skipped, with the reason', async () => {
  const store = openStore(tmp());
  const s = await serve(store, makeLookup(store, { readers: { ronin: fakeReader('pfp') } }));
  const r = await s.get(`/search?q=0x${'2'.repeat(40)}`);
  assert.equal(r.body.lookup.ok, false); assert.match(r.body.lookup.reason, /profile-picture/);
  assert.equal((await s.get('/index.json')).body.sources.length, 0);
  assert.equal(junk([{ name: '', image: '' }, { name: '', image: '' }, { name: 'a', image: 'b' }]), 'no names or pictures');
  s.close();
});

test('rate limits: requests per minute and new lookups per hour, per IP', async () => {
  const store = openStore(tmp());
  const s = await serve(store, makeLookup(store, { readers: { ronin: fakeReader('units') } }), limiter({ perMinute: 3, lookupsPerHour: 1 }));
  assert.equal((await s.get('/health', '9.9.9.9')).status, 200);
  assert.equal((await s.get('/search?q=0x' + '3'.repeat(40), '9.9.9.9')).status, 200);
  assert.equal((await s.get('/search?q=0x' + '4'.repeat(40), '9.9.9.9')).status, 429, 'second new lookup this hour');
  assert.equal((await s.get('/health', '9.9.9.9')).status, 429, 'fourth request this minute');
  assert.equal((await s.get('/health', '8.8.8.8')).status, 200, 'other IPs unaffected');
  s.close();
});

test('outside calls: https only, never private or local addresses', async () => {
  await assert.rejects(safeFetch('http://example.org/x'), /https/);
  await assert.rejects(safeFetch('https://127.0.0.1/x'), /public/);
  await assert.rejects(safeFetch('https://[::1]/x'), /public/);
  for (const ip of ['10.0.0.1', '192.168.1.5', '169.254.169.254', '172.20.0.1', '::1']) assert.ok(isPrivate(ip), ip);
  assert.ok(!isPrivate('104.16.0.1'));
  assert.deepEqual(await (await safeFetch('data:application/json;base64,' + Buffer.from('{"name":"x"}').toString('base64'))).json(), { name: 'x' });
});

test('live: one real Ronin and one real ICP collection', { skip: !process.env.LIVE }, async () => {
  const store = openStore(tmp());
  const s = await serve(store, makeLookup(store));
  const wf = await s.get('/search?q=0xa038c593115f6fcd673f6833e15462b475994879');
  assert.equal(wf.body.lookup.ok, true); assert.ok(wf.body.items.length >= 5); assert.ok(wf.body.items.every((i) => i.image.startsWith('https://')));
  const icp = await s.get('/search?q=qp3v2-yyaaa-aaaaj-a63ua-cai');
  assert.equal(icp.body.lookup.ok, true); assert.ok(icp.body.items.length >= 10);
  const moki = await s.get('/search?q=0x47b5a7c2e4f07772696bbf8c8c32fe2b9eabd550');
  assert.match(moki.body.lookup.reason, /profile-picture/);
  s.close();
});
