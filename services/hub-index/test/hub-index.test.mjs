// node --test services/hub-index/test/*.test.mjs   (LIVE=1 also reads one real Ronin and one real ICP collection)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify } from '../ids.mjs';
import { configFrom } from '../config.mjs';
import { memoryStore } from '../store-memory.mjs';
import { makeApp } from '../app.mjs';
import { seedRows, seedSql } from '../seed.mjs';
import { makeFetcher, isPrivate } from '../guard.mjs';
import { junk, shape } from '../readers/shape.mjs';

const HUB = new URL('../../../site/hub/', import.meta.url).pathname;
const seeded = async () => { const s = memoryStore(); for (const { source, items } of seedRows(HUB)) { await s.putSource(source); await s.replaceItems(source.id, items); } return s; };
const client = (app) => async (p, ip = '1.1.1.1') => { const r = await app.handle(new Request('http://x' + p), ip); return { status: r.status, cors: r.headers.get('access-control-allow-origin'), body: await r.json() }; };
// a fake ERC-721 collection: 60 items in 6 designs (type 1..6), or numbered pictures with no data
const fake = (kind, calls = { n: 0 }) => ({ ronin: () => ({
  probe: async () => { calls.n++; return { name: kind === 'pfp' ? 'Faces' : 'Fake Units', total: 60, enumerable: true, link: 'https://example.org/c' }; },
  read: async (from, n, { total }) => {
    calls.n += 2; const items = []; let used = 0;
    for (let i = from; i < Math.min(from + n, total); i++, used++) items.push(kind === 'pfp'
      ? shape({ name: `Face #${i}`, image: `https://pics.example.org/${i}.png` }, i)
      : shape({ name: `Unit ${i % 6}`, image: `https://pics.example.org/u${i % 6}.png`, description: `Tier ${i % 3}`, type_id: i % 6 }, i));
    return { items, used };
  },
}) });

test('classify: addresses and ids vs words', () => {
  assert.equal(classify('0xA038c593115f6fcd673f6833e15462b475994879').chain, 'ronin');
  assert.equal(classify('qp3v2-yyaaa-aaaaj-a63ua-cai').chain, 'icp');
  assert.equal(classify('0x' + 'a'.repeat(64)).chain, 'sui');
  assert.equal(classify('knight').kind, 'words');
});

test('search by name over the seeded lists, with CORS', async () => {
  const get = client(makeApp({ store: await seeded(), cfg: configFrom() }));
  const r = await get('/search?q=knight');
  assert.equal(r.status, 200); assert.equal(r.cors, '*');
  assert.ok(r.body.results.some((x) => x.source === 'goblox' && x.name === "Knight's Torc"));
  assert.ok(r.body.results.some((x) => x.source === 'wildforest' && x.name === 'Knight' && /^\d+$/.test(x.id)));
  assert.equal((await get('/source/wildforest?page=1')).body.items.length, 12);
  assert.equal((await get('/source/nope')).status, 404);
  assert.deepEqual((await get('/index.json')).body.sources.map((s) => s.id), ['goblox', 'wildforest']);
  assert.match(seedSql(seedRows(HUB)), /INSERT OR IGNORE INTO items/);
});

test('unknown id: first page right away, marked new, the rest read by cron, one per design', async () => {
  const store = memoryStore(); const calls = { n: 0 };
  const app = makeApp({ store, cfg: configFrom({ FIRST_PAGE: '15' }), readers: fake('units', calls) });
  const get = client(app);
  const q = '0x' + '1'.repeat(40);
  const r = await get(`/search?q=${q}`);
  assert.equal(r.body.lookup.ok, true); assert.equal(r.body.lookup.new, true);
  assert.equal(r.body.source.status, 'indexing');
  assert.equal(r.body.items.length, 6, 'one per design (type field), not 15 copies');
  await app.cron();
  const again = await get(`/search?q=${q}`);
  assert.equal(again.body.source.status, 'done'); assert.equal(again.body.source.count, 6);
  assert.equal((await get('/search?q=unit 3')).body.results[0].name, 'Unit 3');
});

