import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { whatHappened, recordPageUrl, epochDate, checkAnyRecord } from '../src/index.ts';

const read = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8'));
const lighthouse = read('catalog/records/ZSPuTDL3epOq1FcIQpGLu-H2o66hjh_iTd_PUMCl5ac.json');

test('the report has the five lines, filled in, for a published thing', () => {
  const ref = 'walrus:ZSPuTDL3epOq1FcIQpGLu-H2o66hjh_iTd_PUMCl5ac';
  const out = whatHappened(lighthouse, { ref, endEpoch: 659 });
  const lines = out.split('\n');
  assert.equal(lines[0], 'What just happened');
  assert.match(lines[1], /^- Made: a thing, "Little lighthouse" \(continuum-examples\/hiili-little-lighthouse\)$/);
  assert.equal(lines[2], `- See it: ${recordPageUrl(ref)}`);
  assert.match(lines[3], /^- Stored: Walrus testnet, walrus:ZSPu.*until about Jan \d+, 2027 \(epoch 659/);
  assert.match(lines[4], /^- License: CC0-1.0 \(anyone may reuse it\) · Credit: p-dfe0d1ca9dd9 in hiili, made from walrus:/);
  assert.match(lines[5], /^- Another game uses it: load walrus:ZSPu\S+ and show "Little lighthouse": its 3D model/);
  assert.equal(lines.length, 6);
});

test('an unpublished record says so and where the file is', () => {
  const enc = read('examples/encounters/sugar-vs-ants.encounter.json');
  const out = whatHappened(enc, { file: 'my.encounter.json' });
  assert.match(out, /- Stored: not published, only in my\.encounter\.json/);
  assert.match(out, /fight "Sugar vs\. Ants"/);
});

test('a loaded record reports what the game built instead of how others use it', () => {
  const out = whatHappened(lighthouse, { verb: 'Loaded', ref: 'walrus:x', shownAs: 'a statue by spawn; /continuum show' });
  assert.match(out, /- Loaded: a thing, "Little lighthouse" .*from continuum-examples/);
  assert.match(out, /- In your game: a statue by spawn; \/continuum show/);
  assert.doesNotMatch(out, /Another game uses it/);
});

test('record page links keep the ref readable; epochs are days', () => {
  assert.equal(recordPageUrl('walrus:abc'), 'https://codecustard.github.io/continuum/hub/record.html?ref=walrus:abc');
  assert.equal(epochDate(606), 'Dec 8, 2026');
  assert.equal(epochDate(607), 'Dec 9, 2026');
});

test('checkAnyRecord uses the kind\'s own check, else the envelope', () => {
  assert.equal(checkAnyRecord(lighthouse).ok, true);
  assert.equal(checkAnyRecord({ ...lighthouse, body: { thing: {} } }).ok, false);
  assert.equal(checkAnyRecord({ schema: 'continuum.content/0' }).ok, false);
});

test('whatHappened: the credit line names origin.credit too', async () => {
  const { whatHappened } = await import('../src/index.ts');
  const rec = { schema: 'continuum.content/0', game: 'g', kind: 'thing', id: 'x', name: 'X', license: 'CC0-1.0', published: '2026-12-11T00:00:00Z',
    origin: { author: 'Brett', parent: null, game: 'g', credit: [{ name: 'Kenney', role: 'art' }] }, body: {} };
  assert.match(whatHappened(rec as any, {}), /Credit: Brett; also Kenney \(art\), an original/);
});
