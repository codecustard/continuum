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
  serverMessage, checkServerEnvelope, playerAddress, homeServer, visitorAction,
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
const licenseInputs: unknown[] = ['CC0-1.0', 'CC-BY-4.0', 'CC-BY-SA-4.0', 'CC-BY-NC-4.0', 'MIT', 'Apache-2.0', 'Unlicense', 'LicenseRef-ask-first',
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
for (let i = 0; ; i++) { srvSeed = `server-relay-${i}`; srvRoll = roll(pond, 'pond-catch', srvSeed); if (!srvRoll.nothing) break; }
out('cases/server-relay.json', {
  section: 'server-relay', spec: SPEC + 'proposals/0010-server-relay.md',
  description: 'Draft 0010: game servers in a shared place. message: serverMessage(place, from, n, at, body), the text a server signs. envelope: checkServerEnvelope(envelope, place list, last counter seen) → ok (and the body\'s t) or the first error, in the order malformed, unsigned, wrong-place, unknown-server, bad-signature, replay, bad-body (keys are raw Ed25519, base64url). visitor: visitorAction(rules, message) → apply or ignore. address: playerAddress(id, server); home: homeServer(address). same-roll: every server rolls the witnessed seed with the world\'s table and gets the same outcome (as the roll section).',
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
  ...[{ name: 'a catch witnessed for pip@birdpals, rolled by birdpals and by pixel-hop', input: { world: 'worlds/pond.world.json', table: 'pond-catch', seed: srvSeed, servers: ['birdpals', 'pixel-hop'] }, expect: { entry: srvRoll.entry, size: srvRoll.size?.value ?? null } }].map((c) => ({ group: 'same-roll', ...c })),
  ],
});

console.log(`conformance: ${hashInputs.length} hash, ${rollCases.length} roll, ${vcases.length} world-validate, ${edCases.length} ed25519, 3 witness-message, ${tcases.length} takeout, server-relay, ${licenseInputs.length} license, ${layoutWorlds.length} layout`);
