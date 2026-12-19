// ERC-721 collections on Ronin: the public RPC (eth_call only, batched so one request reads many
// items) plus each item's own metadata URL, fetched server-side (metadata hosts often block browsers).
import { shape } from './shape.mjs';

const u = (n) => BigInt(n).toString(16).padStart(64, '0');
const str = (hex) => {
  if (!hex || hex === '0x' || hex.length < 130) return null;
  const b = hex.slice(2); const off = parseInt(b.slice(0, 64), 16) * 2; const len = parseInt(b.slice(off, off + 64), 16) * 2;
  const bytes = b.slice(off + 64, off + 64 + len).match(/../g) ?? [];
  return new TextDecoder().decode(new Uint8Array(bytes.map((x) => parseInt(x, 16))));
};
// Public Ronin RPCs take at most 3 calls per batch.
export function erc721(address, { rpc, fetcher, gateway, per = 3 }) {
  const batch = async (datas) => {
    if (datas.length > per) { const out = []; for (let i = 0; i < datas.length; i += per) out.push(...await batch(datas.slice(i, i + per))); return out; }
    const body = datas.map((data, id) => ({ jsonrpc: '2.0', id, method: 'eth_call', params: [{ to: address, data }, 'latest'] }));
    const r = await fetcher(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json(); const out = [];
    if (!Array.isArray(j)) throw new Error(`Ronin RPC: ${j?.error?.message ?? r.status}`);
    for (const x of Array.isArray(j) ? j : [j]) out[x.id] = x.error ? null : x.result;
    return out;
  };
  return {
    async probe() {
      const [name, supply, first] = await batch(['0x06fdde03', '0x18160ddd', '0x4f6ccce7' + u(0)]);
      const total = supply && supply !== '0x' ? Number(BigInt(supply)) : 0;
      if (!total) throw new Error('no collection found at this address on Ronin');
      return { name: str(name) || address, total, enumerable: !!(first && first !== '0x'), link: `https://app.roninchain.com/address/${address}` };
    },
    // read up to n items: indexes from `from` in order, or random ones
    async read(from, n, { total, enumerable = true, random = false }) {
      const idx = [];
      for (let k = 0; k < n; k++) { const i = random ? Math.floor(Math.random() * total) : from + k; if (i < total) idx.push(i); }
      if (!idx.length) return { items: [], used: 0 };
      const ids = enumerable ? (await batch(idx.map((i) => '0x4f6ccce7' + u(i)))).map((h) => (h && h !== '0x' ? BigInt(h) : null)) : idx.map((i) => BigInt(i + 1));
      const uris = await batch(ids.map((id) => '0xc87b56dd' + u(id ?? 0n)));
      const items = [];
      for (let k = 0; k < ids.length; k++) {
        const uri = ids[k] != null && str(uris[k]);
        if (!uri) continue;
        try { items.push(shape(await (await fetcher(uri.replace('{id}', ids[k].toString()))).json(), ids[k].toString(), gateway)); } catch (e) { if (/out of outside calls/.test(e.message)) break; }
      }
      return { items, used: idx.length };
    },
  };
}
