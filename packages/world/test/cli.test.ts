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
