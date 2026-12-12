// Generates the conformance kit from the reference implementation (packages/world).
//   node conformance/generate.ts
// Output is deterministic; CI regenerates it and fails on any diff, so the kit and the
// reference can't drift. Never hand-edit files in cases/ or worlds/: change the reference
// (and the spec) instead, then regenerate.
import { createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import {
  fnv1a32, roll, describeOutcome, LIMITS, validateWorld, validateEnvelope, validateThingRecord, validateEncounterRecord, validateChunk, parseWorld, worldRef,
  makeTakeout, checkTakeout, verifyTakeoutWitness, witnessMessage, isLicense, reuseOf, layoutWorld,
  serverMessage, checkServerEnvelope, checkJoin, canTravel, playerAddress, homeServer, visitorAction, placeSetting, meaning,
  readVox, glbToVoxels, gridSummary,
  refRequest, suiBlob, recordAnswer, chunkRefs, uploadRequest, uploadAnswer, publishPlan, supersede, sha256b64url,
} from '../packages/world/src/index.ts';

const here = new URL('./', import.meta.url);
const pkg = new URL('../packages/world/fixtures/', import.meta.url);
const out = (path: string, data: unknown) => writeFileSync(new URL(path, here), JSON.stringify(data, null, 2) + '\n');
const SPEC = 'https://github.com/codecustard/continuum/blob/main/docs/';

// ---- worlds the cases refer to (copied so the kit is self-contained) ----
mkdirSync(new URL('worlds/validate/', here), { recursive: true });
const worlds: Record<string, any> = {};
for (const name of ['pond', 'savanna']) {
  const text = readFileSync(new URL(`${name}.world.json`, pkg), 'utf8');
  writeFileSync(new URL(`worlds/${name}.world.json`, here), text);
  const p = parseWorld(text);
  if (!p.ok || !p.record) throw new Error(`${name} fixture invalid`);
  worlds[name] = p.record;
}

// ---- hash: 32-bit FNV-1a over UTF-8 ----
const hashInputs = ['', 'a', 'foobar', 'suikoi/world:the-pond|pond-catch|seed-0#0', 'koi 🐟', 'Ñandú', 'x'.repeat(300)];
out('cases/hash.json', {
  section: 'hash', spec: SPEC + 'roll.md',
  description: 'fnv1a32(text): 32-bit FNV-1a over the UTF-8 bytes. Output is an unsigned 32-bit integer.',
  cases: hashInputs.map((input) => ({ name: JSON.stringify(input.slice(0, 24)), input, expect: fnv1a32(input) })),
});

// ---- roll: continuum.roll/0 over every table in the shared worlds ----
const seeds = [...Array.from({ length: 48 }, (_, i) => `seed-${i}`), '', 'ünïcödé', '🐟🐟', 'relay:7f3a91|2026-12-01T12:00:00Z'];
const rollCases: any[] = [];
for (const [name, w] of Object.entries(worlds)) {
  for (const table of Object.keys(w.body.tables ?? {})) {
    for (const seed of seeds) {
      const o = roll(w, table, seed);
      rollCases.push({
        name: `${name}/${table}/${JSON.stringify(seed)}`,
        input: { world: `worlds/${name}.world.json`, table, seed },
        expect: { entry: o.entry, nothing: !!o.nothing, size: o.size?.value ?? null, variant: o.variant ?? null, says: describeOutcome(o) },
      });
    }
  }
}
out('cases/roll.json', {
  section: 'roll', spec: SPEC + 'roll.md',
  description: 'roll(world, table, seed) with the world keyed as "<game>/world:<id>". Compare entry, nothing, size (value or null), variant (or null). `says` is the human line; optional to match.',
  cases: rollCases,
});

// ---- world-validate: reading a world record safely ----
const vcases: any[] = [];
for (const dir of ['valid', 'invalid']) {
  for (const f of readdirSync(new URL(`${dir}/`, pkg)).sort()) {
    const text = readFileSync(new URL(`${dir}/${f}`, pkg), 'utf8');
    writeFileSync(new URL(`worlds/validate/${dir}-${f}`, here), text);
    const r = validateWorld(JSON.parse(text));
    if (r.ok !== (dir === 'valid')) throw new Error(`fixture ${dir}/${f} disagrees with its folder`);
    vcases.push({ name: `${dir}/${f}`, input: { world: `worlds/validate/${dir}-${f}` }, expect: { ok: r.ok, first_error_path: r.ok ? null : r.errors[0].path } });
  }
}
for (const name of Object.keys(worlds)) vcases.push({ name: `${name}.world.json`, input: { world: `worlds/${name}.world.json` }, expect: { ok: true, first_error_path: null } });
out('cases/world-validate.json', {
  section: 'world-validate', spec: SPEC + 'world.md#reading-a-world-record-safely',
  description: 'validateWorld(record): is the world record valid? Match `ok`. Matching `first_error_path` is optional.',
  cases: vcases,
});

// ---- envelope, thing-validate, chunk-validate: fixtures in packages/world/fixtures/<section>/{valid,invalid} ----
const fixtureSection = (dir: string, section: string, check: (rec: unknown) => { ok: boolean; errors: { path: string }[] }, extra: Record<string, string> = {}) => {
  const cs: any[] = [];
  mkdirSync(new URL(`worlds/${dir}/`, here), { recursive: true });
  for (const v of ['valid', 'invalid']) {
    for (const f of readdirSync(new URL(`${dir}/${v}/`, pkg)).sort()) {
      const text = readFileSync(new URL(`${dir}/${v}/${f}`, pkg), 'utf8');
      writeFileSync(new URL(`worlds/${dir}/${v}-${f}`, here), text);
      const r = check(JSON.parse(text));
      if (r.ok !== (v === 'valid')) throw new Error(`fixture ${dir}/${v}/${f} disagrees with its folder: ${JSON.stringify(r.errors)}`);
      cs.push({ name: `${v}/${f}`, input: { record: `worlds/${dir}/${v}-${f}`, ...extra }, expect: { ok: r.ok, first_error_path: r.ok ? null : r.errors[0].path } });
    }
  }
  return cs;
};
out('cases/envelope.json', {
  section: 'envelope', spec: SPEC + 'content.md#envelope',
  description: 'validateEnvelope(record): is the envelope of a record of any kind (including a game\'s own) well-formed? The body may be anything. Match `ok`; matching `first_error_path` is optional.',
  cases: fixtureSection('envelope', 'envelope', validateEnvelope),
});
out('cases/thing-validate.json', {
  section: 'thing-validate', spec: SPEC + 'content.md#thing',
  description: 'validateThingRecord(record): is a record of kind "thing" valid? Match `ok`; matching `first_error_path` is optional.',
  cases: fixtureSection('thing', 'thing-validate', validateThingRecord),
});
// ---- picture (draft 0009, not accepted): problems are warnings, the record stays valid; a reader ignores a picture with any ----
{
  const cs: any[] = [];
  mkdirSync(new URL('worlds/picture/', here), { recursive: true });
  for (const v of ['valid', 'invalid']) {
    for (const f of readdirSync(new URL(`picture/${v}/`, pkg)).sort()) {
      const text = readFileSync(new URL(`picture/${v}/${f}`, pkg), 'utf8');
      writeFileSync(new URL(`worlds/picture/${v}-${f}`, here), text);
      const r = validateThingRecord(JSON.parse(text));
      const pic = r.warnings.filter((w) => w.path.includes('["picture"]')).map((w) => w.path);
      if (!r.ok || (pic.length === 0) !== (v === 'valid')) throw new Error(`fixture picture/${v}/${f}: ok ${r.ok}, picture warnings ${JSON.stringify(pic)}`);
      cs.push({ name: `${v}/${f}`, input: { record: `worlds/picture/${v}-${f}` }, expect: { ok: true, picture_usable: pic.length === 0, first_warning_path: pic[0] ?? null } });
    }
  }
  out('cases/picture.json', {
    section: 'picture', spec: 'https://github.com/codecustard/continuum/blob/main/docs/proposals/0009-picture.md', status: 'draft 0009',
    description: 'Draft 0009 (not accepted): a thing\'s `picture` component {image, alt}. A draft is never an error: validateThingRecord(record).ok stays true; a picture with a problem gets a warning and readers ignore it. Expect: ok (always true), picture_usable (no picture warnings); matching first_warning_path is optional. Optional section: only for readers that show pictures.',
    cases: cs,
  });
}
out('cases/encounter-validate.json', {
  section: 'encounter-validate', spec: SPEC + 'content.md#encounter', status: 'draft 0007',
  description: 'validateEncounterRecord(record): is a record of kind "encounter" valid (waves of creatures in order)? Draft proposal 0007: implement only if you read encounters. Match `ok`; matching `first_error_path` is optional.',
  cases: fixtureSection('encounter', 'encounter-validate', validateEncounterRecord),
});
writeFileSync(new URL('worlds/pond.world.json', here), readFileSync(new URL('pond.world.json', pkg), 'utf8'));
out('cases/chunk-validate.json', {
  section: 'chunk-validate', spec: SPEC + 'world.md#big-worlds-chunks',
  description: 'validateChunk(chunk, main): is a chunk record valid for its main world record (input.world)? Match `ok`; matching `first_error_path` is optional.',
  cases: fixtureSection('chunk', 'chunk-validate', (r) => validateChunk(r, worlds.pond), { world: 'worlds/pond.world.json' }),
});

// ---- caps: the limits every reader applies (docs/content.md#limits) ----
out('cases/caps.json', {
  section: 'caps', spec: SPEC + 'content.md#limits',
  description: 'The limits table. Use these numbers: check `bytes` (UTF-8 size of the record text) before parsing; lengths are in UTF-16 code units (JavaScript string length). Compare each `expect` to your constant.',
  cases: Object.entries(LIMITS).map(([name, value]) => ({ name, input: name, expect: value })),
});

// ---- ed25519: RFC 8032 section 7.1 tests 1-3, plus tampering ----
const rfc = [
  ['d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a', '', 'e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b'],
  ['3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c', '72', '92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00'],
  ['fc51cd8e6218a1a38da47ed00230f0580816ed13ba3303ac5deb911548908025', 'af82', '6291d657deec24024827e69c3abe01a30ce548a284743a445e3680d7db5ac3ac18ff9b538d16f290ae67f760984dc6594a7c15e9716ed28dc027beceea1ec40a'],
];
const flip = (hex: string, byte: number) => { const b = Buffer.from(hex, 'hex'); b[byte] ^= 1; return b.toString('hex'); };
const edCases: any[] = [];
rfc.forEach(([pub, msg, sig], i) => {
  edCases.push({ name: `rfc8032-${i + 1}`, input: { pub, msg, sig }, expect: true });
  edCases.push({ name: `rfc8032-${i + 1} sig tampered`, input: { pub, msg, sig: flip(sig, 40) }, expect: false });
  edCases.push({ name: `rfc8032-${i + 1} message changed`, input: { pub, msg: msg + '00', sig }, expect: false });
});
out('cases/ed25519.json', {
  section: 'ed25519', spec: 'https://www.rfc-editor.org/rfc/rfc8032',
  description: 'verify(pub, msg, sig): Ed25519 signature check. All values are hex. Needed to check relay witnesses.',
  cases: edCases,
});

// ---- witness + takeout: a fixed test relay signs seeds; take-outs are checked against the pond ----
const priv = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.alloc(32, 7)]), format: 'der', type: 'pkcs8' });
const relayKey = createPublicKey(priv).export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64url');
const pond = worlds.pond;
const pondRef = worldRef(pond);
const at = '2026-12-01T12:00:00.000Z';
const handle = 'p-test01';

