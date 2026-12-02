// Writes the take-out fixtures (and refreshes the pond copy) and the expected check results the Godot tests compare against,
// using packages/world (the reference implementation). Deterministic: fixed relay key, fixed seeds.
//   node godot/tools/make-takeout-fixtures.ts
import { createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { roll, makeTakeout, checkTakeout, verifyTakeoutWitness, witnessMessage, parseWorld, worldRef } from '../../packages/world/src/index.ts';

const dir = new URL('../tests/fixtures/', import.meta.url);
const pondText = readFileSync(new URL('../../packages/world/fixtures/pond.world.json', import.meta.url), 'utf8');
writeFileSync(new URL('pond.world.json', dir), pondText); // the Godot tests' copy stays in sync
const parsed = parseWorld(pondText);
if (!parsed.ok || !parsed.record) throw new Error('pond fixture invalid');
const world = parsed.record;
const ref = worldRef(world);

// A fixed relay key (test only): raw 32-byte seed wrapped in PKCS#8.
const seed32 = Buffer.alloc(32, 7);
const priv = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), seed32]), format: 'der', type: 'pkcs8' });
const pub = createPublicKey(priv).export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64url');

// First seed that catches something takeable.
let o: any, s = '';
for (let i = 0; ; i++) {
  s = `relay-test-${i}`;
  o = roll(world, 'pond-catch', s);
  if (!o.nothing && o.size) break;
}
const handle = 'p-test01';
const at = '2026-12-01T12:00:00.000Z';
const msg = witnessMessage({ world: ref, handle, verb: 'fish', target: 'pond', seed: s, at });
o.witness = { by: pub, at, sig: sign(null, Buffer.from(msg), priv).toString('base64url'), target: 'pond', world: ref };

const now = new Date(at);
const good = makeTakeout(world, o, { game: 'godot-test', author: handle, now });
const plain = makeTakeout(world, { ...o, witness: undefined }, { game: 'godot-test', author: handle, now });
const edited = structuredClone(good);
edited.body.size.value += 5;
if (edited.body.thing.components?.size) edited.body.thing.components.size.value += 5;
const badsig = structuredClone(good);
const sig = Buffer.from(badsig.body.derive.witness.sig, 'base64url'); sig[10] ^= 1;
badsig.body.derive.witness.sig = sig.toString('base64url');
const otherplayer = structuredClone(good);
otherplayer.origin.author = 'p-someone-else';
const wrongworld = structuredClone(good);
wrongworld.body.derive.from = wrongworld.origin.parent = 'some-game/world:elsewhere';

const cases: Record<string, any> = { good, plain, edited, badsig, otherplayer, wrongworld };
const expected: Record<string, any> = { relay_key: pub, message: msg };
for (const [name, rec] of Object.entries(cases)) {
  writeFileSync(new URL(`takeout-${name}.json`, dir), JSON.stringify(rec, null, 2) + '\n');
  const c = checkTakeout(rec, world);
  const w = await verifyTakeoutWitness(rec);
  expected[name] = { ok: c.ok, checked: c.checked, witness: w.ok };
}
writeFileSync(new URL('takeout-expected.json', dir), JSON.stringify(expected, null, 2) + '\n');
console.log(expected);
