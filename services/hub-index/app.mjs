// The hub index, the same in Node and in a Cloudflare Worker:
//   GET /index.json, /source/:id?page=, /search?q=, /health   (app.fetch)
//   cron(): keep reading collections being indexed, and check finished ones for new items daily
// Searching a Ronin contract or ICP canister id we don't have reads its first page right then.
import { classify, sourceId } from './ids.mjs';
import { erc721 } from './readers/erc721.mjs';
import { icrc7 } from './readers/icrc7.mjs';
import { junk } from './readers/shape.mjs';
import { makeFetcher } from './guard.mjs';

const PAGE = 20;
const view = (it) => ({ id: it.ref, name: it.name, what: it.what, image: it.image });
const summary = (s) => ({ id: s.id, name: s.name, link: s.link, chain: s.chain, kind: s.kind ?? null, status: s.status, reason: s.reason ?? null, count: s.count ?? 0, added: s.added, updated: s.updated ?? null, ...(s.error ? { error: s.error } : {}) });

export function makeApp({ store, cfg, resolve, readers, now = () => Date.now() }) {
  const today = () => new Date(now()).toISOString().slice(0, 10);
  const fetcherFor = () => makeFetcher({ budget: cfg.callsPerRequest, timeoutMs: cfg.timeoutMs, gateway: cfg.ipfsGateway, resolve });
  const reader = (s, fetcher) => (readers ?? {
    ronin: (a) => erc721(a, { rpc: cfg.roninRpc, fetcher, gateway: cfg.ipfsGateway }),
    icp: (a) => icrc7(a, { host: cfg.icpHost, fetcher, gateway: cfg.ipfsGateway, verify: cfg.icpVerify }),
  })[s.chain]?.(s.address, fetcher);
  const keep = (s) => (it) => !(s.skip_kinded && it.kind); // e.g. Goblox lists NPCs and places in its item collection
  const visible = (s) => !s.hidden && s.status !== 'skipped';

  // read one batch of a source; updates the source in place, returns how many new items
  async function step(s, r, n) {
    if (s.chain === 'icp') {
      const got = await r.read(s.cursor ?? null, n);
      s.cursor = got.cursor; if (got.done) s.status = 'done';
      s.reads.n += got.items.length || 1;
      return { items: got.items.filter(keep(s)), done: got.done };
    }
    const big = s.total > cfg.maxItemsPerSource;
    const got = await r.read(s.cursor ?? 0, n, { total: s.total, enumerable: s.enumerable !== false, random: big || s.sample });
    if (!big && !s.sample) { s.cursor = (s.cursor ?? 0) + got.used; if (s.cursor >= s.total) s.status = 'done'; }
    s.reads.n += got.used || 1;
    return { items: got.items.filter(keep(s)), sampled: big || s.sample };
  }

  async function firstLook(ref) {
    const id = sourceId(ref.chain, ref.address);
    if (!['ronin', 'icp'].includes(ref.chain)) return { error: `${ref.chain} collections can't be read yet` };
    const day = today();
    if ((await store.newOn(day)) >= cfg.newSourcesPerDay) return { error: 'too many new collections today; try again tomorrow' };
    const s = { id, chain: ref.chain, address: ref.address, origin: 'search', added: day, updated: day, reads: { day, n: 0 }, quiet: 0 };
    const r = reader(s, fetcherFor());
    const info = await r.probe();
    Object.assign(s, { name: info.name, link: info.link, total: info.total, enumerable: info.enumerable, status: 'indexing' });
    const got = await step(s, r, cfg.firstPage);
    const reason = junk(got.items);
    if (reason) Object.assign(s, { status: 'skipped', reason });
    await store.countNew(day);
    await store.putSource(s);
    if (!reason) await store.addItems(id, got.items, cfg.maxItemsPerSource);
    return { id };
  }

  async function handle(req, ip) {
    const json = (code, body) => new Response(JSON.stringify(body), { status: code, headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': cfg.allowOrigin, 'cache-control': code === 200 ? 'public, max-age=60' : 'no-store', vary: 'origin' } });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'access-control-allow-origin': cfg.allowOrigin, 'access-control-allow-methods': 'GET', 'access-control-max-age': '86400' } });
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(405, { error: 'GET only' });
    if (!(await store.hit(`r:${ip}`, 60_000, cfg.perMinute, now()))) return json(429, { error: 'slow down' });
    const url = new URL(req.url);
    // a person opening the bare address lands on the Hub
    if (url.pathname === '/' && /text\/html/.test(req.headers.get('accept') ?? '')) return new Response(null, { status: 302, headers: { location: cfg.hubPage } });
    try {
      if (url.pathname === '/health') return json(200, { ok: true, cron: await store.getMeta('cron') });
      if (url.pathname === '/index.json') return json(200, { sources: (await store.listSources()).filter(visible).map(summary) });
      const m = /^\/source\/([a-z0-9-]{1,40})$/.exec(url.pathname);
      if (m) {
        const s = await store.getSource(m[1]);
        if (!s || !visible(s)) return json(404, { error: 'no such collection' });
        const page = Math.max(0, Math.min(10_000, Number(url.searchParams.get('page')) || 0));
        const count = await store.countItems(s.id);
        return json(200, { source: summary({ ...s, count }), page, more: (page + 1) * PAGE < count, items: (await store.pageItems(s.id, page * PAGE, PAGE)).map(view) });
      }
      if (url.pathname === '/search') {
        const q = String(url.searchParams.get('q') ?? '').slice(0, 120);
        const ref = classify(q);
        if (ref.kind === 'words') {
          if (ref.q.length < 2) return json(200, { q, results: [] });
          const results = (await store.search(ref.q, 200)).map((it) => ({ source: it.source, ...view(it) }));
          const ids = new Set(results.map((r) => r.source));
          return json(200, { q, results, sources: (await store.listSources()).filter((s) => ids.has(s.id) && visible(s)).map(summary) });
        }
        let s = await store.findAddress(ref.chain, ref.address) ?? await store.getSource(sourceId(ref.chain, ref.address));
        if (!s) {
          if (!(await store.hit(`l:${ip}`, 3_600_000, cfg.lookupsPerHour, now()))) return json(429, { error: 'too many new lookups; try again later' });
          const r = await firstLook(ref).catch((e) => ({ error: String(e.message ?? e).slice(0, 160) }));
          if (r.error) return json(200, { q, lookup: { ok: false, reason: r.error } });
          s = await store.getSource(r.id);
        }
        if (s.hidden) return json(200, { q, lookup: { ok: false, reason: 'not listed' } });
        if (s.status === 'skipped') return json(200, { q, lookup: { ok: false, reason: `skipped: ${s.reason}` }, source: summary(s) });
        const count = await store.countItems(s.id);
        return json(200, { q, lookup: { ok: true, new: s.origin === 'search' && s.added === today() }, source: summary({ ...s, count }), page: 0, more: count > PAGE, items: (await store.pageItems(s.id, 0, PAGE)).map(view) });
      }
      return json(404, { error: 'not found' });
    } catch (e) { return json(500, { error: 'something went wrong' }); } finally { store.flush(); }
  }

  // one gentle pass within this run's call budget: collections being indexed first, then a daily
  // "anything new?" check on finished ones
  async function cron() {
    const day = today(); const fetcher = fetcherFor(); const started = now(); const errors = [];
    await store.sweep(now());
    const all = (await store.listSources()).filter((s) => !s.hidden && s.status !== 'skipped' && s.address);
    const todo = [...all.filter((s) => s.status === 'indexing'), ...all.filter((s) => s.status === 'done' && s.checked_on !== day)];
    for (const s of todo) {
      if (fetcher.left() < 20) break;
      if (s.reads?.day !== day) s.reads = { day, n: 0 };
      const r = reader(s, fetcher);
      try {
        if (s.chain === 'ronin' && !s.total) { const info = await r.probe(); s.total = info.total; s.enumerable = info.enumerable; }
        if (s.status === 'done') { // finished: look for new items once a day
          if (s.chain === 'icp') { const got = await r.read(s.cursor ?? null, 100); if (got.items.length) { s.cursor = got.cursor; await store.addItems(s.id, got.items.filter(keep(s)), cfg.maxItemsPerSource); } }
          else if (s.total > cfg.maxItemsPerSource || s.sample) { const got = await step(s, r, 10); await store.addItems(s.id, got.items, cfg.maxItemsPerSource); }
          s.checked_on = day;
        } else {
          while (s.status === 'indexing' && s.reads.n < cfg.readsPerSourcePerDay && fetcher.left() >= 20) {
            const got = await step(s, r, s.chain === 'icp' ? 100 : 10);
            const fresh = await store.addItems(s.id, got.items, cfg.maxItemsPerSource);
            const count = await store.countItems(s.id);
            if (got.sampled) { s.quiet = fresh ? 0 : (s.quiet ?? 0) + got.items.length; if (s.quiet >= 400) s.status = 'done'; }
            if (count >= cfg.maxItemsPerSource) s.status = 'done';
            if (count >= 50 && !s.junk_checked) { s.junk_checked = true; const why = junk(await store.pageItems(s.id, 0, 50)); if (why) Object.assign(s, { status: 'skipped', reason: why }); }
          }
        }
        s.updated = day; delete s.error;
      } catch (e) { s.error = String(e.message).slice(0, 120); errors.push(`${s.id}: ${s.error}`); }
      delete s.count;
      await store.putSource(s);
    }
    await store.setMeta('cron', { at: new Date(started).toISOString(), ms: now() - started, calls: cfg.callsPerRequest - fetcher.left(), errors });
    store.flush();
  }
  return { handle, cron, firstLook };
}
