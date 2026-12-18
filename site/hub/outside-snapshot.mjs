// Rebuilds the fallback snapshot of each outside source (site/hub/outside/<id>.json): the names, short
// descriptions and picture addresses the hub shows when the live read fails, and the names it searches.
// Query calls only; no pictures are downloaded or stored. Run daily by .github/workflows/feeds.yml.
//   node site/hub/outside-snapshot.mjs [--only <source id>]
// last_id is the newest item number scanned, so the hub only asks for items after it.
// Exits 0 and keeps the last good snapshot if a source can't be read.
import { readFileSync, writeFileSync } from 'node:fs';
import { HttpAgent, Actor } from '@dfinity/agent';
import { cleanItem } from './src/outside-item.js';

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
// An ERC-721 collection with one entry per type (e.g. Wild Forest unit types), read gently:
// pick random existing items with tokenByIndex (the public RPC), read each one's public metadata,
// keep the first item seen per type, and stop once a long run of picks finds no new type.
// Types already in the saved list are kept, so a daily run only needs to notice new ones.
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function erc721Types(src, old) {
  const b = src.build;
  const call = async (data) => {
    const r = await fetch(b.rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: b.contract, data }, 'latest'] }) });
    const j = await r.json(); if (j.error) throw new Error(j.error.message); return BigInt(j.result);
  };
  const total = Number(await call('0x18160ddd')); // totalSupply
  const byType = new Map((old?.items ?? []).map(([id, name, what, file]) => [id, { id, name, what, image: /^https:/.test(file) ? file : (old.image_base ?? '') + file }]));
  const known = byType.size;
  const fresh = known > 0;
  const quiet = fresh ? b.quiet_daily ?? 150 : b.quiet_first ?? 400, cap = fresh ? b.cap_daily ?? 400 : b.cap_first ?? 3000;
  let picks = 0, sinceNew = 0;
  while (picks < cap && sinceNew < quiet) {
    picks++; sinceNew++;
    // daily runs lean to the newest items, where a new type would show up first
    const span = fresh && picks % 2 ? Math.max(1, Math.floor(total / 10)) : total;
    const index = total - 1 - Math.floor(Math.random() * span);
    try {
      const id = await call('0x4f6ccce7' + BigInt(index).toString(16).padStart(64, '0')); // tokenByIndex
      const r = await fetch(b.metadata.replace('{id}', id.toString()));
      if (!r.ok) { await sleep(b.pause_ms ?? 150); continue; }
      const m = await r.json();
      const type = Number(m[b.group]);
      if (Number.isInteger(type) && !byType.has(type)) {
        const p = m.properties ?? {};
        byType.set(type, { id: type, name: m.name, what: p.tier ? `Tier ${p.tier} unit` : 'Unit', image: m.image });
        sinceNew = 0;
      }
    } catch {}
    await sleep(b.pause_ms ?? 150);
  }
  console.log(`${src.id}: ${byType.size} types (${byType.size - known} new) from ${picks} picks of ${total} items`);
  const items = [...byType.values()].sort((x, y) => x.id - y.id).map((it) => cleanItem(it, src)).filter((it) => it?.image);
  return { items, last_id: null };
}
const READ = { icrc7, 'erc721-types': erc721Types };
for (const src of cfg.sources) {
  const kind = src.build?.kind ?? src.adapter;
  if (src.hidden || !READ[kind]) continue;
  const only = process.argv.indexOf('--only');
  if (only > 0 && process.argv[only + 1] !== src.id) continue;
  const file = here(src.snapshot.replace(/^\.?\/?/, ''));
  let old = null; try { old = JSON.parse(readFileSync(file, 'utf8')); } catch {}
  try {
    const read = await READ[kind](src, old);
    const items = read.items.filter((it) => !(src.exclude ?? []).includes(it.id));
    const base = src.live.image_base ?? '';
    const snap = { source: src.id, fetched: new Date().toISOString().slice(0, 19) + 'Z', last_id: read.last_id, image_base: base,
      items: items.map((it) => [it.id, it.name, it.what, base && it.image.startsWith(base) ? it.image.slice(base.length) : it.image]) };
    if (old && old.last_id === snap.last_id && JSON.stringify(old.items) === JSON.stringify(snap.items)) { console.log(`${src.id}: unchanged (${items.length})`); continue; }
    writeFileSync(file, JSON.stringify(snap) + '\n');
    console.log(`${src.id}: ${items.length} items`);
  } catch (e) { console.log(`${src.id}: couldn't read (${e.message}); kept the last snapshot`); }
}
