// Feeds end to end, offline: a publisher folder with a feed, registered in a temporary feeds.json, pulled and built.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { writeFeed } from '../packages/world/bin/write-feed.ts';

const R = new URL('..', import.meta.url).pathname;
const thing = (id: string, game = 'feed-game', extra: any = {}) => ({
  schema: 'continuum.content/0', game, kind: 'thing', id, name: `Beast ${id}`, published: '2026-12-11T00:00:00Z', license: 'CC0-1.0',
  origin: { author: 'ana', parent: null, game },
  body: { vocab: 'continuum.vocab/0', rating: 'everyone', thing: { id: 'thing', is: 'feed-game/beast', like: 'creature', name: `Beast ${id}`, description: 'A beast.', ...extra } },
});

test('a registered feed is pulled, validated, snapshotted and listed; changes and breakage are handled', () => {
  const d = mkdtempSync(join(tmpdir(), 'feeds-'));
  const pub = join(d, 'pub');
  for (const id of ['a', 'b']) { mkdirSync(join(pub, id), { recursive: true }); writeFileSync(join(pub, id, 'record.json'), JSON.stringify(thing(id))); }
  mkdirSync(join(pub, 'bad')); writeFileSync(join(pub, 'bad', 'record.json'), JSON.stringify(thing('bad', 'feed-game', { is: 'Not A Word' })));
  writeFeed(pub, { publisher: 'Ana', game: 'feed-game' });
  writeFileSync(join(d, 'feeds.json'), JSON.stringify({ feeds: [{ id: 'ana', url: `file://${pub}/feed.json`, publisher: 'Ana', game: 'feed-game' }] }));
  writeFileSync(join(d, 'publishers.json'), JSON.stringify({ games: { 'feed-game': { publisher: 'Ana', sui: [] } } }));
  const env = { ...process.env, CATALOG_FEEDS: join(d, 'feeds.json'), CATALOG_FEEDS_DIR: join(d, 'state'), CATALOG_ALLOW_LOCAL: '1', CATALOG_OUT: join(d, 'catalog.json'), CATALOG_PUBLISHERS: join(d, 'publishers.json') };
  const pull = () => execFileSync('node', [`${R}catalog/pull.ts`], { env, encoding: 'utf8' });
  const build = () => { execFileSync('node', [`${R}catalog/build.ts`], { env, encoding: 'utf8', stdio: 'pipe' }); return JSON.parse(readFileSync(join(d, 'catalog.json'), 'utf8')).records.filter((r: any) => r.feed === 'ana'); };

  assert.match(pull(), /ana: 2\/3 records kept, 1 skipped/);
  let got = build();
  assert.deepEqual(got.map((r: any) => r.id).sort(), ['a', 'b']);
  assert.ok(got.every((r: any) => r.publisher === 'Ana' && r.reuse === 'free' && r.url.startsWith('file://') && /^sha256-/.test(r.hash) && r.words.includes('creature')));
  assert.ok(!got.some((r: any) => r.changed_in_place));

  // a record changed behind its URL: a new hash, shown as changed in place
  writeFileSync(join(pub, 'a', 'record.json'), JSON.stringify(thing('a', 'feed-game', { description: 'A bigger beast.' })));
  writeFeed(pub, { publisher: 'Ana', game: 'feed-game' });
  assert.match(pull(), /1 changed in place/);
  got = build();
  const a = got.find((r: any) => r.id === 'a');
  assert.equal(a.summary, 'A bigger beast.');
  assert.equal(a.changed_in_place, true);
  assert.match(a.previous_hash, /^sha256-/);

  // a record of another game in the feed is skipped; a broken feed keeps the last good state
  mkdirSync(join(pub, 'other')); writeFileSync(join(pub, 'other', 'record.json'), JSON.stringify(thing('other', 'not-mine')));
  writeFeed(pub, { publisher: 'Ana', game: 'feed-game' }); // write-feed itself leaves it out
  writeFileSync(join(pub, 'feed.json'), '{ not json');
  assert.match(pull(), /FAIL ana: .*feed/);
  assert.equal(build().length, 2);
  assert.ok(existsSync(join(d, 'state', 'ana', 'state.json')));
});