out('cases/witness-message.json', {
  section: 'witness-message', spec: SPEC + 'relay.md',
  description: 'witnessMessage(world, handle, verb, target, seed, at): the exact text a relay signs. Lines joined by "\\n"; a null target is an empty line.',
  cases: [
    { name: 'with target', input: { world: pondRef, handle, verb: 'fish', target: 'pond', seed: 'relay-test-2', at } },
    { name: 'null target', input: { world: pondRef, handle, verb: 'look', target: null, seed: 's', at } },
    { name: 'unicode', input: { world: 'custard-savanna/world:the-savanna', handle: 'p-ñandú', verb: 'fish', target: 'waterhole', seed: '🐟', at } },
  ].map((c) => ({ ...c, expect: witnessMessage(c.input) })),
});

let o: any; let s = '';
for (let i = 0; ; i++) { s = `relay-test-${i}`; o = roll(pond, 'pond-catch', s); if (!o.nothing && o.size) break; }
const msg = witnessMessage({ world: pondRef, handle, verb: 'fish', target: 'pond', seed: s, at });
o.witness = { by: relayKey, at, sig: sign(null, Buffer.from(msg), priv).toString('base64url'), target: 'pond', world: pondRef };
const now = new Date(at);
const good = makeTakeout(pond, o, { game: 'conformance', author: handle, now });
const plain = makeTakeout(pond, { ...o, witness: undefined }, { game: 'conformance', author: handle, now });
const clone = (x: any) => structuredClone(x);
const edited = clone(good); edited.body.size.value += 5; if (edited.body.thing.components?.size) edited.body.thing.components.size.value += 5;
const badsig = clone(good); { const b = Buffer.from(badsig.body.derive.witness.sig, 'base64url'); b[10] ^= 1; badsig.body.derive.witness.sig = b.toString('base64url'); }
const otherplayer = clone(good); otherplayer.origin.author = 'p-someone-else';
const wrongworld = clone(good); wrongworld.body.derive.from = wrongworld.origin.parent = 'some-game/world:elsewhere';
const viaSui = clone(good); viaSui.body.derive.from = viaSui.origin.parent = 'sui:0xbc52000000000000000000000000000000000000000000000000000000050b';
const withVerb = clone(good); withVerb.body.derive.witness.verb = 'fish';
const otherVerb = clone(good); { const m = witnessMessage({ world: pondRef, handle, verb: 'use', target: 'pond', seed: s, at }); otherVerb.body.derive.witness = { ...otherVerb.body.derive.witness, verb: 'use', sig: sign(null, Buffer.from(m), priv).toString('base64url') }; }
const verbMismatch = clone(good); verbMismatch.body.derive.witness.verb = 'use';
const notTakeout = { schema: 'continuum.content/0', game: 'x', kind: 'run', id: 'r', name: 'r', origin: { author: 'a' }, body: {}, published: at };

