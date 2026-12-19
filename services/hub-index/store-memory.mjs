// The index in memory, optionally saved as JSON files (Node runner and tests).
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';

export function memoryStore(dir = null) {
  const load = (f, d) => { if (!dir) return d; try { return JSON.parse(readFileSync(join(dir, f), 'utf8')); } catch { return d; } };
  if (dir) mkdirSync(dir, { recursive: true });
  const st = load('index.json', { sources: [], items: {}, days: {} });
  const sources = new Map(st.sources.map((s) => [s.id, s]));
  const items = new Map(Object.entries(st.items));
  const days = st.days; const hits = new Map(); const meta = st.meta ?? {};
  let dirty = false;
  const save = () => { dirty = true; };
  const flush = () => { if (!dir || !dirty) return; const p = join(dir, 'index.json'); writeFileSync(p + '.tmp', JSON.stringify({ sources: [...sources.values()], items: Object.fromEntries(items), days, meta })); renameSync(p + '.tmp', p); dirty = false; };
  const visible = (s) => !s.hidden && s.status !== 'skipped';
  return {
    flush,
    async getSource(id) { return sources.get(id) ?? null; },
    async findAddress(chain, address) { for (const s of sources.values()) if (s.chain === chain && String(s.address).toLowerCase() === String(address).toLowerCase()) return s; return null; },
    async listSources() { return [...sources.values()].map((s) => ({ ...s, count: (items.get(s.id) ?? []).length })); },
    async putSource(s) { sources.set(s.id, { ...s }); save(); },
    async addItems(id, list, max) {
      const cur = items.get(id) ?? []; const seen = new Set(cur.map((i) => i.key)); let fresh = 0;
      for (const it of list) { if (!it.name || !it.image || seen.has(it.key) || cur.length >= max) continue; seen.add(it.key); cur.push({ key: it.key, ref: it.ref, name: it.name, what: it.what, image: it.image, type: it.type }); fresh++; }
      items.set(id, cur); if (fresh) save(); return fresh;
    },
    async replaceItems(id, list) { items.set(id, list.map(({ key, ref, name, what, image, type }) => ({ key, ref, name, what, image, type: type ?? null }))); save(); },
    async countItems(id) { return (items.get(id) ?? []).length; },
    async pageItems(id, offset, limit) { return (items.get(id) ?? []).slice(offset, offset + limit); },
    async search(q, limit) {
      const w = q.toLowerCase(); const out = [];
      for (const s of sources.values()) if (visible(s)) for (const it of items.get(s.id) ?? []) if (it.name.toLowerCase().includes(w)) { out.push({ source: s.id, ...it }); if (out.length >= limit) return out; }
      return out;
    },
    async newOn(day) { return days[day] ?? 0; },
    async countNew(day) { days[day] = (days[day] ?? 0) + 1; save(); },
    async hit(key, windowMs, limit, now) {
      const h = hits.get(key); if (!h || h.reset <= now) { hits.set(key, { n: 1, reset: now + windowMs }); return true; }
      h.n++; return h.n <= limit;
    },
    async getMeta(key) { return meta[key] ?? null; },
    async setMeta(key, v) { meta[key] = v; save(); },
    async sweep(now) { for (const [k, h] of hits) if (h.reset <= now) hits.delete(k); },
  };
}
