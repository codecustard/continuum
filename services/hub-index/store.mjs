// The index on disk: plain JSON files in DATA_DIR (no database).
//   sources.json   every collection we know: status indexing | done | skipped (+ reason)
//   items/<id>.json  its items: { key, name, what, image, type, ref }
//   day.json       today's count of new collections (the daily cap)
import { readFileSync, writeFileSync, mkdirSync, renameSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export function openStore(dir) {
  mkdirSync(join(dir, 'items'), { recursive: true });
  const read = (f, d) => { try { return JSON.parse(readFileSync(join(dir, f), 'utf8')); } catch { return d; } };
  const write = (f, v) => { const p = join(dir, f); writeFileSync(p + '.tmp', JSON.stringify(v)); renameSync(p + '.tmp', p); };
  const sources = new Map(read('sources.json', []).map((s) => [s.id, s]));
  const items = new Map();
  for (const s of sources.values()) items.set(s.id, read(`items/${s.id}.json`, []));
  const today = () => new Date().toISOString().slice(0, 10);
  return {
    sources, items,
    save(id) { write('sources.json', [...sources.values()]); if (id) write(`items/${id}.json`, items.get(id) ?? []); },
    put(src, list) { sources.set(src.id, src); if (list) items.set(src.id, list); this.save(src.id); },
    // add items, keeping one per design key; returns how many were new
    add(id, list, max) {
      const cur = items.get(id) ?? []; const seen = new Set(cur.map((i) => i.key)); let fresh = 0;
      for (const it of list) { if (!it.name || !it.image || seen.has(it.key) || cur.length >= max) continue; seen.add(it.key); cur.push(it); fresh++; }
      items.set(id, cur); return fresh;
    },
    findAddress(chain, address) { for (const s of sources.values()) if (s.chain === chain && String(s.address).toLowerCase() === String(address).toLowerCase()) return s; return null; },
    newToday() { const d = read('day.json', {}); return d.day === today() ? d.n : 0; },
    countNew() { const n = this.newToday() + 1; write('day.json', { day: today(), n }); return n; },
    today,
  };
}

// Seed from the Hub's built lists (site/hub/outside.json + outside/<id>.json): on first start, and
// again whenever a list in the repo checkout is newer (the box pulls the repo daily).
export function seed(store, hubDir) {
  let cfg; try { cfg = JSON.parse(readFileSync(join(hubDir, 'outside.json'), 'utf8')); } catch { return 0; }
  let n = 0;
  for (const s of cfg.sources ?? []) {
    if (!s.snapshot || !existsSync(join(hubDir, s.snapshot))) continue;
    const snap = JSON.parse(readFileSync(join(hubDir, s.snapshot), 'utf8'));
    const have = store.sources.get(s.id);
    if (have && (have.origin !== 'seed' || have.updated === (snap.fetched ?? have.updated)) && have.hidden === !!s.hidden) continue;
    const list = snap.items.map(([id, name, what, file]) => ({ key: `s:${id}`, name, what, image: /^https:/.test(file) ? file : (snap.image_base ?? '') + file, type: null, ref: String(id) }));
    store.put({ id: s.id, chain: s.adapter === 'icrc7' ? 'icp' : 'ronin', address: s.live?.collection ?? s.build?.contract ?? null, name: s.name, link: s.link, kind: s.kind ?? null,
      hidden: !!s.hidden, status: 'done', origin: 'seed', count: list.length, added: snap.fetched ?? store.today(), updated: snap.fetched ?? store.today() }, list);
    n++;
  }
  return n;
}
export const summary = (s, count) => ({ id: s.id, name: s.name, link: s.link, chain: s.chain, kind: s.kind ?? null, status: s.status, reason: s.reason, count, added: s.added });
export { readdirSync };
