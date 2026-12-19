// ERC-721 collections on Ronin, read through the public RPC (eth_call only) plus each item's own
// metadata URL, fetched here on the server (their metadata hosts often block browsers).
import { config } from '../config.mjs';
import { safeFetch } from '../safefetch.mjs';
import { shape } from './shape.mjs';

const u = (n) => BigInt(n).toString(16).padStart(64, '0');
const str = (hex) => {
  if (!hex || hex === '0x') return null;
  const b = Buffer.from(hex.slice(2), 'hex'); if (b.length < 64) return null;
  const off = Number(b.readBigUInt64BE(24)); const len = Number(b.readBigUInt64BE(off + 24));
  return b.subarray(off + 32, off + 32 + len).toString('utf8');
};
export function erc721(address, { rpc = config.roninRpc, fetcher = safeFetch } = {}) {
  const call = async (data) => {
    const r = await fetcher(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: address, data }, 'latest'] }) });
    const j = await r.json(); if (j.error) throw new Error(j.error.message ?? 'rpc error'); return j.result;
  };
  let byIndex = null;
  const idAt = async (i) => {
    if (byIndex !== false) {
      try { const id = BigInt(await call('0x4f6ccce7' + u(i))); byIndex = true; return id; } catch { if (byIndex) throw new Error('tokenByIndex failed'); byIndex = false; }
    }
    return BigInt(i + 1); // no enumeration: try ids from 1
  };
  const item = async (id) => {
    const uri = str(await call('0xc87b56dd' + u(id)));
    if (!uri) return null;
    const m = await (await fetcher(uri.replace('{id}', id.toString()))).json();
    return { ...shape(m, null), ref: id.toString() };
  };
  return {
    async probe() {
      const name = str(await call('0x06fdde03').catch(() => null)) ?? null;
      const raw = await call('0x18160ddd').catch(() => '0x');
      const total = raw && raw !== '0x' ? Number(BigInt(raw)) : 0;
      if (!total) throw new Error('no collection found at this address on Ronin');
      return { name: name || address, total, link: `https://app.roninchain.com/address/${address}` };
    },
    // read `n` items starting at index `from`; returns items and how many indexes were consumed
    async read(from, n, total, { random = false } = {}) {
      const out = []; let used = 0;
      for (let k = 0; k < n; k++) {
        const i = random ? Math.floor(Math.random() * total) : from + k;
        if (i >= total) break;
        used++;
        try { const it = await item(await idAt(i)); if (it) out.push(it); } catch {}
      }
      return { items: out, used };
    },
  };
}
