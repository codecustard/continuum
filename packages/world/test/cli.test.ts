import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BIN = new URL('../bin/validate.ts', import.meta.url).pathname;
const dir = mkdtempSync(join(tmpdir(), 'cli-'));
const run = (rec: unknown) => {
  const f = join(dir, `r${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(f, JSON.stringify(rec));
  return spawnSync(process.execPath, [BIN, f], { encoding: 'utf8' });
};
const envelope = (kind: string, extra: object = {}) => ({
  schema: 'continuum.content/0', game: 'some-game', kind, id: 'x', name: 'X', published: '2026-12-03T12:00:00Z',
  origin: { author: 'p-aaaaaaaaaaaa', parent: null, game: 'some-game' }, body: { anything: true }, ...extra,
});

test('validate CLI: a pack or run is checked by its envelope, not as a world', () => {
  for (const kind of ['pack', 'run']) {
    const r = run(envelope(kind, { license: 'MIT', assets: { 'art/a.webp': 'A'.repeat(43) } }));
    assert.equal(r.status, 0, r.stdout);
    assert.match(r.stdout, /^ok .*envelope only/);
  }
});

test('validate CLI: envelope errors still fail a pack', () => {
  const r = run(envelope('pack', { assets: { '/api/asset?id=a': 'A'.repeat(43) } }));
  assert.equal(r.status, 1);
  assert.match(r.stdout, /FAIL[\s\S]*file name must be/);
});

test('validate CLI: a record without a kind is still checked as a world', () => {
  const r = run({ ...envelope('world'), kind: undefined });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /FAIL/);
});

test('validate CLI: a feed is checked with its hashes; a config against the manifest next to it', async () => {
  const { mkdirSync, writeFileSync: w } = await import('node:fs');
  const { createHash } = await import('node:crypto');
  const d = mkdtempSync(join(tmpdir(), 'cli-feed-'));
  const rec = JSON.stringify(envelope('pack', { license: 'CC0-1.0' }));
  w(join(d, 'a.json'), rec);
  const hash = 'sha256-' + createHash('sha256').update(rec).digest('base64url');
  w(join(d, 'feed.json'), JSON.stringify({ feed: 'continuum.feed/0', publisher: 'p', game: 'some-game', records: [{ url: 'a.json', hash }] }));
  let r = spawnSync(process.execPath, [BIN, join(d, 'feed.json')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /^ok .*feed: 1 records/);
  w(join(d, 'a.json'), rec + ' ');
  r = spawnSync(process.execPath, [BIN, join(d, 'feed.json')], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /hash differs/);

  const g = join(d, 'game'); mkdirSync(g);
  w(join(g, 'continuum.game.json'), JSON.stringify({ manifest: 'continuum.game/0', game: 'g', name: 'G', check: { command: 'x {file}' },
    eats: [{ id: 'enemy', does: 'a foe', from: ['thing'], schema: { type: 'object', required: ['name'], properties: { name: { type: 'string' } } } }] }));
  w(join(g, 'good.json'), JSON.stringify({ name: 'Bat' }));
  w(join(g, 'list.json'), JSON.stringify([{ name: 'Bat' }, { name: 'Golem' }]));
  r = spawnSync(process.execPath, [BIN, join(g, 'good.json')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /^ok .*config for "enemy"/);
  r = spawnSync(process.execPath, [BIN, join(g, 'list.json')], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /must be object, got array/);
  w(join(d, 'loose.json'), JSON.stringify({ name: 'Bat' }));
  r = spawnSync(process.execPath, [BIN, join(d, 'loose.json')], { encoding: 'utf8', cwd: d });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /--manifest/);
});