const tcases: any[] = [];
const add = async (name: string, record: any, opts: { world?: boolean; known_refs?: string[]; trusted?: string[] } = {}) => {
  const w = opts.world === false ? null : pond;
  const c = checkTakeout(record, w, opts.known_refs ?? []);
  const wit = await verifyTakeoutWitness(record, opts.trusted);
  tcases.push({
    name,
    input: { record, world: opts.world === false ? null : 'worlds/pond.world.json', known_refs: opts.known_refs ?? [], trusted: opts.trusted ?? null },
    expect: { ok: c.ok, checked: c.checked, witness: wit.ok },
  });
};
await add('good: re-rolls and the relay signed it', good);
await add('plain: re-rolls, player picked the seed', plain);
await add('edited size', edited);
await add('bad relay signature', badsig);
await add('signed for a different player', otherplayer);
await add('claims a different world', wrongworld);
await add('world not loaded: a claim, not checked', good, { world: false });
await add('sui: name for the world, listed as known', viaSui, { known_refs: [viaSui.body.derive.from] });
await add('sui: name for the world, not known', viaSui);
await add('trusted relay', good, { trusted: [relayKey] });
await add('untrusted relay', good, { trusted: ['not-this-relay'] });
await add('witness names its verb (fish)', withVerb);
await add('witness for another verb, signed for it', otherVerb);
await add('witness claims another verb than it was signed for', verbMismatch);
await add('not a take-out', notTakeout);
out('cases/takeout.json', {
  section: 'takeout', spec: SPEC + 'takeout.md',
  description: 'checkTakeout(record, world|null, known_refs) → match ok and checked. verifyTakeoutWitness(record, trusted|null) → match witness. The test relay key is in `relay_key`.',
  relay_key: relayKey,
  cases: tcases,
});
// ---- license: the optional envelope field, and what others may do ----
const licenseInputs: unknown[] = ['CC0-1.0', 'CC-BY-4.0', 'CC-BY-2.0', 'CC-BY-2.5', 'CC-BY-SA-4.0', 'CC-BY-SA-2.0', 'CC-BY-NC-4.0', 'MIT', 'Apache-2.0', 'Unlicense', 'LicenseRef-ask-first',
  'LicenseRef-', 'CC BY 4.0', '', '-MIT', 'x'.repeat(65), 'cc0-1.0', null, 42];
out('cases/license.json', {
  section: 'license', spec: SPEC + 'content.md#license',
  description: 'For a record\'s `license` value: valid = is it a well-formed SPDX id or LicenseRef-<name> (non-strings are invalid); reuse = free | credit | share-alike | ask (anything invalid or unknown is ask). Ids are case-sensitive.',
  cases: licenseInputs.map((input) => ({ name: JSON.stringify(input)?.slice(0, 24) ?? String(input), input, expect: { valid: isLicense(input), reuse: reuseOf(input) } })),
});

// ---- layout: continuum.layout/0, worlds on a grid for block/voxel/tile games ----
const layoutWorlds: [string, any][] = [
  ['pond', pond],
  ['savanna', worlds.savanna],
  ['lantern-mine', JSON.parse(readFileSync(new URL('../examples/worlds/lantern-mine.world.json', import.meta.url), 'utf8'))],
  ['minimal', JSON.parse(readFileSync(new URL('../packages/world/fixtures/valid/minimal.world.json', import.meta.url), 'utf8'))],
];
{
  // Edge cases: a crowded hub (slides past taken spots), unreachable places, things without `at`, counts, corners.
  // Every case is a valid world; layoutWorld is only defined for valid worlds.
  const thing = (id: string, is: string, extra: any = {}) => ({ id, is, name: id, description: id, ...extra });
  const place = (id: string, size: string, exits: any[], things: any[] = []) => ({ id, name: id, description: id, size, exits, things });
  layoutWorlds.push(['edges', {
    schema: 'continuum.content/0', game: 'conformance', kind: 'world', id: 'edges', name: 'Edges',
    origin: { author: 'conformance', parent: null, game: 'conformance' }, published: '2026-12-02T00:00:00Z',
    body: { world: 'continuum.world/0', vocab: 'continuum.vocab/0', description: 'Layout edge cases.', rating: 'everyone', start: 'hub',
      places: [
        place('hub', 'large', [{ to: 'a', dir: 'n', description: 'a' }, { to: 'b', dir: 'up', description: 'b' }, { to: 'c', description: 'c' }, { to: 'd', dir: 'w', description: 'd' }],
          [thing('t1', 'rock'), thing('t2', 'plant', { count: 9 }), thing('t3', 'edges/gizmo', { like: 'item' }), thing('t5', 'water', { at: { x: 1, y: 0 } })]),
        place('a', 'small', [{ to: 'hub', dir: 's', description: 'hub' }]),
        place('b', 'medium', [{ to: 'hub', dir: 'down', description: 'hub' }], [thing('b1', 'ground', { at: { x: 0.5, y: 0.5 } })]),
        place('c', 'small', [{ to: 'a', dir: 'e', description: 'a' }]),
        place('d', 'small', []),
        place('lost1', 'small', []),
        place('lost2', 'large', [{ to: 'lost1', dir: 'n', description: 'x' }]),
      ],
      doors: [{ id: 'gate', place: 'hub', description: 'gate' }, { id: 'side', place: 'd', at: { x: 0, y: 1 }, description: 'side' }] },
  }]);
}
out('cases/layout.json', {
  section: 'layout', spec: SPEC + 'layout.md',
  description: 'Lay a world out on a grid: input is a world record, expect is the whole layout (places, paths, things, bounds). Compare as JSON values (key order does not matter; array order does).',
  cases: layoutWorlds.map(([name, w]) => ({ name, input: w, expect: layoutWorld(w) })),
});

