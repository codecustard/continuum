import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { makePass, verifyPass, NonceCache, signTakeout, verifyTakeoutSigner, fromB64url, toB64url, validateGameManifest } from '../src/index.ts';

const keygen = () => { const j = generateKeyPairSync('ed25519').privateKey.export({ format: 'jwk' }) as any; return { seed: j.d as string, key: j.x as string }; };
const pond = keygen(), other = keygen();
const manifest = (game: string, key?: string) => ({ manifest: 'continuum.game/0', game, name: game, eats: [{ id: 'visitors', does: 'greets visitors', from: ['thing'] }], check: { url: 'https://pond.example/check' }, ...(key ? { key } : {}) });
const manifests: Record<string, any> = { pond: manifest('pond', pond.key), nokey: manifest('nokey') };
const manifestFor = async (g: string) => manifests[g] ?? null;
const T = Date.parse('2026-12-14T12:00:00Z');
const check = (pass: string | null, extra: any = {}) => verifyPass(pass, { self: ['meadow', 'https://meadow.example'], manifestFor, seen: new NonceCache(), now: T + 5000, ...extra });
const tamper = (pass: string, f: (p: any) => void) => { const p = JSON.parse(new TextDecoder().decode(fromB64url(pass))); f(p); return toB64url(new TextEncoder().encode(JSON.stringify(p))); };

test('a pass from pond to meadow verifies as pip@pond', async () => {
  const pass = await makePass({ name: 'pip', from: 'pond', to: 'meadow', carry: 'walrus:QeBpfDpYTqemWheTj9qd7RhZ57sc_Ugu7R8ORottwXY', key: pond, now: T });
  const r = await check(pass);
  assert.deepEqual(r, { ok: true, who: 'pip@pond', from: 'pond', name: 'pip', carry: 'walrus:QeBpfDpYTqemWheTj9qd7RhZ57sc_Ugu7R8ORottwXY' });
  assert.ok(pass.length < 600);
});

test('every failure means an anonymous guest, with a reason', async () => {
  const good = await makePass({ name: 'pip', from: 'pond', to: 'meadow', key: pond, now: T });
  assert.equal((await check(null) as any).reason, 'no-pass');
  assert.equal((await check('%%%') as any).reason, 'malformed');
  assert.equal((await check('x'.repeat(5000)) as any).reason, 'malformed');
  assert.equal((await check(good, { now: T + 121_000 }) as any).reason, 'expired');
  assert.equal((await check(tamper(good, (p) => { p.exp = p.at + 600; })) as any).reason, 'expired'); // lifetime over 120 s
  assert.equal((await check(await makePass({ name: 'pip', from: 'pond', to: 'elsewhere', key: pond, now: T })) as any).reason, 'not-for-us');
  assert.equal((await check(good, { allow: ['birdpals'] }) as any).reason, 'not-allowed');
  assert.equal((await check(await makePass({ name: 'pip', from: 'ghost', to: 'meadow', key: pond, now: T })) as any).reason, 'no-manifest');
  assert.equal((await check(await makePass({ name: 'pip', from: 'nokey', to: 'meadow', key: pond, now: T })) as any).reason, 'no-key');
  assert.equal((await check(await makePass({ name: 'pip', from: 'pond', to: 'meadow', key: other, now: T })) as any).reason, 'bad-signature'); // wrong key
  assert.equal((await check(tamper(good, (p) => { p.who = 'boss@pond'; })) as any).reason, 'bad-signature'); // tampered field
  assert.equal((await check(tamper(good, (p) => { p.carry = 'walrus:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'; })) as any).reason, 'bad-signature');
  assert.equal((await check(tamper(good, (p) => { p.who = 'pip@other'; })) as any).reason, 'malformed'); // who must be @from
});

test('a pass works once: a replayed nonce is refused, and a bad signature does not spend it', async () => {
  const seen = new NonceCache();
  const pass = await makePass({ name: 'pip', from: 'pond', to: 'https://meadow.example', key: pond, now: T });
  assert.equal((await check(tamper(pass, (p) => { p.who = 'boss@pond'; }), { seen }) as any).reason, 'bad-signature');
  assert.equal((await check(pass, { seen })).ok, true);
  assert.equal((await check(pass, { seen }) as any).reason, 'replayed');
});

test('manifest key is optional and checked when present', () => {
  assert.equal(validateGameManifest(manifest('pond')).ok, true);
  assert.equal(validateGameManifest(manifest('pond', pond.key)).ok, true);
  const bad = validateGameManifest(manifest('pond', 'not-a-key'));
  assert.equal(bad.ok, false);
  assert.match(JSON.stringify(bad.errors), /\$\.key/);
});

test('bring-back: a take-out signed by the world game verifies; tampered, unsigned or other-key ones do not', async () => {
  const t = { schema: 'continuum.content/0', game: 'meadow', kind: 'takeout', id: 't-1', name: 'Kohaku, 34 cm', origin: { author: 'pip@meadow', parent: 'sui:0x1', game: 'meadow' }, published: '2026-12-14T12:00:00Z', license: 'CC-BY-4.0',
    body: { vocab: 'continuum.vocab/0', thing: { id: 'koi', is: 'suikoi/koi', like: 'creature', name: 'Kohaku', description: 'A koi.' }, derive: { from: 'sui:0x1', via: 'roll', table: 'koi', seed: 's1', entry: 0 } } };
  const signed = await signTakeout(t, { game: 'pond', key: pond });
  assert.deepEqual(await verifyTakeoutSigner(signed, { manifestFor }), { ok: true, game: 'pond' });
  const changed = structuredClone(signed); changed.body.thing.name = 'Golden koi';
  assert.equal((await verifyTakeoutSigner(changed, { manifestFor }) as any).reason, 'bad-signature');
  assert.equal((await verifyTakeoutSigner(t, { manifestFor }) as any).reason, 'unsigned');
  assert.equal((await verifyTakeoutSigner(await signTakeout(t, { game: 'pond', key: other }), { manifestFor }) as any).reason, 'bad-signature');
  assert.equal((await verifyTakeoutSigner(signed, { manifestFor, allow: ['meadow'] }) as any).reason, 'not-allowed');
  // key order doesn't matter: canonical JSON
  const rev = (v: any): any => Array.isArray(v) ? v.map(rev) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, rev(x)])) : v;
  const reordered = rev(signed);
  assert.equal((await verifyTakeoutSigner(reordered, { manifestFor })).ok, true);
});
