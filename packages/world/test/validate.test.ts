import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { validateWorld, parseWorld, nounKind, validateEncounterRecord } from '../src/index.ts';
import { load, list, clone } from './helpers.ts';

test('the pond is valid with no warnings', () => {
  const r = validateWorld(load('fixtures/pond.world.json'));
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
});

for (const f of list('fixtures/valid')) {
  test(`valid: ${f}`, () => assert.deepEqual(validateWorld(load(f)).errors, []));
}

for (const f of list('fixtures/invalid')) {
  test(`invalid: ${f}`, () => {
    const r = validateWorld(load(f));
    assert.equal(r.ok, false);
    assert.ok(r.errors.length >= 1);
  });
}

test('unknown extension words are never errors, and not even warnings', () => {
  const w = load('fixtures/pond.world.json');
  w.body.places[0].things.push({ id: 'mecha', is: 'robot-game/mecha', like: 'npc', description: 'A small friendly robot.', verbs: ['robot-game/scan'] });
  const r = validateWorld(w);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
});

test('unknown bare words (newer core) are warnings, not errors', () => {
  const r = validateWorld(load('fixtures/valid/unknown-words.world.json'));
  assert.equal(r.ok, true);
  assert.ok(r.warnings.some((w) => w.message.includes('"vehicle"')));
  assert.ok(r.warnings.some((w) => w.message.includes('"ride"')));
});

test('descriptions are required on world, places, things, exits, doors', () => {
  const base = load('fixtures/pond.world.json');
  const cases: [string, (w: any) => void][] = [
    ['world', (w) => delete w.body.description],
    ['place', (w) => delete w.body.places[1].description],
    ['thing', (w) => delete w.body.places[1].things[1].description],
    ['exit', (w) => delete w.body.places[0].exits[0].description],
    ['door', (w) => delete w.body.doors[0].description],
    ['table thing', (w) => delete w.body.tables['pond-catch'].entries[1].thing.description],
    ['empty', (w) => (w.body.places[0].description = '')],
  ];
  for (const [name, mut] of cases) {
    const w = clone(base);
    mut(w);
    const r = validateWorld(w);
    assert.equal(r.ok, false, name);
    assert.ok(r.errors.some((e) => e.path.endsWith('.description')), name);
  }
});

test('graph checks: duplicate ids, start, takeout refs', () => {
  const base = load('fixtures/pond.world.json');
  let w = clone(base);
  w.body.places[1].id = 'dock';
  assert.ok(validateWorld(w).errors.some((e) => e.message.includes('duplicate place')));
  w = clone(base);
  w.body.places[1].things[0].id = 'dock-planks';
  assert.ok(validateWorld(w).errors.some((e) => e.message.includes('duplicate thing')));
  w = clone(base);
  w.body.start = 'cave';
  assert.equal(validateWorld(w).ok, false);
  w = clone(base);
  w.body.takeout.push({ from: 'thing:nope', description: 'x' });
  assert.equal(validateWorld(w).ok, false);
  w = clone(base);
  w.body.takeout.push({ from: 'thing:pond-lantern', description: 'A souvenir lantern.' });
  assert.equal(validateWorld(w).ok, true);
});

test('exits into declared chunks are fine; undeclared chunks are not', () => {
  const w = load('fixtures/pond.world.json');
  w.body.places[2].exits.push({ to: 'caves:grotto', dir: 'n', description: 'Down into the caves.' });
  assert.equal(validateWorld(w).ok, false);
  w.body.chunks.push({ id: 'caves', ref: 'walrus:example', description: 'The caves.', places: ['grotto'] });
  assert.deepEqual(validateWorld(w).errors, []);
});

test('like must be a core noun', () => {
  const w = load('fixtures/pond.world.json');
  w.body.places[1].things[1].like = 'suikoi/fish';
  assert.equal(validateWorld(w).ok, false);
});

test('parseWorld caps size before parsing and rejects bad JSON', () => {
  assert.equal(parseWorld('{', 100).ok, false);
  assert.match(parseWorld('x'.repeat(200), 100).errors[0].message, /cap/);
  const ok = parseWorld(JSON.stringify(load('fixtures/pond.world.json')));
  assert.equal(ok.ok, true);
  assert.equal(ok.record?.id, 'the-pond');
});