// ---- server-relay (draft 0010): game servers meeting in a shared place ----
const srvKey = (fill: number) => {
  const k = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.alloc(32, fill)]), format: 'der', type: 'pkcs8' });
  return { k, pub: createPublicKey(k).export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64url') };
};
const birdpals = srvKey(11), pixelhop = srvKey(12), stranger = srvKey(13);
const placeList = { schema: 'continuum.place/0', place: pondRef, servers: [{ name: 'birdpals', key: birdpals.pub }, { name: 'pixel-hop', key: pixelhop.pub }] };
const envAt = '2026-12-08T20:00:00Z';
const env = (from: string, key: { k: any }, n: number, body: unknown, extra: Record<string, unknown> = {}) => {
  const e: any = { v: 'continuum.server/0', place: pondRef, from, n, at: envAt, body: typeof body === 'string' ? body : JSON.stringify(body), ...extra };
  e.sig = sign(null, Buffer.from(serverMessage(e)), key.k).toString('base64url');
  return e;
};
const move = { t: 'move', player: 'pip', place: 'dock', at: { x: 0.5, y: 0.6 } };
const envCases: [string, any, number][] = [
  ['signed by a listed server', env('birdpals', birdpals, 1, move), -1],
  ['unsigned', (() => { const e = env('birdpals', birdpals, 1, move); delete e.sig; return e; })(), -1],
  ['for another place', (() => { const e: any = { v: 'continuum.server/0', place: 'custard-savanna/world:the-savanna', from: 'birdpals', n: 1, at: envAt, body: JSON.stringify(move) }; e.sig = sign(null, Buffer.from(serverMessage(e)), birdpals.k).toString('base64url'); return e; })(), -1],
  ['from a server the place does not list', env('stranger', stranger, 1, move), -1],
  ['signed with another server\'s key', env('birdpals', pixelhop, 1, move), -1],
  ['body changed after signing', { ...env('birdpals', birdpals, 1, move), body: JSON.stringify({ ...move, place: 'forest' }) }, -1],
  ['counter not above the last one seen', env('birdpals', birdpals, 5, move), 5],
  ['counter above the last one seen', env('pixel-hop', pixelhop, 6, move), 5],
  ['signed, but the body is not a message', env('birdpals', birdpals, 1, '[1,2]'), -1],
  ['negative counter', { ...env('birdpals', birdpals, 1, move), n: -1 }, -1],
];
const envResults = [];
for (const [name, e, lastN] of envCases) {
  const r = await checkServerEnvelope(e, placeList as any, lastN);
  envResults.push({ name, input: { envelope: e, last_n: lastN }, expect: r.ok ? { ok: true, t: r.body.t } : { ok: false, error: r.error } });
}
const rules = ['look', 'fish', 'emote'];
const visitorCases = [
  ['move always applies', { t: 'move', player: 'pip@birdpals', place: 'dock' }],
  ['enter always applies', { t: 'enter', player: 'pip@birdpals' }],
  ['a listed verb applies', { t: 'act', player: 'pip@birdpals', verb: 'fish', target: 'pond' }],
  ['a verb not listed is ignored', { t: 'act', player: 'pip@birdpals', verb: 'attack', target: 'mika@pixel-hop' }],
  ['a namespaced verb not listed is ignored', { t: 'act', player: 'pip@birdpals', verb: 'birdpals/trade' }],
  ['an unknown message is ignored', { t: 'trade', player: 'pip@birdpals' }],
  ['an act with no verb is ignored', { t: 'act', player: 'pip@birdpals' }],
].map(([name, msg]) => ({ name, input: { rules, message: msg }, expect: visitorAction(rules, msg as any) }));
const addrCases = [
  ['id and server', 'pip', 'birdpals'], ['bad id', 'Pip!', 'birdpals'], ['bad server', 'pip', 'Bird Pals'],
].map(([name, id, server]) => ({ name, input: { id, server }, expect: playerAddress(id, server) }));
const homeCases = ['pip@birdpals', 'mika@pixel-hop', 'pip', 'pip@', 'a@b@c'].map((a) => ({ name: a, input: a, expect: homeServer(a) }));
// one relay seed, witnessed for a visitor, rolls the same catch in every server's game
let srvSeed = ''; let srvRoll: any;
// join freshness (0010 amendment): the relay's nonce for this connection, and `at` within JOIN_WINDOW_S
const joinNow = '2026-12-11T21:00:00Z', NONCE = 'q7Rk2mZ0x9Lw4Tn1Bv8Ycg';
const joinCases = [
  { name: 'right nonce, now', input: { body: { t: 'join', visitors: [], nonce: NONCE }, at: joinNow, nonce: NONCE, now: joinNow, legacy: false } },
  { name: 'right nonce, 59 s late', input: { body: { t: 'join', visitors: [], nonce: NONCE }, at: '2026-12-11T20:59:01Z', nonce: NONCE, now: joinNow, legacy: false } },
  { name: 'right nonce, 61 s late', input: { body: { t: 'join', visitors: [], nonce: NONCE }, at: '2026-12-11T20:58:59Z', nonce: NONCE, now: joinNow, legacy: false } },
  { name: 'right nonce, 61 s ahead', input: { body: { t: 'join', visitors: [], nonce: NONCE }, at: '2026-12-11T21:01:01Z', nonce: NONCE, now: joinNow, legacy: false } },
  { name: 'another connection\'s nonce (a replay)', input: { body: { t: 'join', visitors: [], nonce: 'AAAAAAAAAAAAAAAAAAAAAA' }, at: joinNow, nonce: NONCE, now: joinNow, legacy: false } },
  { name: 'no nonce', input: { body: { t: 'join', visitors: [] }, at: joinNow, nonce: NONCE, now: joinNow, legacy: false } },
  { name: 'no nonce, legacy allowed', input: { body: { t: 'join', visitors: [] }, at: '2020-01-01T00:00:00Z', nonce: NONCE, now: joinNow, legacy: true } },
  { name: 'wrong nonce, legacy allowed', input: { body: { t: 'join', visitors: [], nonce: 'x' }, at: joinNow, nonce: NONCE, now: joinNow, legacy: true } },
  { name: 'nonce not a string', input: { body: { t: 'join', visitors: [], nonce: 7 }, at: joinNow, nonce: NONCE, now: joinNow, legacy: false } },
].map((c) => ({ ...c, expect: checkJoin(c.input.body, c.input.at, c.input.nonce, Date.parse(c.input.now), c.input.legacy) }));
// can_travel: step through a door's link only if the game declared it can open that world; else draw a sign
const opens = ['suikoi/*', 'custard-savanna/world:the-savanna', 'walrus:*'];
const travelCases = [
  { name: 'a world of a game it opens', input: { link: { world: 'suikoi/world:the-pond', door: 'dock-door' }, opens } },
  { name: 'an exact world it opens', input: { link: { world: 'custard-savanna/world:the-savanna', door: 'pond-gate' }, opens } },
  { name: 'another world of that game', input: { link: { world: 'custard-savanna/world:the-jungle', door: 'gate' }, opens } },
  { name: 'any walrus world', input: { link: { world: 'walrus:AbC123', door: 'd' }, opens } },
  { name: 'a sui world (not declared)', input: { link: { world: 'sui:0x12', door: 'd' }, opens } },
  { name: 'declares nothing', input: { link: { world: 'suikoi/world:the-pond', door: 'dock-door' }, opens: [] } },
  { name: 'declares everything', input: { link: { world: 'sui:0x12', door: 'd' }, opens: ['*'] } },
  { name: 'no door', input: { link: { world: 'suikoi/world:the-pond' }, opens: ['*'] } },
  { name: 'not a link', input: { link: null, opens: ['*'] } },
  { name: 'prefix is not a game', input: { link: { world: 'suikoi-evil/world:x', door: 'd' }, opens } },
].map((c) => ({ ...c, expect: canTravel(c.input.link, c.input.opens) }));
for (let i = 0; ; i++) { srvSeed = `server-relay-${i}`; srvRoll = roll(pond, 'pond-catch', srvSeed); if (!srvRoll.nothing) break; }
out('cases/server-relay.json', {
  section: 'server-relay', spec: SPEC + 'proposals/0010-server-relay.md',
  description: 'Draft 0010: game servers in a shared place. message: serverMessage(place, from, n, at, body), the text a server signs. envelope: checkServerEnvelope(envelope, place list, last counter seen) → ok (and the body\'s t) or the first error, in the order malformed, unsigned, wrong-place, unknown-server, bad-signature, replay, bad-body (keys are raw Ed25519, base64url). visitor: visitorAction(rules, message) → apply or ignore. address: playerAddress(id, server); home: homeServer(address). join: checkJoin(body, at, this connection\'s nonce, now, legacy allowed) → {ok} or {ok: false, error: stale-join} (0010 amendment; window 60 s). travel: canTravel(link, opens) → step through, or false = draw a sign. same-roll: every server rolls the witnessed seed with the world\'s table and gets the same outcome (as the roll section).',
  place: placeList,
  cases: [
  ...[
    { name: 'move', input: { place: pondRef, from: 'birdpals', n: 1, at: envAt, body: JSON.stringify(move) } },
    { name: 'unicode body', input: { place: pondRef, from: 'pixel-hop', n: 42, at: envAt, body: '{"t":"say","player":"mika","text":"🐟 ñ"}' } },
  ].map((c) => ({ group: 'message', ...c, expect: serverMessage(c.input) })),
  ...envResults.map((c) => ({ group: 'envelope', ...c })),
  ...visitorCases.map((c) => ({ group: 'visitor', ...c })),
  ...addrCases.map((c) => ({ group: 'address', ...c })),
  ...homeCases.map((c) => ({ group: 'home', ...c })),
  ...joinCases.map((c) => ({ group: 'join', ...c })),
  ...travelCases.map((c) => ({ group: 'travel', ...c })),
  ...[{ name: 'a catch witnessed for pip@birdpals, rolled by birdpals and by pixel-hop', input: { world: 'worlds/pond.world.json', table: 'pond-catch', seed: srvSeed, servers: ['birdpals', 'pixel-hop'] }, expect: { entry: srvRoll.entry, size: srvRoll.size?.value ?? null } }].map((c) => ({ group: 'same-roll', ...c })),
  ],
});

