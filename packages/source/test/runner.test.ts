// No network: every test passes its own fetch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runSource, checkSource, catalogFor, fill } from '../src/runner.ts';

const ex = (f: string) => JSON.parse(readFileSync(new URL(`../../../examples/sources/${f}`, import.meta.url), 'utf8'));
const source = ex('lantern-shop.source.json');
const data = ex('lantern-shop.data.json');
const fetchFrom = (pages: Record<string, unknown>) => async (url: string) => {
  const hit = Object.entries(pages).find(([k]) => url.startsWith(k));
  return { ok: !!hit, status: hit ? 200 : 404, json: async () => structuredClone(hit![1]) };
};
const now = '2026-12-13T00:00:00Z';

test('the example mapping makes valid records, by feed, with credit and a source link', async () => {
  assert.deepEqual(checkSource(source), []);
  const r = await runSource(source, { fetch: fetchFrom({ 'https://raw.githubusercontent.com/': data }), now });
  assert.deepEqual(r.invalid, []);
  assert.deepEqual(r.counts, { lights: 2, supplies: 2, fixtures: 1 }); // copy-from row left out by where "!"
  const lamp = r.records.find((x) => x.record.id === 'paper-lantern')!.record;
  assert.equal(lamp.body.thing.like, 'light');
  assert.equal(lamp.body.thing.is, 'lantern-shop/light');
  assert.equal(lamp.body.thing.description, 'A light from the Lantern Shop. Weighs 120 g. Folds flat.');
  assert.deepEqual(lamp.body.thing.components['lantern-shop/stats'], { weight_g: 120, price: 4 });
  assert.equal(lamp.origin.credit.at(-1).role, 'source');
  assert.equal(lamp.published, now);
  const cat = catalogFor(source, r, (feed, rec) => `https://example.test/${feed}/${rec.id}.json`);
  assert.equal(cat.records.length, 5);
  assert.equal(cat.records[0].reuse, 'free');
});

test('paging stops at the total, and joins add another list by key with optional detail', async () => {
  const types = Array.from({ length: 5 }, (_, i) => ({ id: i + 1, name: `T${i + 1}` }));
  const pages: Record<string, unknown> = {};
  for (let off = 0; off < 5; off += 2) pages[`https://api.test/types?limit=2&offset=${off}`] = { data: types.slice(off, off + 2), meta: { total: 5 } };
  pages['https://api.test/extra?limit=10&offset=0'] = { data: [{ id: 3, cls: 'big' }] };
  pages['https://api.test/extra/3'] = { speed: 9 };
  const s = { ...source, things: [{ id: 'types', fetch: { url: 'https://api.test/types', items: 'data', page: { size: 2, total: 'meta.total' } },
    join: [{ as: 'x', fetch: { url: 'https://api.test/extra', items: 'data', page: { size: 10 } }, detail: 'https://api.test/extra/{id}' }],
    id_from: 't-{id}', name: '$name', is: 'lantern-shop/t', like: 'item', description: { cases: [{ when: 'x', value: '{x.cls} {x.speed}' }, { value: 'plain' }] } }] };
  let calls = 0;
  const f = fetchFrom(pages);
  const r = await runSource(s, { fetch: async (u: string) => { calls++; return f(u); }, now });
  assert.equal(r.records.length, 5);
  assert.equal(r.records.find((x) => x.record.id === 't-3')!.record.body.thing.description, 'big 9');
  assert.equal(r.records.find((x) => x.record.id === 't-1')!.record.body.thing.description, 'plain');
  assert.equal(calls, 3 + 1 + 1);
});

test('bad mappings are refused before any fetch', () => {
  const long = { ...source, credit: [{ name: 'x'.repeat(121), role: 'game data' }] };
  assert.match(checkSource(long).join(';'), /credit\[0\]\.name: 1–120/);
  assert.match(checkSource({ ...source, license: 'not a license!' }).join(';'), /license/);
  const http = { ...source, things: [{ ...source.things[0], fetch: { url: 'http://x.test/a.json' } }] };
  assert.match(checkSource(http).join(';'), /https/);
  assert.match(checkSource({ ...source, things: [], hooks: [] }).join(';'), /nothing to read/);
});

test('ids and feeds that could escape a folder are left out, not written', async () => {
  const evil = { items: [{ key: '../../etc', label: 'Bad', kind: 'light', weight: '1 g' }, { key: 'ok', label: 'Good', kind: '..', weight: '1 g' }] };
  const s = { ...source, things: [{ ...source.things[0], id_from: '$key', feed: '$kind', where: undefined }] };
  const r = await runSource(s, { fetch: fetchFrom({ 'https://raw.githubusercontent.com/': evil }), now });
  assert.equal(r.records.length, 0);
  assert.equal(r.invalid.length, 2);
});

test('templates: filters, value maps, cases, raw values', () => {
  const row = { a: { b: ' Big Rock ' }, w: '2227 g', n: 1234567.891, c: 'Ore', m: { x: 1 } };
  assert.equal(fill('{a.b|trim|slug}', row), 'big-rock');
  assert.equal(fill('{w|number} {w|unit}', row), '2227 g');
  assert.equal(fill('{n|round|grouped}', row), '1,234,568');
  assert.equal(fill('{missing|default:none}', row), 'none');
  assert.equal(fill({ from: 'c', map: { Ore: 'rock' }, default: 'item' }, row), 'rock');
  assert.deepEqual(fill('$m', row), { x: 1 });
  assert.equal(fill({ cases: [{ when: 'zzz', value: 'no' }, { value: 'yes' }] }, row), 'yes');
});
