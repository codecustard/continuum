// Reading collections: the first page right when someone searches an id we don't know, then the
// rest gently, a little each day (worker).
import { config } from './config.mjs';
import { sourceId } from './ids.mjs';
import { erc721 } from './readers/erc721.mjs';
import { icrc7 } from './readers/icrc7.mjs';
import { junk } from './readers/shape.mjs';
import { sleep } from './safefetch.mjs';

export const READERS = { ronin: erc721, icp: icrc7 };

export function makeLookup(store, { readers = READERS, now = () => new Date() } = {}) {
  const pending = new Map();
  async function firstLook(ref) {
    const id = store.findAddress(ref.chain, ref.address)?.id ?? sourceId(ref.chain, ref.address);
    if (store.sources.has(id)) return { id, known: true };
    if (pending.has(id)) return pending.get(id);
    const p = (async () => {
      if (!readers[ref.chain]) return { id, error: `${ref.chain} collections can't be read yet` };
      if (store.newToday() >= config.newSourcesPerDay) return { id, error: 'too many new collections today; try again tomorrow' };
      const r = readers[ref.chain](ref.address);
      const info = await r.probe();
      const page = ref.chain === 'icp' ? await r.read(null, config.firstPage) : await r.read(0, config.firstPage, info.total);
      const reason = junk(page.items);
      const day = now().toISOString().slice(0, 10);
      const src = { id, chain: ref.chain, address: ref.address, name: info.name, link: info.link, total: info.total, status: reason ? 'skipped' : 'indexing', reason,
        origin: 'search', count: 0, added: day, updated: day, cursor: ref.chain === 'icp' ? page.cursor : page.used, reads: { day, n: page.items.length }, quiet: 0 };
      if (page.done || (ref.chain !== 'icp' && page.used >= info.total)) src.status = reason ? 'skipped' : 'done';
      store.countNew();
      store.put(src, []);
      if (!reason) { store.add(id, page.items, config.maxItemsPerSource); src.count = store.items.get(id).length; store.save(id); }
      return { id, fresh: true };
    })().finally(() => pending.delete(id));
    pending.set(id, p);
    return p;
  }

  // one gentle pass: keep reading collections still being indexed, within each one's daily cap
  async function work({ pause = config.pauseMs } = {}) {
    const day = now().toISOString().slice(0, 10);
    for (const s of [...store.sources.values()].filter((x) => x.status === 'indexing').sort((a, b) => a.added.localeCompare(b.added))) {
      if (s.reads?.day !== day) s.reads = { day, n: 0 };
      const r = readers[s.chain]?.(s.address); if (!r) continue;
      const typed = (store.items.get(s.id) ?? []).some((i) => i.type);
      const big = s.chain !== 'icp' && s.total > config.maxItemsPerSource;
      while (s.reads.n < config.readsPerSourcePerDay && s.status === 'indexing') {
        let got;
        try {
          if (s.chain === 'icp') { got = await r.read(s.cursor, 100); s.cursor = got.cursor; if (got.done) s.status = 'done'; }
          else {
            got = await r.read(s.cursor, 25, s.total, { random: big });
            if (!big) { s.cursor += got.used; if (s.cursor >= s.total) s.status = 'done'; }
          }
        } catch (e) { s.error = String(e.message).slice(0, 120); break; }
        s.reads.n += Math.max(got.items.length, 1);
        const fresh = store.add(s.id, got.items, config.maxItemsPerSource);
        if (big) { s.quiet = fresh ? 0 : (s.quiet ?? 0) + got.items.length; if ((typed && s.quiet >= 400) || (store.items.get(s.id) ?? []).length >= config.maxItemsPerSource) s.status = 'done'; }
        if ((store.items.get(s.id) ?? []).length >= config.maxItemsPerSource) s.status = 'done';
        s.count = (store.items.get(s.id) ?? []).length; s.updated = day;
        if (s.count >= 50 && !s.checked) { s.checked = true; const reason = junk(store.items.get(s.id)); if (reason) { s.status = 'skipped'; s.reason = reason; } }
        store.save(s.id);
        await sleep(pause);
      }
    }
  }
  return { firstLook, work };
}
