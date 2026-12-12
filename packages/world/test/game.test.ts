import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateGameManifest, piecesFor, meaning } from '../src/index.ts';

const eoc = JSON.parse(readFileSync(new URL('../../../maker/manifests/every-one-counts.game.json', import.meta.url), 'utf8'));
const min = { manifest: 'continuum.game/0', game: 'g', name: 'G', eats: [{ id: 'pack', does: 'a crew', from: ['pack'] }], check: { command: 'x {file}' } };

test('the manifests we keep validate', () => {
  for (const f of ['every-one-counts', 'pixel-hop']) {
    const m = JSON.parse(readFileSync(new URL(`../../../maker/manifests/${f}.game.json`, import.meta.url), 'utf8'));
    const v = validateGameManifest(m);
    assert.ok(v.ok, JSON.stringify(v.errors));
  }
});

test('validateGameManifest: required parts, bad values, unknown behavior words as warnings', () => {
  assert.equal(validateGameManifest(min).ok, true);
  assert.ok(validateGameManifest(min).warnings.some((w) => /no schema/.test(w.message)));
  for (const bad of [{ ...min, manifest: 'x' }, { ...min, game: 'Bad Game' }, { ...min, eats: [] }, { ...min, check: {} }, { ...min, check: { url: 'http://x' } },
    { ...min, eats: [min.eats[0], min.eats[0]] }, { ...min, play: [{ kind: 'world', url: 'http://x' }] },
    { ...min, behaviors: [{ id: 'a', does: 'x', suits: ['fly'], params: { n: 'x' } }] }]) assert.equal(validateGameManifest(bad).ok, false, JSON.stringify(bad).slice(0, 80));
  const w = validateGameManifest({ ...min, behaviors: [{ id: 'a', does: 'x', suits: ['teleport'], for: ['nope'] }] });
  assert.equal(w.ok, true);
  assert.equal(w.warnings.filter((x) => /behavior word|doesn't eat/.test(x.message)).length, 2);
});

test('piecesFor: a record\'s suggested words pick the game\'s pieces for a slot, best first', () => {
  const wolf = meaning({ is: 'creature', name: 'Dire wolf', description: 'Howls at the moon.' });
  assert.deepEqual(piecesFor(eoc, wolf.suggests, 'run.foe').map((p) => p.id), ['foe:enrage', 'move:roar']);
  const ghost = meaning({ is: 'creature', name: 'Ghost', description: 'A spirit.' });
  assert.deepEqual(piecesFor(eoc, ghost.suggests, 'pack.character').map((p) => p.id), ['perk:cap', 'perk:shades']);
  assert.deepEqual(piecesFor(eoc, [], 'run.foe'), []);
});
