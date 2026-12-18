// Rebuilds the fallback snapshot of each outside source (site/hub/outside/<id>.json): the names, short
// descriptions and picture addresses the hub shows when the live read fails, and the names it searches.
// Query calls only; no pictures are downloaded or stored. Run daily by .github/workflows/feeds.yml.
//   node site/hub/outside-snapshot.mjs
// last_id is the newest item number scanned, so the hub only asks for items after it.
// Exits 0 and keeps the last good snapshot if a source can't be read.
import { readFileSync, writeFileSync } from 'node:fs';
import { HttpAgent, Actor } from '@dfinity/agent';
import { cleanItem } from './src/outside-words.js';

const here = (p) => new URL(p, import.meta.url).pathname;
const cfg = JSON.parse(readFileSync(here('outside.json'), 'utf8'));
const idl = ({ IDL }) => {
  const V = IDL.Rec();
  V.fill(IDL.Variant({ Array: IDL.Vec(V), Blob: IDL.Vec(IDL.Nat8), Int: IDL.Int, Map: IDL.Vec(IDL.Tuple(IDL.Text, V)), Nat: IDL.Nat, Text: IDL.Text }));
  return IDL.Service({
    icrc7_tokens: IDL.Func([IDL.Opt(IDL.Nat), IDL.Opt(IDL.Nat)], [IDL.Vec(IDL.Nat)], ['query']),
    icrc7_token_metadata: IDL.Func([IDL.Vec(IDL.Nat)], [IDL.Vec(IDL.Opt(IDL.Vec(IDL.Tuple(IDL.Text, V))))], ['query']),
  });
};
async function icrc7(src) {
  const a = Actor.createActor(idl, { agent: await HttpAgent.create({ host: src.live.host }), canisterId: src.live.collection });
  const ids = []; let prev = [];
  for (;;) { const got = await a.icrc7_tokens(prev, [200n]); ids.push(...got); if (got.length < 200) break; prev = [got[got.length - 1]]; }
  const out = [];
  for (let i = 0; i < ids.length; i += 100) {
    const md = await a.icrc7_token_metadata(ids.slice(i, i + 100));
    md.forEach((m, k) => {
      const kv = Object.fromEntries((m[0] ?? []).map(([key, v]) => [key, typeof v?.Text === 'string' ? v.Text : null]));
      if (kv.kind || !kv.image) return; // item designs with a picture only, as the live page shows
      const it = cleanItem({ id: Number(ids[i + k]), name: kv.name, what: kv.description, image: kv.image }, src);
      if (it?.image) out.push(it);
    });
  }
  return { items: out, last_id: ids.length ? Number(ids[ids.length - 1]) : 0 };
}
const READ = { icrc7 };
for (const src of cfg.sources) {
  if (src.hidden || !READ[src.adapter]) continue;
  try {
    const read = await READ[src.adapter](src);
    const items = read.items.filter((it) => !(src.exclude ?? []).includes(it.id));
    const base = src.live.image_base ?? '';
    const file = here(src.snapshot.replace(/^\.?\/?/, ''));
    const snap = { source: src.id, fetched: new Date().toISOString().slice(0, 19) + 'Z', last_id: read.last_id, image_base: base,
      items: items.map((it) => [it.id, it.name, it.what, base && it.image.startsWith(base) ? it.image.slice(base.length) : it.image]) };
    let old = null; try { old = JSON.parse(readFileSync(file, 'utf8')); } catch {}
    if (old && old.last_id === snap.last_id && JSON.stringify(old.items) === JSON.stringify(snap.items)) { console.log(`${src.id}: unchanged (${items.length})`); continue; }
    writeFileSync(file, JSON.stringify(snap) + '\n');
    console.log(`${src.id}: ${items.length} items`);
  } catch (e) { console.log(`${src.id}: couldn't read (${e.message}); kept the last snapshot`); }
}
