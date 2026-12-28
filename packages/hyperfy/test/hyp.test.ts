import { test } from 'node:test';
import assert from 'node:assert/strict';
import { thingToHyp, hypToThing, readHyp, writeHyp } from '../src/hyp.ts';

const glb = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 12, 0, 0, 0]); // 'glTF' v2, 12 bytes
const rec = { body: { thing: { description: 'A lamp.' } }, schema: 'continuum.content/0', game: 'g', kind: 'thing', id: 'x', name: 'Little "lamp"\n', license: 'CC0-1.0', origin: { author: 'p-1', parent: null, game: 'g' } };

test('ours -> .hyp: layout, model bytes, credit carried', () => {
  const h = readHyp(thingToHyp(rec, 'walrus:abc', glb));
  assert.equal(h.blueprint.name, 'Little "lamp"');
  assert.deepEqual([...h.files[0]], [...glb]);
  assert.equal(h.assets[0].size, 12);
  assert.equal(h.assets[0].url, h.blueprint.model);
  assert.match(String((h.blueprint.props as any).credit), /by p-1 · CC0-1\.0 · walrus:abc/);
  const js = new TextDecoder().decode(h.files[1]);
  assert.ok(js.includes(JSON.stringify((h.blueprint.props as any).credit)), 'credit is a JSON string literal in the script');
});

test('round trip keeps name, model, licence, ref; drops the script', () => {
  const { record, glb: g, lost } = hypToThing(thingToHyp(rec, 'walrus:abc', glb));
  assert.equal((record as any).license, 'CC0-1.0');
  assert.equal((record as any).origin.parent, 'walrus:abc');
  assert.deepEqual([...g!], [...glb]);
  assert.equal((record as any).body.thing.description, 'A lamp.');
  assert.deepEqual(lost, ["script (behaviour doesn't travel)"]);
});

test('a .hyp made elsewhere: no licence, no author', () => {
  const b = writeHyp({ name: 'Chair', author: '', desc: 'Sit.', model: 'asset://m.glb', props: { color: '#f00' }, frozen: false }, [{ type: 'model', url: 'asset://m.glb', mime: 'model/gltf-binary' }], [glb]);
  const { record, lost } = hypToThing(b);
  assert.equal((record as any).license, undefined);
  assert.equal((record as any).origin.author, null);
  assert.equal((record as any).body.thing.description, 'Sit.');
  assert.ok(lost.includes('prop color') && lost.includes('licence (a .hyp has none)'));
});

test('refuses: ask licence, not a thing, not a glb, broken file', () => {
  assert.throws(() => thingToHyp({ ...rec, license: undefined }, 'r', glb), /doesn't allow reuse/);
  assert.throws(() => thingToHyp({ ...rec, kind: 'world' }, 'r', glb), /only thing/);
  assert.throws(() => thingToHyp(rec, 'r', new Uint8Array(12)), /not a \.glb/);
  const b = thingToHyp(rec, 'r', glb);
  assert.throws(() => readHyp(b.subarray(0, b.length - 1)), /run past the end/);
});
