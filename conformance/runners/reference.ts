// Runs the conformance kit against packages/world (the reference). It must pass every case;
// if it doesn't, the kit is stale: run `node conformance/generate.ts`.
//   node conformance/runners/reference.ts
import { readFileSync } from 'node:fs';
import { fnv1a32, roll, LIMITS, validateWorld, validateEnvelope, validateThingRecord, validateEncounterRecord, validateChunk, checkTakeout, verifyTakeoutWitness, witnessMessage, isLicense, reuseOf, layoutWorld, readVox, glbToVoxels, gridSummary, refRequest, suiBlob, recordAnswer, chunkRefs, uploadRequest, uploadAnswer, publishPlan, supersede, sha256b64url, serverMessage, checkServerEnvelope, checkJoin, canTravel, visitorAction, playerAddress, homeServer, placeSetting, meaning } from '../../packages/world/src/index.ts';
import { witnessMessage as relayWitnessMessage } from '../../packages/relay/src/relay.ts';
import { verify, createPublicKey } from 'node:crypto';

const root = new URL('../', import.meta.url);
const load = (p: string) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
let fail = 0;
const report = (section: string, results: boolean[]) => {
  const bad = results.filter((r) => !r).length;
  fail += bad;
  console.log(`${bad ? 'FAIL' : 'pass'}  ${section}: ${results.length - bad}/${results.length}`);
};
const ed = (pub: string, msg: string, sig: string) => {
  const key = createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(pub, 'hex')]), format: 'der', type: 'spki' });
  return verify(null, Buffer.from(msg, 'hex'), key, Buffer.from(sig, 'hex'));
};

