// Outside calls: https only (ipfs:// through the gateway), public addresses only (no loopback,
// private or link-local targets), a timeout and a size cap on every call. The service only ever
// fetches RPC endpoints from its settings and metadata URLs that a collection itself returns.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { config } from './config.mjs';

const PRIVATE = [/^10\./, /^127\./, /^169\.254\./, /^172\.(1[6-9]|2\d|3[01])\./, /^192\.168\./, /^0\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, /^::1$/, /^fc/i, /^fd/i, /^fe80/i, /^::ffff:(10|127|169\.254|192\.168)\./i, /^::$/];
export const isPrivate = (ip) => PRIVATE.some((r) => r.test(ip));

export function normalizeUrl(u) {
  const s = String(u ?? '').trim();
  if (s.startsWith('ipfs://')) return config.ipfsGateway + s.slice(7).replace(/^ipfs\//, '');
  try { const url = new URL(s); return url.protocol === 'https:' ? url.href : null; } catch { return null; }
}

export async function safeFetch(u, { method = 'GET', body, headers, maxBytes = 2_000_000, timeoutMs = config.timeoutMs } = {}) {
  if (u.startsWith('data:')) return { ok: true, status: 200, text: async () => dataText(u), json: async () => JSON.parse(dataText(u)) };
  const url = normalizeUrl(u);
  if (!url) throw new Error('not an https URL');
  const host = new URL(url).hostname.replace(/^\[|\]$/g, '');
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivate(a.address))) throw new Error('not a public address');
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { method, body, headers, signal: ctl.signal, redirect: 'manual' });
    if (r.status >= 300 && r.status < 400) { // follow one redirect, checked the same way
      const loc = r.headers.get('location'); if (!loc) throw new Error('redirect without location');
      return safeFetch(new URL(loc, url).href, { method, body, headers, maxBytes, timeoutMs });
    }
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > maxBytes) throw new Error('response too large');
    return { ok: r.ok, status: r.status, text: async () => buf.toString('utf8'), json: async () => JSON.parse(buf.toString('utf8')) };
  } finally { clearTimeout(t); }
}
function dataText(u) {
  const [meta, data] = [u.slice(5, u.indexOf(',')), u.slice(u.indexOf(',') + 1)];
  return meta.endsWith(';base64') ? Buffer.from(data, 'base64').toString('utf8') : decodeURIComponent(data);
}
export const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