test('non-objects and junk do not throw', () => {
  for (const junk of [null, 1, 'x', [], { body: [] }, { body: { places: [null], doors: [null], tables: { a: null } } }]) {
    assert.equal(validateWorld(junk).ok, false);
  }
});

test('nounKind', () => {
  assert.equal(nounKind('water'), 'core');
  assert.equal(nounKind('suikoi/koi'), 'extension');
  assert.equal(nounKind('vehicle'), 'unknown-core');
  assert.equal(nounKind('Bad Word'), 'malformed');
});

test('links: the pond and the savanna link to each other', () => {
  const pond = load('fixtures/pond.world.json');
  const sav = load('fixtures/savanna.world.json');
  assert.deepEqual(validateWorld(sav).errors, []);
  const gate = pond.body.doors.find((d: any) => d.link);
  assert.equal(gate.link.world, 'custard-savanna/world:the-savanna');
  assert.ok(sav.body.doors.some((d: any) => d.id === gate.link.door && d.link?.world === 'suikoi/world:the-pond'));
});

test('links: bad link refs are errors', () => {
  const w = load('fixtures/pond.world.json');
  w.body.doors[1].link.world = 'http://evil.example/world';
  assert.equal(validateWorld(w).ok, false);
  const w2 = load('fixtures/pond.world.json');
  delete w2.body.doors[1].link.door;
  assert.equal(validateWorld(w2).ok, false);
  const w3 = load('fixtures/pond.world.json');
  w3.body.doors[1].link.world = 'sui:0x3ccabbacb395002f1991d7c1bdd0ec9a1e49a2911da08611b5891a76b483ea80';
  assert.equal(validateWorld(w3).ok, true);
});

test('chunks: the forest chunk validates against the pond, and mistakes are caught', async () => {
  const { validateChunk } = await import('../src/index.ts');
  const pond = load('fixtures/pond.world.json');
  const forest = load('fixtures/pond-forest.chunk.json');
  assert.deepEqual(validateWorld(pond).errors, []);
  assert.deepEqual(validateChunk(forest, pond).errors, []);
  const bad = (mut: (c: any) => void) => { const c = clone(forest); mut(c); return validateChunk(c, pond).ok; };
  assert.equal(bad((c) => (c.game = 'other')), false);
  assert.equal(bad((c) => (c.id = 'the-pond#woods')), false);
  assert.equal(bad((c) => (c.body.places[0].id = 'dock')), false); // clashes with a main place
  assert.equal(bad((c) => (c.body.places[0].exits[0].to = 'nowhere')), false);
  assert.equal(bad((c) => (c.body.doors = [])), false);
  assert.equal(bad((c) => (c.body.places[0].things[1].table = 'missing')), false);
  assert.equal(bad((c) => delete c.body.places[1].things[0].description), false);
});

test('license: optional SPDX id; reuseOf says what others may do', async () => {
  const { reuseOf, isLicense } = await import('../src/index.ts');
  const w = load('fixtures/valid/minimal.world.json');
  assert.equal(validateWorld(w).ok, true, 'no license is fine');
  for (const l of ['CC0-1.0', 'CC-BY-4.0', 'LicenseRef-ask-first']) assert.equal(validateWorld({ ...w, license: l }).ok, true, l);
  for (const l of ['', 'CC BY', 42, 'LicenseRef-']) assert.equal(validateWorld({ ...w, license: l }).errors[0]?.path, '$.license', String(l));
  assert.equal(reuseOf('CC0-1.0'), 'free');
  assert.equal(reuseOf('CC-BY-4.0'), 'credit');
  assert.equal(reuseOf('CC-BY-SA-4.0'), 'share-alike');
  assert.equal(reuseOf('CC-BY-NC-4.0'), 'ask');
  assert.equal(reuseOf(undefined), 'ask');
  assert.equal(isLicense('bad license'), false);
});

