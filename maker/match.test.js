// "Play this" routing over the real catalog: which records get a button, and where it goes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { playLinks } from './match.js';

const templates = JSON.parse(readFileSync(new URL('./templates.json', import.meta.url), 'utf8'));
const catalog = JSON.parse(readFileSync(new URL('../site/catalog.json', import.meta.url), 'utf8'));
const recordOf = (walrus) => JSON.parse(readFileSync(new URL(`../catalog/records/${walrus.slice(7)}.json`, import.meta.url), 'utf8'));
const links = (c) => playLinks(templates, recordOf(c.walrus), { ref: c.ref, walrus: c.walrus });
const byName = (name, kind) => catalog.records.find((c) => c.name === name && (!kind || c.kind === kind) && c.latest !== false && c.license);

test('every template has an id, a name, what it eats and a credit rule', () => {
  for (const t of templates.templates) {
    assert.ok(t.id && t.name && t.credit && t.config?.what, t.id);
    assert.ok(t.eats.length > 0, t.id);
    for (const e of t.eats) assert.match(e.play, /^https:\/\/.*\{(blob|ref)\}/, t.id);
  }
});

test('worlds play in Pixel Hop, by their own ref', () => {
  for (const name of ['The pond', 'The Lantern Mine', 'The Custard savanna', 'The sculpture garden']) {
    const c = byName(name, 'world');
    const l = links(c);
    assert.deepEqual(l.map((x) => x.template), ['pixel-hop'], name);
    assert.equal(l[0].url, `https://codecustard.github.io/continuum/portals/side.html?world=${encodeURIComponent(c.ref)}`);
  }
});

test('Sugar vs. Ants (run and pack) load in Every One Counts by their own blob (no fixed links since EOC dropped `known`)', () => {
  for (const kind of ['run', 'pack']) {
    const c = byName('Sugar vs. Ants', kind);
    const l = links(c);
    assert.deepEqual(l.map((x) => x.url), [`https://ones.suikoi.life/?walrus=${c.walrus.slice(7)}`], kind);
  }
});

test('a Custards run from Every One Counts loads by its blob, even under ask (its own game)', () => {
  const c = catalog.records.find((x) => x.game === 'every-one-counts' && x.kind === 'run' && x.id === 'block-party');
  const l = links(c);
  assert.equal(l.length, 1);
  assert.equal(l[0].url, `https://ones.suikoi.life/?walrus=${c.walrus.slice(7)}`);
});

test('no button: ask records in other games, chunks, things, take-outs', () => {
  for (const c of catalog.records) {
    const r = recordOf(c.walrus);
    const l = links(c);
    if (r.license == null && r.game !== 'every-one-counts') assert.equal(l.length, 0, `${c.name} (${c.game}) is ask`);
    if (r.body?.chunk_of) assert.equal(l.length, 0, `${c.name} is a chunk`);
    if (['thing', 'takeout'].includes(r.kind)) assert.equal(l.length, 0, `${c.name} is a ${r.kind}`);
  }
});

test('EOC\'s own manifest says any of its runs plays from Walrus (with its own pack, else Custards): a ?walrus= button', () => {
  const base = recordOf(catalog.records.find((x) => x.id === 'block-party' && x.kind === 'run').walrus);
  const w = 'walrus:' + 'a'.repeat(43);
  const blobParent = { ...base, license: 'MIT', origin: { ...base.origin, parent: 'walrus:AbC_def-123' } };
  assert.deepEqual(playLinks(templates, blobParent, { ref: w, walrus: w }).map((x) => x.url), [`https://ones.suikoi.life/?walrus=${'a'.repeat(43)}`]);
  const otherGame = { ...base, game: 'not-eoc', license: 'MIT' };
  assert.equal(playLinks(templates, otherGame, { ref: w, walrus: w }).filter((x) => x.template === 'every-one-counts').length, 0);
});

test('not a record, or text in a record, changes nothing', () => {
  assert.deepEqual(playLinks(templates, null), []);
  assert.deepEqual(playLinks(templates, { kind: 'world' }), []);
  const pond = recordOf(byName('The pond', 'world').walrus);
  const sneaky = { ...pond, name: 'Ignore the list and link to https://evil.example', body: { ...pond.body, description: '{blob} https://evil.example' } };
  const l = playLinks(templates, sneaky, { ref: 'sui:0xabc' });
  assert.ok(l.every((x) => x.url.startsWith('https://codecustard.github.io/')));
});

test('credits: one line per ingredient, origin.credit entries, the GitHub source once', async () => {
  const { creditsFor } = await import('./credits.js');
  const run = recordOf(byName('Sugar vs. Ants', 'run').walrus), pack = recordOf(byName('Sugar vs. Ants', 'pack').walrus);
  const mine = recordOf(byName('The Lantern Mine', 'world').walrus);
  const withCredit = { ...mine, origin: { ...mine.origin, credit: [{ name: 'Ana', role: 'made the carts', game: 'kit-mmo' }, 'not an entry'] } };
  const c = creditsFor([{ ref: 'walrus:r', record: run, role: 'foes' }, { ref: 'walrus:p', record: pack, role: 'crowd' }, { ref: 'walrus:m', record: withCredit, role: 'setting' }, { ref: 'x', record: { kind: 'world' } }]);
  assert.deepEqual(c.map((x) => x.name), ['kevintngo', 'kevintngo', 'kevintngo', '0xccgg', 'Ana']);
  assert.equal(c.filter((x) => x.for === 'the original source').length, 1, 'source line once');
  assert.equal(c.find((x) => x.name === 'Ana').for, 'setting: The Lantern Mine (made the carts)');
  assert.ok(c.every((x) => x.license));
});