report('hash', load('cases/hash.json').cases.map((c: any) => fnv1a32(c.input) === c.expect));
report('roll', load('cases/roll.json').cases.map((c: any) => {
  const o = roll(load(c.input.world), c.input.table, c.input.seed);
  return o.entry === c.expect.entry && !!o.nothing === c.expect.nothing && (o.size?.value ?? null) === c.expect.size && (o.variant ?? null) === c.expect.variant;
}));
report('caps', load('cases/caps.json').cases.map((c: any) => (LIMITS as any)[c.input] === c.expect));
report('envelope', load('cases/envelope.json').cases.map((c: any) => validateEnvelope(load(c.input.record)).ok === c.expect.ok));
report('world-validate', load('cases/world-validate.json').cases.map((c: any) => validateWorld(load(c.input.world)).ok === c.expect.ok));
report('thing-validate', load('cases/thing-validate.json').cases.map((c: any) => validateThingRecord(load(c.input.record)).ok === c.expect.ok));
report('encounter-validate', load('cases/encounter-validate.json').cases.map((c: any) => validateEncounterRecord(load(c.input.record)).ok === c.expect.ok));
report('chunk-validate', load('cases/chunk-validate.json').cases.map((c: any) => validateChunk(load(c.input.record), load(c.input.world)).ok === c.expect.ok));
report('ed25519', load('cases/ed25519.json').cases.map((c: any) => ed(c.input.pub, c.input.msg, c.input.sig) === c.expect));
report('witness-message', load('cases/witness-message.json').cases.map((c: any) => witnessMessage(c.input) === c.expect));
// packages/relay signs with its own copy; it must build the same bytes.
report('witness-message (relay)', load('cases/witness-message.json').cases.map((c: any) => relayWitnessMessage(c.input) === c.expect));
{
  const sr = load('cases/server-relay.json');
  const res: boolean[] = [];
  for (const c of sr.cases) {
    if (c.group === 'message') res.push(serverMessage(c.input) === c.expect);
    else if (c.group === 'envelope') { const r: any = await checkServerEnvelope(c.input.envelope, sr.place, c.input.last_n); res.push(r.ok === c.expect.ok && (r.ok ? r.body.t === c.expect.t : r.error === c.expect.error)); }
    else if (c.group === 'visitor') res.push(visitorAction(c.input.rules, c.input.message) === c.expect);
    else if (c.group === 'address') res.push(playerAddress(c.input.id, c.input.server) === c.expect);
    else if (c.group === 'home') res.push(homeServer(c.input) === c.expect);
    else if (c.group === 'join') { const r: any = checkJoin(c.input.body, c.input.at, c.input.nonce, Date.parse(c.input.now), c.input.legacy); res.push(r.ok === c.expect.ok && r.error === c.expect.error); }
    else if (c.group === 'travel') res.push(canTravel(c.input.link, c.input.opens) === c.expect);
    else if (c.group === 'same-roll') res.push(c.input.servers.every(() => { const o = roll(load(c.input.world), c.input.table, c.input.seed); return o.entry === c.expect.entry && (o.size?.value ?? null) === c.expect.size; }));
    else res.push(false);
  }
  report('server-relay', res);
}
const tk = load('cases/takeout.json');
const tres: boolean[] = [];
for (const c of tk.cases) {
  const r = checkTakeout(c.input.record, c.input.world ? load(c.input.world) : null, c.input.known_refs);
  const w = await verifyTakeoutWitness(c.input.record, c.input.trusted ?? undefined);
  tres.push(r.ok === c.expect.ok && r.checked === c.expect.checked && w.ok === c.expect.witness);
}
report('takeout', tres);
report('layout', load('cases/layout.json').cases.map((c: any) => JSON.stringify(sortKeys(layoutWorld(c.input))) === JSON.stringify(sortKeys(c.expect))));
report('license', load('cases/license.json').cases.map((c: any) => isLicense(c.input) === c.expect.valid && reuseOf(c.input) === c.expect.reuse));
report('model-read', load('cases/model-read.json').cases.map((c: any) => {
  const r = c.group === 'vox' ? readVox(Buffer.from(c.input.vox, 'base64'), c.input.up) : glbToVoxels(Buffer.from(c.input.glb, 'base64'), c.input.cell_m);
  if (!r.ok || !c.expect.ok) return r.ok === c.expect.ok;
  return JSON.stringify(gridSummary(r.grid, fnv1a32)) === JSON.stringify({ size: c.expect.size, count: c.expect.count, cells: c.expect.cells, colors: c.expect.colors });
}));
{
  const same = (got: any, want: any) => (want && typeof want === 'object' && want.ok === false ? got?.ok === false : JSON.stringify(sortKeys(got)) === JSON.stringify(sortKeys(want)));
  const res: boolean[] = [];
  for (const c of load('cases/store.json').cases) {
    const i = c.input, cfg = i?.config ?? {};
    const got = c.group === 'ref-request' ? refRequest(i.ref, cfg) : c.group === 'sui-answer' ? suiBlob(i) : c.group === 'record-answer' ? recordAnswer(i.status, i.bytes)
      : c.group === 'chunks' ? chunkRefs(i) : c.group === 'upload-request' ? uploadRequest(i.epochs, cfg) : c.group === 'upload-answer' ? uploadAnswer(i.status, i.answer)
      : c.group === 'plan' ? publishPlan(i.files, i.stored, i.epoch, cfg) : c.group === 'supersede' ? (() => { const r: any = supersede(i.next, i.previous, i.ref); return r.ok ? { ok: true, origin: r.record.origin } : r; })()
      : await sha256b64url(new TextEncoder().encode(c.input));
    res.push(same(got, c.expect));
  }
  report('store', res);
}
report('credit', load('cases/credit.json').cases.map((c: any) => validateThingRecord(c.input.record).ok === c.expect.ok));
report('picture', load('cases/picture.json').cases.map((c: any) => { const r = validateThingRecord(JSON.parse(readFileSync(new URL('../' + c.input.record, import.meta.url), 'utf8'))); return r.ok === c.expect.ok && !r.warnings.some((w) => w.path.includes('["picture"]')) === c.expect.picture_usable; }));
report('place-like', load('cases/place-like.json').cases.map((c: any) => validateWorld(c.input.record).ok === c.expect.ok && JSON.stringify(c.input.record.body.places.map((p: any) => placeSetting(p))) === JSON.stringify(c.expect.settings)));
report('meaning', load('cases/meaning.json').cases.map((c: any) => { const m: any = meaning(c.input.item, c.input.world); return Object.entries(c.expect).every(([k, v]) => JSON.stringify(m[k]) === JSON.stringify(v)); }));
process.exit(fail ? 1 : 0);

function sortKeys(v: any): any { return Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => [k, sortKeys(v[k])])) : v; }
