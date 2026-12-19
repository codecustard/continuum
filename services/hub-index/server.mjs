// HTTP for the Hub: GET /index.json, /source/:id?page=, /search?q=, /health. Read-only, JSON, CORS.
import { createServer } from 'node:http';
import { config } from './config.mjs';
import { classify, sourceId } from './ids.mjs';
import { summary } from './store.mjs';

const PAGE = 20;
const view = (it) => ({ id: it.ref, name: it.name, what: it.what, image: it.image });

export function makeServer(store, lookup, limits, cfg = config) {
  const visible = () => [...store.sources.values()].filter((s) => !s.hidden && s.status !== 'skipped');
  const page = (s, n) => { const all = store.items.get(s.id) ?? []; return { source: summary(s, all.length), page: n, more: (n + 1) * PAGE < all.length, items: all.slice(n * PAGE, n * PAGE + PAGE).map(view) }; };
  return createServer(async (req, res) => {
    const send = (code, body) => {
      res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': cfg.allowOrigin, 'cache-control': code === 200 ? 'public, max-age=60' : 'no-store', vary: 'origin' });
      res.end(JSON.stringify(body));
    };
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'access-control-allow-origin': cfg.allowOrigin, 'access-control-allow-methods': 'GET', 'access-control-max-age': '86400' }); return res.end(); }
    if (req.method !== 'GET') return send(405, { error: 'GET only' });
    const ip = (cfg.trustProxy && String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim()) || req.socket.remoteAddress;
    if (!limits.request(ip)) return send(429, { error: 'slow down' });
    const url = new URL(req.url, 'http://x');
    try {
      if (url.pathname === '/health') return send(200, { ok: true, sources: store.sources.size });
      if (url.pathname === '/index.json') return send(200, { sources: visible().map((s) => summary(s, (store.items.get(s.id) ?? []).length)) });
      const m = /^\/source\/([a-z0-9-]{1,40})$/.exec(url.pathname);
      if (m) {
        const s = store.sources.get(m[1]);
        if (!s || s.hidden || s.status === 'skipped') return send(404, { error: 'no such collection' });
        return send(200, page(s, Math.max(0, Math.min(10_000, Number(url.searchParams.get('page')) || 0))));
      }
      if (url.pathname === '/search') {
        const q = String(url.searchParams.get('q') ?? '').slice(0, 120);
        const ref = classify(q);
        if (ref.kind === 'words') {
          const w = ref.q.toLowerCase();
          if (w.length < 2) return send(200, { q, results: [] });
          const results = [];
          for (const s of visible()) for (const it of store.items.get(s.id) ?? []) if (it.name.toLowerCase().includes(w)) { results.push({ source: s.id, ...view(it) }); if (results.length >= 200) break; }
          const ids = new Set(results.map((r) => r.source));
          return send(200, { q, results, sources: visible().filter((s) => ids.has(s.id)).map((s) => summary(s, (store.items.get(s.id) ?? []).length)) });
        }
        let id = store.findAddress(ref.chain, ref.address)?.id ?? sourceId(ref.chain, ref.address);
        if (!store.sources.has(id)) {
          if (!limits.lookup(ip)) return send(429, { error: 'too many new lookups; try again later' });
          const r = await lookup.firstLook(ref).catch((e) => ({ error: String(e.message ?? e).slice(0, 160) }));
          if (r.error) return send(200, { q, lookup: { ok: false, reason: r.error } });
          id = r.id;
        }
        const s = store.sources.get(id);
        if (s.hidden) return send(200, { q, lookup: { ok: false, reason: 'not listed' } });
        if (s.status === 'skipped') return send(200, { q, lookup: { ok: false, reason: `skipped: ${s.reason}` }, source: summary(s, 0) });
        return send(200, { q, lookup: { ok: true, new: s.origin === 'search' && s.added === store.today() }, ...page(s, 0) });
      }
      return send(404, { error: 'not found' });
    } catch (e) { return send(500, { error: 'something went wrong' }); }
  });
}
