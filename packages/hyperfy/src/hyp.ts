// Hyperfy .hyp files <-> Continuum thing records. Written from Hyperfy's published format doc
// (docs/supported-files/hyp-format.md): [uint32 LE header size][header JSON][asset bytes in order].
// No Hyperfy code is used here. Record text is data: it only ever goes into JSON strings.
import { createHash } from 'node:crypto';
import { reuseOf } from '../../world/src/license.ts';

export type HypAsset = { type: 'model' | 'avatar' | 'script'; url: string; size: number; mime: string };
export type Hyp = { blueprint: Record<string, unknown>; assets: HypAsset[]; files: Uint8Array[] };

const enc = new TextEncoder();
const dec = new TextDecoder();
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const clean = (v: unknown, n = 200) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n) : '');

/** Pack a blueprint and its asset files into .hyp bytes. */
export function writeHyp(blueprint: Record<string, unknown>, assets: Omit<HypAsset, 'size'>[], files: Uint8Array[]): Uint8Array {
  const header = enc.encode(JSON.stringify({ blueprint, assets: assets.map((a, i) => ({ ...a, size: files[i].length })) }));
  const out = new Uint8Array(4 + header.length + files.reduce((n, f) => n + f.length, 0));
  new DataView(out.buffer).setUint32(0, header.length, true);
  out.set(header, 4);
  let at = 4 + header.length;
  for (const f of files) { out.set(f, at); at += f.length; }
  return out;
}

/** Unpack .hyp bytes. Throws on a file that doesn't add up. */
export function readHyp(bytes: Uint8Array): Hyp {
  if (bytes.length < 4) throw new Error('not a .hyp: too short');
  const n = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true);
  if (n > bytes.length - 4 || n > 1 << 20) throw new Error('not a .hyp: bad header size');
  const h = JSON.parse(dec.decode(bytes.subarray(4, 4 + n)));
  if (!h || typeof h.blueprint !== 'object' || !Array.isArray(h.assets)) throw new Error('not a .hyp: no blueprint/assets');
  let at = 4 + n;
  const files = h.assets.map((a: HypAsset) => {
    if (!Number.isInteger(a?.size) || a.size < 0 || at + a.size > bytes.length) throw new Error('not a .hyp: asset sizes run past the end');
    const f = bytes.subarray(at, at + a.size); at += a.size; return f;
  });
  return { blueprint: h.blueprint, assets: h.assets, files };
}

/** The credit line shown above the thing in Hyperfy, and kept in props. */
export function creditOf(rec: any, ref: string): string {
  const by = clean(rec?.origin?.author, 60) || 'unknown maker';
  return `${clean(rec?.name, 80)} by ${by} · ${clean(rec?.license, 40) || 'no licence'} · ${ref}`;
}

// A tiny app script: a label over the model with the credit (editable as a text field).
const script = (credit: string) => `app.configure([{ key: 'credit', type: 'text', label: 'Credit', initial: ${JSON.stringify(credit)} }])
const ui = app.create('ui'); ui.billboard = 'y'; ui.position.y = 1.3; ui.width = 520; ui.height = 52; ui.backgroundColor = 'rgba(0,0,0,0.55)'; ui.padding = 6; ui.borderRadius = 8; ui.justifyContent = 'center'
const t = app.create('uitext'); t.value = (props.credit || ${JSON.stringify(credit)}).replace(/ · (?=[^·]*$)/, '\\n'); t.color = '#ffffff'; t.fontSize = 13; t.textAlign = 'center'
ui.add(t); app.add(ui)
`;

/** A Continuum thing record (+ its .glb) -> .hyp bytes. Refuses records others may not reuse. */
export function thingToHyp(rec: any, ref: string, glb: Uint8Array): Uint8Array {
  if (rec?.kind !== 'thing') throw new Error('only thing records');
  if (reuseOf(rec.license) === 'ask') throw new Error(`licence ${rec.license ?? '(none)'} doesn't allow reuse without asking`);
  if (dec.decode(glb.subarray(0, 4)) !== 'glTF') throw new Error('model is not a .glb');
  const credit = creditOf(rec, ref);
  const js = enc.encode(script(credit));
  const model = `asset://${sha(glb)}.glb`, code = `asset://${sha(js)}.js`;
  const blueprint = {
    name: clean(rec.name, 80) || 'thing', author: clean(rec?.origin?.author, 60), desc: clean(rec?.body?.thing?.description, 500), url: null,
    model, script: code, frozen: false,
    props: { credit, license: clean(rec.license, 40), ref: clean(ref, 120), author: clean(rec?.origin?.author, 60) },
  };
  return writeHyp(blueprint, [{ type: 'model', url: model, mime: 'model/gltf-binary' }, { type: 'script', url: code, mime: 'application/javascript' }], [glb, js]);
}

/** .hyp bytes -> a draft thing record and its .glb. Says what didn't come across. */
export function hypToThing(bytes: Uint8Array, game = 'hyperfy') {
  const { blueprint: b, assets, files } = readHyp(bytes);
  const i = assets.findIndex((a) => a.type === 'model' && a.url === b.model);
  const props = (b.props && typeof b.props === 'object' ? b.props : {}) as Record<string, unknown>;
  const ours = typeof props.ref === 'string' && typeof props.license === 'string';
  const name = clean(b.name, 80) || 'thing';
  const lost = [
    ...(b.script ? ['script (behaviour doesn\'t travel)'] : []),
    ...Object.keys(props).filter((k) => !(ours && ['credit', 'license', 'ref', 'author'].includes(k))).map((k) => `prop ${clean(k, 40)}`),
    ...assets.filter((a, j) => j !== i && a.type !== 'script').map((a) => `${a.type} asset`),
    ...(ours ? [] : ['licence (a .hyp has none)']),
  ];
  const author = clean(ours ? props.author : b.author, 60) || null;
  const description = clean(b.desc, 500);
  const record: Record<string, unknown> = {
    schema: 'continuum.content/0', game, kind: 'thing', id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'thing', name,
    origin: { author, parent: ours ? clean(props.ref, 120) : null, game },
    ...(ours && props.license ? { license: clean(props.license, 40) } : {}),
    body: { thing: { id: 'thing', is: 'item', name, ...(description ? { description } : {}), ...(i >= 0 ? { components: { model: { glb: 'model.glb', up: 'y' } } } : {}) } },
  };
  return { record, glb: i >= 0 ? files[i] : null, lost };
}
