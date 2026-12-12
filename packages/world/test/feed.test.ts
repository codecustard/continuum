import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { checkFeed, checkRegistration, checkPublisher } from '../src/feed.ts';
import { writeFeed } from '../bin/write-feed.ts';

const base = { feed: 'continuum.feed/0', publisher: 'Ana', game: 'ana-game' };
const BLOB = 'ZSPuTDL3epOq1FcIQpGLu-H2o66hjh_iTd_PUMCl5ac';
const H = 'sha256-' + 'A'.repeat(43);

test('checkFeed resolves relative urls against the feed, keeps walrus and sui refs', () => {
  const c = checkFeed({ ...base, records: [{ url: 'mobs/a.json', hash: H }, { url: 'https://other.example/b.json', hash: H }, { walrus: BLOB }, { ref: 'sui:0xabc' }] }, 'https://ana.example/feed/feed.json');
  assert.equal(c.ok, true);
  assert.deepEqual(c.sources.map((s) => s.source), ['https://ana.example/feed/mobs/a.json', 'https://other.example/b.json', `walrus:${BLOB}`, 'sui:0xabc']);
  assert.deepEqual(c.skipped, []);
});

test('checkFeed skips bad entries and refuses a bad feed', () => {
  const c = checkFeed({ ...base, records: [{ url: 'http://ana.example/a.json', hash: H }, { url: 'a.json', walrus: BLOB }, { walrus: 'short' }, { url: 'a.json', hash: 'md5-x' }, { url: 'b.json', hash: H }, { url: 'b.json', hash: H }, { url: 'https://u:p@ana.example/c.json', hash: H }, { url: 'd.json' }] }, 'https://ana.example/feed.json');
  assert.equal(c.ok, true);
  assert.deepEqual(c.sources.map((s) => s.source), ['https://ana.example/b.json']);
  assert.deepEqual(c.skipped.map((s) => s.entry), [0, 1, 2, 3, 5, 6, 7]);
  assert.match(c.skipped[6].why, /needs its hash/); // what is behind a URL can change: the hash pins it
  assert.equal(checkFeed({ ...base, feed: 'x' }, 'https://a.example/f.json').ok, false);
  assert.equal(checkFeed({ ...base, game: 'Not A Slug', records: [] }, 'https://a.example/f.json').ok, false);
  assert.equal(checkFeed({ ...base, records: Array.from({ length: 501 }, (_, i) => ({ url: `${i}.json` })) }, 'https://a.example/f.json').ok, false);
  // local files and http://localhost only for local tests
  assert.equal(checkFeed({ ...base, records: [{ url: 'a.json', hash: H }] }, 'file:///tmp/f/feed.json').sources.length, 0);
  assert.equal(checkFeed({ ...base, records: [{ url: 'a.json', hash: H }] }, 'file:///tmp/f/feed.json', { allowLocal: true }).sources[0].source, 'file:///tmp/f/a.json');
});

test('writeFeed lists the folder\'s own records with sha256, skips other games, ignores other json', () => {
  const d = mkdtempSync(join(tmpdir(), 'feed-'));
  mkdirSync(join(d, 'mob-a'));
  const rec = JSON.stringify({ schema: 'continuum.content/0', game: 'ana-game', kind: 'thing', id: 'a' });
  writeFileSync(join(d, 'mob-a', 'record.json'), rec);
  writeFileSync(join(d, 'other.json'), JSON.stringify({ schema: 'continuum.content/0', game: 'not-mine' }));
  writeFileSync(join(d, 'notes.json'), '{"just":"notes"}');
  const r = writeFeed(d, { publisher: 'Ana', game: 'ana-game' });
  assert.equal(r.records, 1);
  assert.equal(r.skipped.length, 1);
  const text = readFileSync(join(d, 'feed.json'), 'utf8');
  assert.equal(text, JSON.stringify(JSON.parse(text)) + '\n'); // compact: the Godot, C++ and C# writers write the same bytes
  const feed = JSON.parse(text);
  assert.deepEqual(feed, { ...base, records: [{ url: 'mob-a/record.json', hash: 'sha256-' + createHash('sha256').update(rec).digest('base64url') }] });
  assert.equal(checkFeed(feed, `file://${d}/feed.json`, { allowLocal: true }).sources[0].hash, feed.records[0].hash);
});

test('checkFeed skips urls with characters refs may not use (a feed url can never become a shell command)', async () => {
  const { checkRegistration } = await import('../src/feed.ts');
  const hostile = ['x/$(touch$IFS/tmp/pwn|sh)/r.json', 'a b.json', "a'.json", 'a;rm.json', 'a%24.json', 'a?x=1.json', 'a&b.json', 'https://e.example/`id`.json'];
  const c = checkFeed({ ...base, records: [...hostile.map((url) => ({ url, hash: H })), { url: 'ok/a-b_c.json', hash: H }] }, 'https://ana.example/feed.json');
  assert.deepEqual(c.sources.map((s) => s.source), ['https://ana.example/ok/a-b_c.json']);
  assert.ok(c.skipped.every((s) => /characters refs may not use/.test(s.why)));
  assert.deepEqual(checkRegistration({ id: 'ana', url: 'https://ana.example/feed.json', publisher: 'Ana', game: 'ana-game' }), []);
  assert.ok(checkRegistration({ id: 'ana', url: 'https://ana.example/$(id).json', publisher: 'Ana', game: 'ana-game' }).length);
  assert.ok(checkRegistration({ id: 'ana', url: 'http://ana.example/feed.json', publisher: 'Ana', game: 'ana-game' }).length);
});

test('one publisher list: a feed registration must name a game publishers.json lists, with its publisher', () => {
  const pubs = { games: { 'ana-game': { publisher: 'Ana' } } };
  const reg = { id: 'ana', url: 'https://ana.example/feed.json', publisher: 'Ana', game: 'ana-game' };
  assert.deepEqual(checkRegistration(reg, pubs), []);
  assert.match(checkRegistration({ ...reg, publisher: 'Mallory' }, pubs).join(), /isn't the one catalog\/publishers.json lists/);
  assert.match(checkRegistration({ ...reg, game: 'other-game' }, pubs).join(), /isn't in catalog\/publishers.json/);
  assert.match(checkPublisher({ ...reg, game: 'constructor' }, pubs).join(), /isn't in/); // no prototype names
  assert.deepEqual(checkRegistration({ ...reg, publisher: 'Mallory' }), []); // format only without the list
});