test('a feed whose publisher publishers.json doesn\'t list for its game is not pulled', () => {
  const d = mkdtempSync(join(tmpdir(), 'feeds-'));
  const pub = join(d, 'pub');
  mkdirSync(join(pub, 'a'), { recursive: true }); writeFileSync(join(pub, 'a', 'record.json'), JSON.stringify(thing('a')));
  writeFeed(pub, { publisher: 'Mallory', game: 'feed-game' });
  writeFileSync(join(d, 'feeds.json'), JSON.stringify({ feeds: [{ id: 'mal', url: `file://${pub}/feed.json`, publisher: 'Mallory', game: 'feed-game' }] }));
  writeFileSync(join(d, 'publishers.json'), JSON.stringify({ games: { 'feed-game': { publisher: 'Ana', sui: [] } } }));
  const env = { ...process.env, CATALOG_FEEDS: join(d, 'feeds.json'), CATALOG_FEEDS_DIR: join(d, 'state'), CATALOG_ALLOW_LOCAL: '1', CATALOG_OUT: join(d, 'catalog.json'), CATALOG_PUBLISHERS: join(d, 'publishers.json') };
  assert.match(execFileSync('node', [`${R}catalog/pull.ts`], { env, encoding: 'utf8' }), /FAIL mal: .*registration: publisher "Mallory" isn't the one/);
  // a feed that names another publisher than its registration is refused too
  writeFeed(pub, { publisher: 'Ana', game: 'feed-game' });
  writeFileSync(join(d, 'feeds.json'), JSON.stringify({ feeds: [{ id: 'ana', url: `file://${pub}/feed.json`, publisher: 'Ana', game: 'feed-game' }] }));
  writeFeed(pub, { publisher: 'Someone Else', game: 'feed-game' });
  assert.match(execFileSync('node', [`${R}catalog/pull.ts`], { env, encoding: 'utf8' }), /FAIL ana: .*feed says publisher "Someone Else"/);
});

test('pinned refs (draft 0015): supersedes with a matching #sha256- supersedes; a wrong one does not, and says so', () => {
  const d = mkdtempSync(join(tmpdir(), 'feeds-'));
  const pub = join(d, 'pub');
  mkdirSync(join(pub, 'v1'), { recursive: true }); mkdirSync(join(pub, 'v2'));
  const v1 = JSON.stringify(thing('wolf'));
  writeFileSync(join(pub, 'v1', 'record.json'), v1);
  const sha = 'sha256-' + createHash('sha256').update(v1).digest('base64url');
  const v1url = `file://${pub}/v1/record.json`;
  const write = (pin: string) => {
    writeFileSync(join(pub, 'v2', 'record.json'), JSON.stringify({ ...thing('wolf'), published: '2026-12-12T00:00:00Z', origin: { author: 'ana', parent: `${v1url}#${pin}`, supersedes: `${v1url}#${pin}`, game: 'feed-game' } }));
    writeFeed(pub, { publisher: 'Ana', game: 'feed-game' });
  };
  writeFileSync(join(d, 'feeds.json'), JSON.stringify({ feeds: [{ id: 'ana', url: `file://${pub}/feed.json`, publisher: 'Ana', game: 'feed-game' }] }));
  writeFileSync(join(d, 'publishers.json'), JSON.stringify({ games: { 'feed-game': { publisher: 'Ana', sui: [] } } }));
  const env = { ...process.env, CATALOG_FEEDS: join(d, 'feeds.json'), CATALOG_FEEDS_DIR: join(d, 'state'), CATALOG_ALLOW_LOCAL: '1', CATALOG_OUT: join(d, 'catalog.json'), CATALOG_PUBLISHERS: join(d, 'publishers.json') };
  const run = () => { execFileSync('node', [`${R}catalog/pull.ts`], { env, encoding: 'utf8' }); execFileSync('node', [`${R}catalog/build.ts`], { env, stdio: 'pipe' }); const rs = JSON.parse(readFileSync(join(d, 'catalog.json'), 'utf8')).records.filter((r: any) => r.feed === 'ana'); return { old: rs.find((r: any) => r.url === v1url), neu: rs.find((r: any) => r.url !== v1url) }; };
  write(sha);
  let { old, neu } = run();
  assert.equal(old.latest, false); assert.equal(neu.supersedes_pin, 'ok'); assert.equal(neu.parent_pin, 'ok');
  write('sha256-' + 'B'.repeat(43));
  ({ old, neu } = run());
  assert.equal(old.latest, true); assert.equal(neu.supersedes_pin, 'mismatch'); assert.equal(neu.parent_pin, 'mismatch');
});