test('example worlds are valid', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  const dir = new URL('../../../examples/worlds/', import.meta.url);
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.world.json'))) {
    const r = parseWorld(readFileSync(new URL(f, dir), 'utf8'));
    assert.deepEqual(r.errors, [], f);
  }
});

test('model component: asset names must exist; vox needs cell_m', () => {
  const v = load('fixtures/valid/model.world.json');
  assert.equal(validateWorld(v).ok, true, JSON.stringify(validateWorld(v).errors));
  const bad = validateWorld(load('fixtures/invalid/bad-model.world.json'));
  const paths = bad.errors.map((e) => e.path);
  assert.ok(paths.some((p) => p.endsWith('.glb')), 'missing asset');
  assert.ok(paths.some((p) => p.endsWith('.cell_m')), 'vox without cell_m');
  const viaRef = structuredClone(v);
  const t = viaRef.body.places.find((p: any) => p.things?.length).things[0];
  t.components.model = { glb: 'walrus:oQER7vRaQmaURpLbDepgLgsFFNJf3V5BZixhO8X8ess' };
  assert.equal(validateWorld(viaRef).ok, true, 'a walrus: reference works without assets');
  t.components.model = {};
  assert.equal(validateWorld(viaRef).ok, false, 'needs glb or vox');
});

test('thing record: one object on its own', async () => {
  const { validateThingRecord } = await import('../src/index.ts');
  const rec = {
    schema: 'continuum.content/0', game: 'hiili', kind: 'thing', id: 'little-lighthouse', name: 'Little lighthouse',
    origin: { author: 'p-dfe0d1ca9dd9', parent: null, game: 'hiili' }, published: '2026-12-02T08:13:39Z', license: 'CC0-1.0',
    assets: { 'sculpture.glb': 'oQER7vRaQmaURpLbDepgLgsFFNJf3V5BZixhO8X8ess' },
    body: { vocab: 'continuum.vocab/0', rating: 'everyone',
      thing: { id: 'sculpture', is: 'hiili/sculpture', like: 'structure', name: 'Little lighthouse', description: 'A small voxel lighthouse.', components: { model: { glb: 'sculpture.glb' }, size: { value: 97, unit: 'cm' } } } },
  };
  assert.deepEqual(validateThingRecord(rec).errors, []);
  assert.equal(validateThingRecord({ ...rec, kind: 'world' }).ok, false);
  assert.equal(validateThingRecord({ ...rec, body: { ...rec.body, thing: { ...rec.body.thing, at: { x: 0, y: 0 } } } }).ok, false);
  assert.equal(validateThingRecord({ ...rec, body: { ...rec.body, thing: { ...rec.body.thing, components: { model: { glb: 'nope.glb' } } } } }).ok, false);
});

test('a count over 64 is valid but warns that grid layouts draw at most 64', () => {
  const w = load('fixtures/pond.world.json');
  const t = w.body.places[0].things[0];
  t.count = 64;
  assert.deepEqual(validateWorld(w).warnings, []);
  t.count = 65;
  const r = validateWorld(w);
  assert.deepEqual(r.errors, []);
  assert.equal(r.warnings.length, 1);
  assert.match(r.warnings[0].message ?? String(r.warnings[0]), /at most 64/);
  t.count = 1001;
  assert.equal(validateWorld(w).ok, false);
});

test('examples/worlds all validate', () => {
  const dir = new URL('../../../examples/worlds/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.world.json'));
  assert.ok(files.length >= 4);
  for (const f of files) assert.deepEqual(validateWorld(JSON.parse(readFileSync(new URL(f, dir), 'utf8'))).errors, [], f);
});

test('encounter (draft 0007): the Sugar vs. Ants example validates; a creature with a game word needs a core like', () => {
  const rec = JSON.parse(readFileSync(new URL('../../../examples/encounters/sugar-vs-ants.encounter.json', import.meta.url), 'utf8'));
  const r = validateEncounterRecord(rec);
  assert.deepEqual(r.errors, []);
  assert.equal(rec.body.waves.at(-1).creatures.filter((c: any) => c.boss).length, 1, 'the boss is in the last wave');
  delete rec.body.waves[0].creatures[0].like;
  assert.equal(validateEncounterRecord(rec).ok, false);
});
