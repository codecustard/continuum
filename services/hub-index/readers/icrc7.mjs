// ICRC-7 collections on ICP, query calls only.
import { HttpAgent, Actor } from '@dfinity/agent';
import { config } from '../config.mjs';
import { safeFetch } from '../safefetch.mjs';
import { shape } from './shape.mjs';

const idl = ({ IDL }) => {
  const V = IDL.Rec();
  V.fill(IDL.Variant({ Array: IDL.Vec(V), Blob: IDL.Vec(IDL.Nat8), Int: IDL.Int, Map: IDL.Vec(IDL.Tuple(IDL.Text, V)), Nat: IDL.Nat, Text: IDL.Text }));
  return IDL.Service({
    icrc7_name: IDL.Func([], [IDL.Text], ['query']),
    icrc7_total_supply: IDL.Func([], [IDL.Nat], ['query']),
    icrc7_tokens: IDL.Func([IDL.Opt(IDL.Nat), IDL.Opt(IDL.Nat)], [IDL.Vec(IDL.Nat)], ['query']),
    icrc7_token_metadata: IDL.Func([IDL.Vec(IDL.Nat)], [IDL.Vec(IDL.Opt(IDL.Vec(IDL.Tuple(IDL.Text, V))))], ['query']),
  });
};
const plain = (v) => v == null ? null : 'Text' in v ? v.Text : 'Nat' in v ? String(v.Nat) : 'Int' in v ? String(v.Int)
  : 'Map' in v ? Object.fromEntries(v.Map.map(([k, x]) => [k, plain(x)])) : 'Array' in v ? v.Array.map(plain) : null;
const strip = (k) => k.replace(/^icrc7:(metadata:uri:)?/, '').replace(/^icrc97:/, '');
const withTimeout = (p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), config.timeoutMs))]);

export function icrc7(canister, { host = config.icpHost, fetcher = safeFetch } = {}) {
  let a;
  const actor = async () => (a ??= Actor.createActor(idl, { agent: await HttpAgent.create({ host, retryTimes: 1 }), canisterId: canister }));
  const toItem = async (id, m) => {
    let kv = Object.fromEntries((m ?? []).map(([k, v]) => [strip(k), plain(v)]));
    if (!kv.name && !kv.image && typeof kv.metadata === 'string') { try { kv = { ...kv, ...(await (await fetcher(kv.metadata)).json()) }; } catch {} }
    return { ...shape(kv, null), ref: String(id) };
  };
  return {
    async probe() {
      const x = await actor();
      const name = await withTimeout(x.icrc7_name()).catch(() => null);
      const total = Number(await withTimeout(x.icrc7_total_supply()));
      if (!total) throw new Error('empty collection');
      return { name: name || canister, total, link: `https://dashboard.internetcomputer.org/canister/${canister}` };
    },
    // read up to n items after the cursor (an item id, or null for the start)
    async read(after, n) {
      const x = await actor();
      const ids = await withTimeout(x.icrc7_tokens(after == null ? [] : [BigInt(after)], [BigInt(Math.min(n, 100))]));
      if (!ids.length) return { items: [], cursor: after, done: true };
      const md = await withTimeout(x.icrc7_token_metadata(ids));
      const items = await Promise.all(md.map((m, i) => toItem(ids[i], m[0])));
      return { items, cursor: String(ids[ids.length - 1]), done: ids.length < Math.min(n, 100) };
    },
  };
}
