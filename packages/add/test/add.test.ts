// add(), offline: a record in a folder with its model next to it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, copyFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { add } from '../src/add.ts';

const conf = new URL('../../../conformance/', import.meta.url).pathname;
const src = () => {
  const d = mkdtempSync(join(tmpdir(), 'add-src-'));
  const rec = JSON.parse(readFileSync(join(conf, 'thing.json'), 'utf8'));
  rec.assets = { 'sculpture.vox': 'sculpture.vox', 'sculpture.glb': 'sculpture.glb' };
  writeFileSync(join(d, 'thing.json'), JSON.stringify(rec));
  copyFileSync(join(conf, 'thing.vox'), join(d, 'sculpture.vox'));
  copyFileSync(join(conf, 'thing.glb'), join(d, 'sculpture.glb'));
  return { d, rec };
};

test('add pins the ref and hash, copies the assets, renders art from the model, writes the stub and credit', async () => {
  const { d, rec } = src();
  const project = mkdtempSync(join(tmpdir(), 'add-proj-'));
  const r = await add(join(d, 'thing.json'), { project, as: 'prop', now: '2026-12-11T00:00:00Z' });
  assert.ok(r.ok, !r.ok ? r.error : '');
  if (!r.ok) return;
  assert.match(r.hash, /^sha256-[A-Za-z0-9_-]{43}$/);
  assert.equal(readFileSync(r.files.art).subarray(1, 4).toString(), 'PNG');
  assert.ok(existsSync(r.files['asset:sculpture.vox']) && existsSync(r.files['asset:sculpture.glb']));
  const stub = JSON.parse(readFileSync(r.files.stub, 'utf8'));
  assert.equal(stub.role, 'prop'); assert.equal(stub.role_from, 'you'); assert.equal(stub.like, rec.body.thing.like); assert.ok(stub.meaning);
  const creds = JSON.parse(readFileSync(join(project, 'continuum-credits.json'), 'utf8')).credits;
  assert.equal(creds.length, 1); assert.equal(creds[0].hash, r.hash); assert.equal(creds[0].author, rec.origin.author);
  // adding again replaces, not duplicates
  await add(join(d, 'thing.json'), { project });
  assert.equal(JSON.parse(readFileSync(join(project, 'continuum-credits.json'), 'utf8')).credits.length, 1);
  assert.equal(readFileSync(join(project, 'CREDITS.md'), 'utf8').split('\n').filter((l) => l.startsWith('- ')).length, 1);
});

test('add refuses a record you must ask for, unless the owner said yes', async () => {
  const { d, rec } = src();
  delete rec.license;
  writeFileSync(join(d, 'thing.json'), JSON.stringify(rec));
  const project = mkdtempSync(join(tmpdir(), 'add-proj-'));
  const no = await add(join(d, 'thing.json'), { project });
  assert.equal(no.ok, false);
  assert.ok(!existsSync(join(project, 'continuum-credits.json')));
  const yes = await add(join(d, 'thing.json'), { project, ownerOk: 'Ana, Discord, Dec 11' });
  assert.ok(yes.ok);
  assert.equal(JSON.parse(readFileSync(join(project, 'continuum-credits.json'), 'utf8')).credits[0].owner_ok, 'Ana, Discord, Dec 11');
});

test('add refuses an invalid record and keeps asset names inside the folder', async () => {
  const { d, rec } = src();
  writeFileSync(join(d, 'bad.json'), JSON.stringify({ ...rec, schema: 'nope' }));
  assert.equal((await add(join(d, 'bad.json'), { project: mkdtempSync(join(tmpdir(), 'p-')) })).ok, false);
  rec.assets = { 'evil.vox': '../sculpture.vox' };
  writeFileSync(join(d, 'thing.json'), JSON.stringify(rec));
  const r = await add(join(d, 'thing.json'), { project: mkdtempSync(join(tmpdir(), 'p-')) });
  assert.equal(r.ok, false); // the validator refuses asset paths outside the record's folder
});
