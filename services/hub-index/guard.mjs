// Outside calls: https only (ipfs:// through the gateway), never to local or private addresses,
// a timeout and a size cap each, and a budget of calls per request (Workers allow ~50).
// The service only fetches RPC endpoints from its settings and metadata/picture URLs that a
// collection itself returns; it never proxies arbitrary URLs.
const PRIVATE = [/^10\./, /^127\./, /^169\.254\./, /^172\.(1[6-9]|2\d|3[01])\./, /^192\.168\./, /^0\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, /^::1$/, /^fc/i, /^fd/i, /^fe80/i, /^::ffff:/i, /^::$/];
export const isPrivate = (ip) => PRIVATE.some((r) => r.test(ip));
const isIp = (h) => /^[\d.]+$/.test(h) || h.includes(':');

export function normalizeUrl(u, gateway = 'https://ipfs.io/ipfs/') {
  const s = String(u ?? '').trim();
  if (s.startsWith('ipfs://')) return gateway + s.slice(7).replace(/^ipfs\//, '');
  try { const url = new URL(s); return url.protocol === 'https:' ? url.href : null; } catch { return null; }
}
export function checkHost(url) {
  const h = new URL(url).hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || !h.includes('.') && !h.includes(':')) throw new Error('not a public address');
  if (isIp(h) && isPrivate(h)) throw new Error('not a public address');
  return h;
}
const dataResponse = (u) => {
  const [meta, data] = [u.slice(5, u.indexOf(',')), u.slice(u.indexOf(',') + 1)];
  const text = meta.endsWith(';base64') ? atob(data) : decodeURIComponent(data);
  return new Response(text, { status: 200 });
};

// fetcher(url, init) -> Response. `resolve` (Node only) also checks what a name resolves to.
export function makeFetcher({ budget = 45, timeoutMs = 8000, maxBytes = 2_000_000, gateway, resolve } = {}) {
  let used = 0;
  const f = async (u, init = {}) => {
    const href = String(u instanceof Request ? u.url : u);
    if (href.startsWith('data:')) return dataResponse(href);
    const url = normalizeUrl(href, gateway);
    if (!url) throw new Error('not an https URL');
    const host = checkHost(url);
    if (resolve && !isIp(host)) { const ips = await resolve(host); if (!ips.length || ips.some(isPrivate)) throw new Error('not a public address'); }
    if (++used > budget) throw new Error('out of outside calls for this request');
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const r = await fetch(u instanceof Request ? u : url, { ...init, signal: ctl.signal, redirect: 'manual' });
      if (r.status >= 300 && r.status < 400 && r.headers.get('location')) return f(new URL(r.headers.get('location'), url).href, init);
      const buf = await r.arrayBuffer();
      if (buf.byteLength > maxBytes) throw new Error('response too large');
      return new Response(buf, { status: r.status, headers: r.headers });
    } finally { clearTimeout(t); }
  };
  f.left = () => budget - used;
  return f;
}