// ---- model-read: a thing's model files (.vox, .glb) into voxels ----
// Files are built here, byte by byte, so the kit needs no binary fixtures.
type G = { sx: number; sy: number; sz: number; cells: Uint8Array; palette: number[] };
const grid = (sx: number, sy: number, sz: number, palette: number[], put: (set: (x: number, y: number, z: number, c: number) => void) => void): G => {
  const cells = new Uint8Array(sx * sy * sz);
  put((x, y, z, c) => { cells[(y * sz + z) * sx + x] = c; });
  return { sx, sy, sz, cells, palette };
};
const u32 = (v: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0); return b; };
const chunk = (id: string, content: Buffer, children = Buffer.alloc(0)) => Buffer.concat([Buffer.from(id, 'latin1'), u32(content.length), u32(children.length), content, children]);
// .vox as docs/vocabulary.md says to write one (Z up), or Y up as-is with zUp false
function voxFile(g: G, o: { zUp?: boolean; rgba?: boolean; extra?: Buffer[]; version?: number } = {}) {
  const zUp = o.zUp ?? true;
  const xyzi: number[] = [];
  for (let y = 0; y < g.sy; y++) for (let z = 0; z < g.sz; z++) for (let x = 0; x < g.sx; x++) {
    const c = g.cells[(y * g.sz + z) * g.sx + x];
    if (c) xyzi.push(...(zUp ? [x, g.sz - 1 - z, y, c] : [x, y, z, c]));
  }
  const size = zUp ? [g.sx, g.sz, g.sy] : [g.sx, g.sy, g.sz];
  const rgba = Buffer.alloc(1024);
  g.palette.forEach((c, i) => { rgba[4 * i] = (c >> 16) & 255; rgba[4 * i + 1] = (c >> 8) & 255; rgba[4 * i + 2] = c & 255; rgba[4 * i + 3] = 255; });
  const kids = Buffer.concat([...(o.extra ?? []), chunk('SIZE', Buffer.concat(size.map(u32))), chunk('XYZI', Buffer.concat([u32(xyzi.length / 4), Buffer.from(xyzi)])), ...(o.rgba === false ? [] : [chunk('RGBA', rgba)])]);
  return Buffer.concat([Buffer.from('VOX ', 'latin1'), u32(o.version ?? 150), chunk('MAIN', Buffer.alloc(0), kids)]);
}
// .glb of a grid's outside faces, as ports/cpp write_glb builds it (float32, linear vertex colours)
const f32 = (v: number) => Math.fround(v);
const lin = (c: number) => { const v = f32(c / 255); return f32(v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); };
function gridMesh(g: G, cell: number) {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const at = (x: number, y: number, z: number) => (x < 0 || y < 0 || z < 0 || x >= g.sx || y >= g.sy || z >= g.sz ? 0 : g.cells[(y * g.sz + z) * g.sx + x]);
  const dirs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  for (let y = 0; y < g.sy; y++) for (let z = 0; z < g.sz; z++) for (let x = 0; x < g.sx; x++) {
    const c = at(x, y, z); if (!c) continue;
    const rgb = g.palette[c - 1];
    for (const d of dirs) {
      if (at(x + d[0], y + d[1], z + d[2])) continue;
      const axis = d[0] ? 0 : d[1] ? 1 : 2, sign = d[0] + d[1] + d[2];
      let u = (axis + 1) % 3, v = (axis + 2) % 3; if (sign < 0) [u, v] = [v, u];
      const base = [x, y, z]; if (sign > 0) base[axis] += 1;
      const first = pos.length / 3;
      for (let k = 0; k < 4; k++) {
        const p = [...base]; if (k === 1 || k === 2) p[u] += 1; if (k === 2 || k === 3) p[v] += 1;
        pos.push(f32((p[0] - g.sx / 2) * cell), f32(p[1] * cell), f32((p[2] - g.sz / 2) * cell));
        col.push(lin((rgb >> 16) & 255), lin((rgb >> 8) & 255), lin(rgb & 255));
      }
      idx.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
  }
  return { pos, col, idx };
}
type GlbOpts = { indexType?: 5121 | 5123 | 5125 | 'none'; colour?: 'float' | 'u8x4' | 'none'; factor?: number[]; node?: any; extraNodes?: any[]; sparse?: boolean; external?: boolean; badIndex?: boolean; noScene?: boolean; mode?: number };
function glbFile(mesh: { pos: number[]; col: number[]; idx: number[] }, o: GlbOpts = {}) {
  const parts: Buffer[] = []; let off = 0;
  const views: any[] = [], accessors: any[] = [];
  const add = (buf: Buffer, acc: any) => { const pad = (4 - (off % 4)) % 4; if (pad) { parts.push(Buffer.alloc(pad)); off += pad; } views.push({ buffer: 0, byteOffset: off, byteLength: buf.length }); parts.push(buf); off += buf.length; accessors.push({ bufferView: views.length - 1, ...acc }); return accessors.length - 1; };
  const fl = (a: number[]) => { const b = Buffer.alloc(a.length * 4); a.forEach((v, i) => b.writeFloatLE(v, i * 4)); return b; };
  let { pos, col, idx } = mesh;
  if (o.indexType === 'none') { pos = idx.flatMap((i) => pos.slice(i * 3, i * 3 + 3)); col = idx.flatMap((i) => col.slice(i * 3, i * 3 + 3)); idx = []; }
  const lo = [0, 1, 2].map((a) => Math.min(...pos.filter((_, i) => i % 3 === a))), hi = [0, 1, 2].map((a) => Math.max(...pos.filter((_, i) => i % 3 === a)));
  const attributes: any = { POSITION: add(fl(pos), { componentType: 5126, count: pos.length / 3, type: 'VEC3', min: lo, max: hi }) };
  if (o.sparse) accessors[attributes.POSITION].sparse = { count: 1, indices: { bufferView: 0, componentType: 5125 }, values: { bufferView: 0 } };
  if ((o.colour ?? 'float') === 'float') attributes.COLOR_0 = add(fl(col), { componentType: 5126, count: col.length / 3, type: 'VEC3' });
  else if (o.colour === 'u8x4') { const b = Buffer.alloc(col.length / 3 * 4); for (let i = 0; i < col.length / 3; i++) { for (let c = 0; c < 3; c++) b[i * 4 + c] = Math.round(col[i * 3 + c] * 255); b[i * 4 + 3] = 255; } attributes.COLOR_0 = add(b, { componentType: 5121, normalized: true, count: col.length / 3, type: 'VEC4' }); }
  const prim: any = { attributes, material: 0 };
  if (o.mode !== undefined) prim.mode = o.mode;
  if (idx.length) {
    const t = o.indexType ?? 5125, n = t === 5121 ? 1 : t === 5123 ? 2 : 4;
    const ix = o.badIndex ? [...idx.slice(0, -1), pos.length / 3] : idx;
    const b = Buffer.alloc(ix.length * n); ix.forEach((v, i) => (n === 1 ? b.writeUInt8(v, i) : n === 2 ? b.writeUInt16LE(v, i * 2) : b.writeUInt32LE(v, i * 4)));
    prim.indices = add(b, { componentType: t, count: ix.length, type: 'SCALAR' });
  }
  let bin = Buffer.concat(parts); const bpad = (4 - (bin.length % 4)) % 4; bin = Buffer.concat([bin, Buffer.alloc(bpad)]);
  const nodes = [{ mesh: 0, ...(o.node ?? {}) }, ...(o.extraNodes ?? [])];
  const gl: any = {
    asset: { version: '2.0', generator: 'continuum conformance' }, scene: 0, scenes: [{ nodes: o.noScene ? [] : [nodes.length > 1 && o.extraNodes ? nodes.length - 1 : 0] }], nodes,
    meshes: [{ primitives: [prim] }], materials: [{ pbrMetallicRoughness: { baseColorFactor: o.factor ?? [1, 1, 1, 1] } }],
    buffers: [o.external ? { byteLength: bin.length, uri: 'model.bin' } : { byteLength: bin.length }], bufferViews: views, accessors,
  };
  let js = Buffer.from(JSON.stringify(gl)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const body = Buffer.concat([u32(js.length), Buffer.from('JSON', 'latin1'), js, u32(bin.length), Buffer.from('BIN\0', 'latin1'), bin]);
  return Buffer.concat([Buffer.from('glTF', 'latin1'), u32(2), u32(12 + body.length), body]);
}
// the sculpture ports/cpp/tests/write.cpp writes: a red column with a grey cap, one grey cube off it
const statue = grid(4, 6, 2, [0xea6969, 0xc8c8cb], (set) => { for (let y = 0; y < 5; y++) set(1, y, 0, 1); set(1, 5, 0, 2); set(2, 5, 1, 2); });
const tight = grid(2, 6, 2, [0xea6969, 0xc8c8cb], (set) => { for (let y = 0; y < 5; y++) set(0, y, 0, 1); set(0, 5, 0, 2); set(1, 5, 1, 2); });
const blob = grid(3, 3, 3, [0x3a7d44, 0x6b4226, 0xf2d16b], (set) => { for (let x = 0; x < 3; x++) for (let z = 0; z < 3; z++) set(x, 0, z, 2); set(1, 1, 1, 1); set(0, 1, 2, 1); set(1, 2, 1, 3); });
const sum = (r: any) => (r.ok ? { ok: true, ...gridSummary(r.grid, fnv1a32) } : { ok: false, error: r.error });
const b64 = (b: Buffer) => b.toString('base64');
const voxCases: any[] = [
  ['Z up, as written for a Y-up game', voxFile(statue), 'z'],
  ['Y up as-is', voxFile(statue, { zUp: false }), 'y'],
  ['Z up file read as Y up (stays as the file has it)', voxFile(statue), 'y'],
  ['no RGBA chunk: default palette', voxFile(blob, { rgba: false }), 'z'],
  ['version 200 and scene chunks before the model', voxFile(blob, { version: 200, extra: [chunk('nTRN', Buffer.alloc(28)), chunk('PACK', u32(1))] }), 'z'],
  ['two models: the first one', Buffer.concat([voxFile(blob).subarray(0, 8), chunk('MAIN', Buffer.alloc(0), Buffer.concat([chunk('SIZE', Buffer.concat([3, 3, 3].map(u32))), chunk('XYZI', Buffer.concat([u32(1), Buffer.from([0, 0, 0, 1])])), chunk('SIZE', Buffer.concat([1, 1, 1].map(u32))), chunk('XYZI', Buffer.concat([u32(1), Buffer.from([0, 0, 0, 2])]))]))]), 'y'],
  ['same cell twice: the later voxel wins', Buffer.concat([voxFile(blob).subarray(0, 8), chunk('MAIN', Buffer.alloc(0), Buffer.concat([chunk('SIZE', Buffer.concat([2, 2, 2].map(u32))), chunk('XYZI', Buffer.concat([u32(3), Buffer.from([0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 5])]))]))]), 'y'],
  ['not a vox file', Buffer.from('glTF0000000000000000000000'), 'y'],
  ['truncated chunk', voxFile(statue).subarray(0, 50), 'y'],
  ['voxel count larger than the chunk', (() => { const b = Buffer.from(voxFile(statue)); b.writeUInt32LE(9999, 56); return b; })(), 'y'],
  ['voxel outside the size', Buffer.concat([voxFile(blob).subarray(0, 8), chunk('MAIN', Buffer.alloc(0), Buffer.concat([chunk('SIZE', Buffer.concat([2, 2, 2].map(u32))), chunk('XYZI', Buffer.concat([u32(1), Buffer.from([2, 0, 0, 1])]))]))]), 'y'],
  ['size over 256', Buffer.concat([voxFile(blob).subarray(0, 8), chunk('MAIN', Buffer.alloc(0), Buffer.concat([chunk('SIZE', Buffer.concat([257, 2, 2].map(u32))), chunk('XYZI', u32(0))]))]), 'y'],
  ['no model', Buffer.concat([voxFile(blob).subarray(0, 8), chunk('MAIN', Buffer.alloc(0), chunk('RGBA', Buffer.alloc(1024)))]), 'y'],
].map(([name, bytes, up]: any) => ({ group: 'vox', name, input: { vox: b64(bytes), up }, expect: sum(readVox(new Uint8Array(bytes), up)) }));
const cellM = 0.03125;
const statueMesh = gridMesh(statue, cellM), blobMesh = gridMesh(blob, 0.1);
const glbCases: any[] = [
  ['grid faces (as ports/cpp writes them) back to the same voxels', glbFile(statueMesh), cellM],
  ['u16 indices, u8 normalized RGBA colours', glbFile(statueMesh, { indexType: 5123, colour: 'u8x4' }), cellM],
  ['u8 indices', glbFile(blobMesh, { indexType: 5121 }), 0.1],
  ['no indices', glbFile(blobMesh, { indexType: 'none' }), 0.1],
  ['no vertex colours: the material colour', glbFile(blobMesh, { colour: 'none', factor: [0.2, 0.5, 0.1, 1] }), 0.1],
  ['vertex colours times the material colour', glbFile(blobMesh, { factor: [0.5, 1, 1, 1] }), 0.1],
  ['a parent node turns the mesh a quarter turn and moves it', glbFile(blobMesh, { extraNodes: [{ children: [0], rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2], translation: [3, 0, -2] }] }), 0.1],
  ['a node matrix doubling the size', glbFile(blobMesh, { node: { matrix: [2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1] } }), 0.1],
  ['coarser cells than the model', glbFile(statueMesh), cellM * 2],
  ['points (mode 0) draw nothing', glbFile(blobMesh, { mode: 0 }), 0.1],
  ['empty scene', glbFile(blobMesh, { noScene: true }), 0.1],
  ['not a glb file', voxFile(blob), 0.1],
  ['length field wrong', (() => { const b = Buffer.from(glbFile(blobMesh)); b.writeUInt32LE(b.length + 4, 8); return b; })(), 0.1],
  ['external buffer', glbFile(blobMesh, { external: true }), 0.1],
  ['sparse accessor', glbFile(blobMesh, { sparse: true }), 0.1],
  ['index out of range', glbFile(blobMesh, { badIndex: true }), 0.1],
  ['too many cells for the cell size', glbFile(blobMesh), 0.001],
  ['cell size zero', glbFile(blobMesh), 0],
].map(([name, bytes, cell]: any) => ({ group: 'glb', name, input: { glb: b64(bytes), cell_m: cell }, expect: sum(glbToVoxels(new Uint8Array(bytes), cell)) }));
{ // the reference must read back what it wrote: guard the kit itself
  const want = gridSummary(tight, fnv1a32), back = glbCases[0].expect;
  if (JSON.stringify(want) !== JSON.stringify({ size: back.size, count: back.count, cells: back.cells, colors: back.colors })) throw new Error('model-read: glb round trip changed the voxels');
  const vz = voxCases[0].expect, vs = gridSummary(statue, fnv1a32);
  if (JSON.stringify(vs) !== JSON.stringify({ size: vz.size, count: vz.count, cells: vz.cells, colors: vz.colors })) throw new Error('model-read: vox round trip changed the voxels');
}
out('cases/model-read.json', {
  section: 'model-read', spec: SPEC + 'vocabulary.md#components',
  description: 'Reading a thing\'s model files into a Y-up voxel grid (cells[(y*sz+z)*sx+x], 0 empty, else a palette index). vox: readVox(bytes, up) with up the file\'s axis ("z": file voxel (x,y,z) of size (X,Y,Z) -> grid (x, z, Y-1-y)); first model only; later voxels win; default palette without RGBA. glb: glbToVoxels(bytes, cell_m): default scene, node matrix/TRS, triangle primitives, float POSITION, u8/u16/u32 indices, COLOR_0 (float, or normalized u8/u16) times baseColorFactor, linear -> sRGB 8-bit (round). Each triangle is cut into k x k pieces (k = max(1, ceil(longest edge / (cell_m/2)))); the centre of each piece (barycentric ((i+1/3)/k, (j+1/3)/k) and, if i+j<k-1, ((i+2/3)/k, (j+2/3)/k)) moved cell_m/2 against the face normal marks cell floor((p - lowest vertex corner)/cell_m), surface only; the first triangle to mark a cell sets its colour (its first vertex\'s); palette in order of first use; the grid is the box of marked cells. Inputs are base64. expect: ok, size [sx,sy,sz], count, cells = fnv1a32 of "x,y,z,#rrggbb;" for each voxel in y, z, x order, colors used (sorted); or ok false (error text optional to match). Caps: vox 4 MB, glb 16 MB, 256 cells per axis.',
  cases: [...voxCases, ...glbCases],
});

// ---- store: fetch and publish steps (the caller's HTTP code does the network) ----
const blobA = 'ZSPuTDL3epOq1FcIQpGLu-H2o66hjh_iTd_PUMCl5ac', blobB = 'IveTHLb_' + 'x'.repeat(35);
const custom = { aggregator: 'https://agg.example', publisher: 'https://pub.example', graphql: 'https://gql.example/graphql' };
const storeCases: any[] = [];
const sc = (group: string, name: string, input: any, expect: any) => storeCases.push({ group, name, input, expect });
for (const [name, ref, cfg] of [
  ['walrus', `walrus:${blobA}`], ['walrus, your aggregator', `walrus:${blobA}`, custom], ['walrus id too short', 'walrus:abc'],
  ['sui ContentRef', 'sui:0x1980cb84'], ['sui ContentRef, your GraphQL', 'sui:0x1980cb84', custom], ['sui id too long', 'sui:0x' + 'a'.repeat(65)],
  ['https', 'https://example.org/pond.world.json'], ['http (not https)', 'http://example.org/pond.world.json'],
  ['a file name', 'pond.world.json'], ['a sha256 suffix (draft 0001, not here)', `walrus:${blobA}#sha256-${'A'.repeat(43)}`], ['not a string', 42],
] as any[]) sc('ref-request', name, { ref, config: cfg ?? null }, refRequest(ref, cfg ?? {}));
for (const [name, answer] of [
  ['a ContentRef', JSON.stringify({ data: { object: { asMoveObject: { contents: { json: { blob_id: blobA, kind: 'world' } } } } } })],
  ['no such object', JSON.stringify({ data: { object: null } })],
  ['blob_id is not a blob id', JSON.stringify({ data: { object: { asMoveObject: { contents: { json: { blob_id: 'x' } } } } } })],
  ['GraphQL errors', JSON.stringify({ errors: [{ message: 'bad' }] })], ['not JSON', '<html>'],
]) sc('sui-answer', name, answer, suiBlob(answer));
for (const [name, status, bytes] of [['200, small', 200, 1200], ['200, exactly the cap', 200, 512 * 1024], ['200, over the cap', 200, 512 * 1024 + 1], ['404', 404, 9], ['500', 500, 0]] as any[])
  sc('record-answer', name, { status, bytes }, recordAnswer(status, bytes));
const chunked = { body: { chunks: [{ id: 'forest', ref: `walrus:${blobA}` }, { id: 'caves', ref: 'sui:0x1f' }, { id: 'bad', ref: 'file.json' }, { ref: `walrus:${blobB}` }, { id: 'web', ref: 'https://example.org/c.json' }] } };
sc('chunks', 'a world with chunks (bad refs and ids skipped)', chunked, chunkRefs(chunked));
sc('chunks', 'a world without chunks', { body: {} }, chunkRefs({ body: {} }));
for (const [name, epochs, cfg] of [['53 epochs', 53], ['1 epoch, your publisher', 1, custom], ['0 epochs', 0], ['54 epochs', 54], ['not whole', 5.5]] as any[])
  sc('upload-request', name, { epochs, config: cfg ?? null }, uploadRequest(epochs, cfg ?? {}));
for (const [name, status, answer] of [
  ['newly created', 200, JSON.stringify({ newlyCreated: { blobObject: { id: '0xabc', blobId: blobA, storage: { endEpoch: 659 } }, cost: 1 } })],
  ['already stored', 200, JSON.stringify({ alreadyCertified: { blobId: blobA, endEpoch: 640, event: {} } })],
  ['no end epoch', 200, JSON.stringify({ alreadyCertified: { blobId: blobA } })],
  ['no blob id', 200, JSON.stringify({ newlyCreated: { blobObject: {} } })],
  ['HTTP 500', 500, '{}'], ['not JSON', 200, 'ok'],
] as any[]) sc('upload-answer', name, { status, answer }, uploadAnswer(status, answer));
const stored = {
  'statue.glb': { sha256: 'A'.repeat(43), ref: `walrus:${blobA}`, endEpoch: 659 },
  'statue.vox': { sha256: 'B'.repeat(43), ref: `walrus:${blobB}`, endEpoch: 610 },
  'record.json': { sha256: 'C'.repeat(43), ref: `walrus:${blobB}`, endEpoch: null },
};
const files = [{ name: 'statue.glb', sha256: 'A'.repeat(43) }, { name: 'statue.vox', sha256: 'B'.repeat(43) }, { name: 'new.png', sha256: 'D'.repeat(43) }, { name: 'record.json', sha256: 'E'.repeat(43) }];
sc('plan', 'epoch 606: keep, renew (ends in 4), upload new, upload changed', { files, stored, epoch: 606, config: null }, publishPlan(files, stored, 606));
sc('plan', 'epoch 652: the far one is due too', { files, stored, epoch: 652, config: null }, publishPlan(files, stored, 652));
sc('plan', 'end unknown: renew', { files: [{ name: 'record.json', sha256: 'C'.repeat(43) }], stored, epoch: 606, config: null }, publishPlan([{ name: 'record.json', sha256: 'C'.repeat(43) }], stored, 606));
sc('plan', 'renew within 60', { files, stored, epoch: 606, config: { renewWithin: 60 } }, publishPlan(files, stored, 606, { renewWithin: 60 }));
sc('plan', 'a name like toString is just a name', { files: [{ name: 'toString', sha256: 'A'.repeat(43) }], stored, epoch: 606, config: null }, publishPlan([{ name: 'toString', sha256: 'A'.repeat(43) }], stored, 606));
const v1 = { schema: 'continuum.content/0', game: 'hiili', kind: 'thing', id: 's-1', origin: { author: 'p-1', parent: `walrus:${blobB}`, game: 'hiili' }, body: { v: 1 } };
const v2 = { ...v1, origin: { ...v1.origin }, body: { v: 2 } };
for (const [name, next, prev, ref] of [
  ['a new version', v2, v1, `walrus:${blobA}`], ['different id', { ...v2, id: 's-2' }, v1, `walrus:${blobA}`],
  ['parent changed', { ...v2, origin: { ...v1.origin, parent: null } }, v1, `walrus:${blobA}`], ['previous ref not fetchable', v2, v1, 'v1.json'],
  ['no origin', { ...v2, origin: undefined }, v1, `walrus:${blobA}`],
] as any[]) { const r = supersede(next, prev, ref); sc('supersede', name, { next, previous: prev, ref }, r.ok ? { ok: true, origin: r.record.origin } : r); }
for (const text of ['', 'abc', JSON.stringify(v1)]) sc('sha256', JSON.stringify(text.slice(0, 20)), text, await sha256b64url(new TextEncoder().encode(text)));
out('cases/store.json', {
  section: 'store', spec: SPEC + 'content.md#assets',
  description: 'Fetch and publish as pure steps; the game\'s own HTTP code does the network. ref-request: refRequest(ref, config) -> the request (method, url, body, headers; step "record" or "content-ref") or ok false. sui-answer: suiBlob(answer text) -> walrus: ref. record-answer: recordAnswer(status, bytes) (2xx and at most 512 KB). chunks: chunkRefs(world) -> [{id, ref}] in order. upload-request: uploadRequest(epochs, config) (1 to 53). upload-answer: uploadAnswer(status, answer text) -> ref, blobId, endEpoch (or null), fresh. plan: publishPlan(files, stored, epoch, config) -> upload / renew (ends within renewWithin, default 7, or unknown) / keep. supersede: supersede(next, previous, previousRef) -> the new origin, or ok false. sha256: base64url, no padding. Defaults: aggregator https://aggregator.walrus-testnet.walrus.space, publisher https://walrus-testnet-publisher.nodes.guru, graphql https://graphql.testnet.sui.io/graphql. Compare ok and every field shown; error text optional.',
  cases: storeCases,
});

// ---- credit (0011, accepted Dec 12): origin.credit, who or what to credit beyond author and parent ----
{
  const base = JSON.parse(readFileSync(new URL('../examples/things/moss-wolf.thing.json', import.meta.url), 'utf8'));
  const withCredit = (credit: any) => ({ ...base, origin: { ...base.origin, credit } });
  const ana = { name: 'Ana Reyes', role: 'made the model', link: 'https://example.org/ana', game: 'kit-mmo' };
  const cases: [string, any][] = [
    ['no credit (as before)', base],
    ['one name', withCredit([{ name: 'Ana Reyes' }])],
    ['name, role, link, game', withCredit([ana])],
    ['link to a record (walrus)', withCredit([{ name: 'The pond', link: 'walrus:ZSPuTDL3epOq1FcIQpGLu-H2o66hjh_iTd_PUMCl5ac' }])],
    ['link to a record (game/kind:id)', withCredit([{ name: 'Iron sword', link: 'kit-mmo/item:iron-sword' }])],
    ['several sources (a made game naming its pieces)', withCredit([{ name: 'The pond', link: 'suikoi/world:the-pond' }, { name: 'Moss wolf', link: 'example-mmo/thing:moss-wolf' }, ana])],
    ['16 entries', withCredit(Array.from({ length: 16 }, (_, i) => ({ name: `Maker ${i + 1}` })))],
    ['unknown keys in an entry are ignored', withCredit([{ name: 'Ana', note: 'hi' }])],
    ['17 entries', withCredit(Array.from({ length: 17 }, (_, i) => ({ name: `Maker ${i + 1}` })))],
    ['not a list', withCredit({ name: 'Ana' })],
    ['an entry that is text', withCredit(['Ana'])],
    ['no name', withCredit([{ role: 'made it' }])],
    ['empty name', withCredit([{ name: '' }])],
    ['name over 120 characters', withCredit([{ name: 'a'.repeat(121) }])],
    ['role over 40 characters', withCredit([{ name: 'Ana', role: 'r'.repeat(41) }])],
    ['link over 256 characters', withCredit([{ name: 'Ana', link: 'https://example.org/' + 'a'.repeat(240) }])],
    ['http link (not https)', withCredit([{ name: 'Ana', link: 'http://example.org/ana' }])],
    ['link that is plain text', withCredit([{ name: 'Ana', link: 'my friend' }])],
    ['game not a slug', withCredit([{ name: 'Ana', game: 'Kit MMO' }])],
  ];
  out('cases/credit.json', {
    section: 'credit', spec: 'https://github.com/codecustard/continuum/blob/main/docs/proposals/0011-credit.md',
    description: '0011 (accepted Dec 12): origin.credit is an optional list (at most 16) of {name (1-120 chars, required), role? (<= 40), link? (<= 256: walrus:, sui:0x, game/kind:id or https://), game? (a slug)}; other keys in an entry are ignored. Input is a whole thing record; expect: validateThingRecord(record).ok.',
    cases: cases.map(([name, record]) => ({ name, input: { record }, expect: { ok: validateThingRecord(record).ok } })),
  });
}

// ---- place-like (0012, accepted Dec 12): a place's optional like, a core place noun, and the setting it maps to ----
{
  const mine = JSON.parse(readFileSync(new URL('../examples/worlds/lantern-mine.world.json', import.meta.url), 'utf8'));
  // the cases set likes themselves: start from the mine without any
  const base = { ...mine, body: { ...mine.body, places: mine.body.places.map(({ like, ...p }: any) => p) } };
  const withLikes = (likes: any[]) => ({ ...base, body: { ...base.body, places: base.body.places.map((p: any, i: number) => (likes[i] === undefined ? p : { ...p, like: likes[i] })) } });
  const cases: [string, any][] = [
    ['no like (as before)', base],
    ['entrance a hill, tunnel a tunnel, shaft a mine, cave a cave', withLikes(['hill', 'tunnel', 'mine', 'cave'])],
    ['rooms and halls are indoor', withLikes(['room', 'hall', 'shop', 'room'])],
    ['field, forest, garden, street', withLikes(['field', 'forest', 'garden', 'street'])],
    ['square, shore, dock, underwater', withLikes(['square', 'shore', 'dock', 'underwater'])],
    ['pond, lake, sea, sky', withLikes(['pond', 'lake', 'sea', 'sky'])],
    ['an unknown bare word is an error (as a thing\'s like)', withLikes([undefined, 'spaceship'])],
    ['an unknown word in a record written against a newer vocabulary is ignored (a warning)', { ...withLikes([undefined, 'spaceship']), body: { ...withLikes([undefined, 'spaceship']).body, vocab: 'continuum.vocab/1' } }],
    ['a namespaced word is not a place noun', withLikes([undefined, 'lantern-mine/cart-tunnel'])],
    ['not text', withLikes([undefined, 7])],
    ['capital letters', withLikes([undefined, 'Tunnel'])],
    ['empty', withLikes([undefined, ''])],
  ];
  out('cases/place-like.json', {
    section: 'place-like', spec: 'https://github.com/codecustard/continuum/blob/main/docs/proposals/0012-place-like.md',
    description: '0012 (accepted Dec 12): a place may say what kind of place it is with `like`, a core place noun (vocab `places`): field forest garden street square shore dock hill -> outdoor, room hall shop stairs -> indoor, cave tunnel mine cellar -> underground, underwater pond lake sea -> water, sky -> sky. The same rule as a thing\'s like: another bare word is an error, unless body.vocab names a newer vocabulary (then a warning, ignored). Not a bare word: an error. Input is a whole world record; expect: validateWorld(record).ok, and each place\'s setting (null when it says none we know).',
    cases: cases.map(([name, record]) => ({ name, input: { record }, expect: { ok: validateWorld(record).ok, settings: (record.body.places as any[]).map((p) => placeSetting(p)) } })),
  });
}

// ---- meaning: what a place or thing says it is (a test harness format, not the record spec) ----
// Expectations are written by hand in packages/world/fixtures/meaning.json; the reference must agree.
{
  const fx = JSON.parse(readFileSync(new URL('../packages/world/fixtures/meaning.json', import.meta.url), 'utf8'));
  for (const c of fx.cases) {
    const got: any = meaning(c.input.item, c.input.world);
    for (const [k, v] of Object.entries(c.expect)) if (JSON.stringify(got[k]) !== JSON.stringify(v)) throw new Error(`meaning fixture "${c.name}": ${k} is ${JSON.stringify(got[k])}, the fixture says ${JSON.stringify(v)}`);
  }
  out('cases/meaning.json', {
    section: 'meaning', spec: 'https://github.com/codecustard/continuum/blob/main/docs/world.md#what-a-place-or-thing-is',
    description: 'meaning(item, world?): what a place or thing (has a string `is`) says it is, as {setting: underground|indoor|outdoor|water|sky|unknown, lit: true|false|null, night, props: [sorted], like: core noun|null, size_class: tiny|small|medium|large|huge|null}. Word lists: packages/world/vocab/meaning.json. Compare only the fields in `expect` (written by hand). A game without our library can emit the same note from its own code and be scored with evals/meaning/check.ts.',
    cases: fx.cases,
  });
}

console.log(`conformance: ${hashInputs.length} hash, ${rollCases.length} roll, ${vcases.length} world-validate, ${edCases.length} ed25519, 3 witness-message, ${tcases.length} takeout, server-relay, ${licenseInputs.length} license, ${layoutWorlds.length} layout`);
