import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateGameManifest, piecesFor, meaning, checkConfig, checkSchema } from '../src/index.ts';

const eoc = JSON.parse(readFileSync(new URL('../../../maker/snapshots/every-one-counts.game.json', import.meta.url), 'utf8'));
const min = { manifest: 'continuum.game/0', game: 'g', name: 'G', eats: [{ id: 'pack', does: 'a crew', from: ['pack'] }], check: { command: 'x {file}' } };

test('the manifests we read validate (EOC\'s own, pinned; Pixel Hop, ours)', () => {
  for (const f of ['snapshots/every-one-counts', 'manifests/pixel-hop']) {
    const m = JSON.parse(readFileSync(new URL(`../../../maker/${f}.game.json`, import.meta.url), 'utf8'));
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
  assert.deepEqual(piecesFor(eoc, ghost.suggests, 'pack.character').map((p) => p.id), ['perk:ghostly']); // EOC's own manifest has a piece for phase now
  assert.deepEqual(piecesFor(eoc, [], 'run.foe'), []);
});

test('checkConfig: a config is checked against the eats schema it matches', () => {
  const m = { ...min, eats: [
    { id: 'enemy', does: 'one foe', from: ['thing'], schema: { type: 'object', required: ['name', 'hp'], additionalProperties: false,
      properties: { name: { type: 'string', minLength: 1, maxLength: 20 }, hp: { type: 'integer', minimum: 1, maximum: 100 }, moves: { type: 'array', maxItems: 2, items: { enum: ['lunge', 'burst'] } }, id: { type: 'string', pattern: '^[a-z_]+$' } } } },
    { id: 'level', does: 'a level', from: ['world'], schema: { type: 'object', required: ['rows'], properties: { rows: { type: 'array', minItems: 1, items: { type: 'string' } } } } },
  ] };
  assert.deepEqual(checkConfig(m, { name: 'Bat', hp: 10, moves: ['lunge'] }).eats, 'enemy');
  assert.ok(checkConfig(m, { name: 'Bat', hp: 10 }).ok);
  assert.ok(checkConfig(m, { rows: ['..#'] }).ok);
  assert.equal(checkConfig(m, { rows: ['..#'] }).eats, 'level');
  const bad = checkConfig(m, { name: '', hp: 0.5, moves: ['lunge', 'burst', 'x'], extra: 1, id: 'Bad Id' }, 'enemy');
  assert.equal(bad.ok, false);
  const paths = bad.errors.map((e) => e.path).sort();
  assert.deepEqual(paths, ['$.extra', '$.hp', '$.id', '$.moves', '$.moves[2]', '$.name']);
  // a list of configs where the game eats one is the mistake an agent made in the integration eval
  const list = checkConfig(m, [{ name: 'Bat', hp: 10 }], 'enemy');
  assert.equal(list.ok, false);
  assert.match(list.errors[0].message, /must be object, got array/);
  assert.equal(checkConfig(m, {}, 'boss').ok, false);
  assert.equal(checkSchema({ type: 'number' }, 3).errors.length, 0); // integers are numbers
  assert.ok(checkConfig({ ...min, eats: [{ id: 'x', does: 'x', from: ['thing'], schema: { type: 'object', oneOf: [] } }] }, {}).warnings.some((w) => /oneOf/.test(w.message)));
});

test('checkConfig: a config may not point outside the game folder', () => {
  const m = { ...min, eats: [{ id: 'skin', does: 'art', from: ['thing'], schema: { type: 'object', properties: { art: { type: 'string', pattern: '^res://' }, list: { type: 'array' } } } }] };
  assert.ok(checkConfig(m, { art: 'res://continuum/bat.png', list: ['walrus:abc', 'https://x.org/a.png'] }).ok);
  for (const bad of ['res://continuum/../icon.png', '../secrets.json', '/etc/passwd', 'C:\\\\x\\\\y.png', 'file:///etc/hosts', 'a/..\\\\b']) {
    const r = checkConfig(m, { art: 'res://ok.png', list: [bad] });
    assert.equal(r.ok, false, bad);
    assert.match(r.errors[0].message, /outside the game folder/);
    assert.equal(r.errors[0].path, '$.list[0]');
  }
});