test('profile-picture sets with no game data are skipped, with the reason', async () => {
  const get = client(makeApp({ store: memoryStore(), cfg: configFrom(), readers: fake('pfp') }));
  const r = await get(`/search?q=0x${'2'.repeat(40)}`);
  assert.equal(r.body.lookup.ok, false); assert.match(r.body.lookup.reason, /profile-picture/);
  assert.equal((await get('/index.json')).body.sources.length, 0);
  assert.equal(junk([{ name: '', image: '' }, { name: '', image: '' }, { name: 'a', image: 'b' }]), 'no names or pictures');
});

test('rate limits: requests per minute and new lookups per hour, per IP; new collections per day', async () => {
  const get = client(makeApp({ store: memoryStore(), cfg: configFrom({ RATE_PER_MINUTE: '3', LOOKUPS_PER_HOUR: '1' }), readers: fake('units') }));
  assert.equal((await get('/health', '9.9.9.9')).status, 200);
  assert.equal((await get('/search?q=0x' + '3'.repeat(40), '9.9.9.9')).status, 200);
  assert.equal((await get('/search?q=0x' + '4'.repeat(40), '9.9.9.9')).status, 429, 'second new lookup this hour');
  assert.equal((await get('/health', '9.9.9.9')).status, 429, 'fourth request this minute');
  assert.equal((await get('/health', '8.8.8.8')).status, 200, 'other IPs unaffected');
  const day = client(makeApp({ store: memoryStore(), cfg: configFrom({ NEW_SOURCES_PER_DAY: '1' }), readers: fake('units') }));
  await day('/search?q=0x' + '5'.repeat(40), 'a');
  assert.match((await day('/search?q=0x' + '6'.repeat(40), 'b')).body.lookup.reason, /too many new collections/);
});

test('outside calls: https only, never local or private, and a budget per request', async () => {
  const f = makeFetcher({ budget: 1 });
  await assert.rejects(f('http://example.org/x'), /https/);
  await assert.rejects(f('https://127.0.0.1/x'), /public/);
  await assert.rejects(f('https://[::1]/x'), /public/);
  await assert.rejects(f('https://localhost/x'), /public/);
  await assert.rejects(f('https://metadata.internal/x'), /public/);
  await assert.rejects(makeFetcher({ budget: 1, resolve: async () => ['10.0.0.5'] })('https://sneaky.example.org/'), /public/);
  for (const ip of ['10.0.0.1', '192.168.1.5', '169.254.169.254', '172.20.0.1', '::1']) assert.ok(isPrivate(ip), ip);
  assert.deepEqual(await (await f('data:application/json;base64,' + btoa('{"name":"x"}'))).json(), { name: 'x' });
  const g = makeFetcher({ budget: 0 });
  await assert.rejects(g('https://example.org/'), /out of outside calls/);
});

test('live: one real Ronin and one real ICP collection', { skip: !process.env.LIVE }, async () => {
  const get = client(makeApp({ store: memoryStore(), cfg: configFrom(process.env) }));
  const wf = await get('/search?q=0xa038c593115f6fcd673f6833e15462b475994879');
  assert.equal(wf.body.lookup.ok, true, JSON.stringify(wf.body)); assert.ok(wf.body.items.length >= 5);
  const icp = await get('/search?q=qp3v2-yyaaa-aaaaj-a63ua-cai');
  assert.equal(icp.body.lookup.ok, true, JSON.stringify(icp.body)); assert.ok(icp.body.items.length >= 10);
  const moki = await get('/search?q=0x47b5a7c2e4f07772696bbf8c8c32fe2b9eabd550');
  assert.match(moki.body.lookup.reason, /profile-picture/);
});

test('a person opening the bare address lands on the Hub; API stays JSON', async () => {
  const app = makeApp({ store: memoryStore(), cfg: configFrom() });
  const r = await app.handle(new Request('http://x/', { headers: { accept: 'text/html,application/xhtml+xml' } }), '1');
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), 'https://codecustard.github.io/continuum/hub/#outside');
  assert.equal((await app.handle(new Request('http://x/'), '1')).status, 404);
  assert.equal((await app.handle(new Request('http://x/nope', { headers: { accept: 'text/html' } }), '1')).status, 404);
  assert.equal((await app.handle(new Request('http://x/health', { method: 'HEAD' }), '1')).status, 200);
  await app.cron();
  const h = await (await app.handle(new Request('http://x/health'), '1')).json();
  assert.ok(h.cron?.at, 'the last cron run shows on /health');
});
