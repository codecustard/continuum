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

test('add keeps assets in assets/: an asset named record.json cannot replace the pinned record; reserved names are refused', async () => {
  const { d, rec } = src();
  rec.assets = { 'sculpture.vox': 'sculpture.vox', 'sculpture.glb': 'sculpture.glb', 'record.json': 'sculpture.vox', 'CON': 'sculpture.vox' };
  writeFileSync(join(d, 'thing.json'), JSON.stringify(rec));
  const project = mkdtempSync(join(tmpdir(), 'add-proj-'));
  const r = await add(join(d, 'thing.json'), { project });
  assert.ok(r.ok, !r.ok ? r.error : '');
  if (!r.ok) return;
  assert.deepEqual(readFileSync(r.files.record), readFileSync(join(d, 'thing.json')), 'record.json is still the pinned record');
  assert.match(r.files['asset:record.json'], /[\\/]assets[\\/]record\.json$/);
  assert.ok(!r.files['asset:CON'] && r.warnings.some((w) => /CON: skipped \(a reserved file name\)/.test(w)));
});

test('add drops an asset whose first bytes are not its type, and a picture over 4 MB', async () => {
  const { d, rec } = src();
  writeFileSync(join(d, 'big.png'), Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(4 * 1024 * 1024)]));
  rec.assets = { 'sculpture.vox': 'sculpture.vox', 'sculpture.glb': 'sculpture.glb', 'fake.glb': 'sculpture.vox', 'big.png': 'big.png' };
  writeFileSync(join(d, 'thing.json'), JSON.stringify(rec));
  const r = await add(join(d, 'thing.json'), { project: mkdtempSync(join(tmpdir(), 'add-proj-')) });
  assert.ok(r.ok, !r.ok ? r.error : '');
  if (!r.ok) return;
  assert.ok(!r.files['asset:fake.glb'] && r.warnings.some((w) => /fake\.glb: dropped \(its first bytes aren't a \.glb file\)/.test(w)));
  assert.ok(!r.files['asset:big.png'] && r.warnings.some((w) => /big\.png: over 4194304 bytes/.test(w)));
  assert.ok(r.files['asset:sculpture.vox']);
});

test('getBytes stops a download as soon as it passes the cap (no content-length)', async () => {
  const { createServer } = await import('node:http');
  const { getBytes } = await import('../src/add.ts');
  let sent = 0;
  const srv = createServer((_q, res) => { res.writeHead(200); const tick = () => { if (res.destroyed || sent >= 64 * 1024 * 1024) return res.end(); sent += 65536; res.write(Buffer.alloc(65536), tick); }; tick(); });
  await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok));
  const port = (srv.address() as any).port;
  await assert.rejects(getBytes(`http://127.0.0.1:${port}/big`, 1024 * 1024), /over 1048576 bytes/);
  srv.close();
  assert.ok(sent < 16 * 1024 * 1024, `stopped early (${sent} bytes sent)`);
});

test('add refuses a ref with characters refs may not use (no fetch)', async () => {
  const r = await add('https://example.com/x/$(touch$IFS/tmp/pwn|sh)/r.json', { project: mkdtempSync(join(tmpdir(), 'p-')) });
  assert.equal(r.ok, false);
  assert.match(!r.ok ? r.error : '', /characters refs may not use/);
});
