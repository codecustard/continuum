// ICRC-7 collections on ICP, query calls only.
import { HttpAgent, Actor } from '@dfinity/agent';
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

export function icrc7(canister, { host, fetcher, gateway, verify = true }) {
  let a;
  const actor = async () => (a ??= Actor.createActor(idl, { agent: await HttpAgent.create({ host, fetch: fetcher, retryTimes: 0, verifyQuerySignatures: verify }), canisterId: canister }));
  const toItem = async (id, m) => {
    let kv = Object.fromEntries((m ?? []).map(([k, v]) => [strip(k), plain(v)]));
    if (!kv.name && !kv.image && typeof kv.metadata === 'string') { try { kv = { ...kv, ...(await (await fetcher(kv.metadata)).json()) }; } catch {} }
    return shape(kv, String(id), gateway);
  };
  return {
    async probe() {
      const x = await actor();
      const [name, total] = await Promise.all([x.icrc7_name().catch(() => null), x.icrc7_total_supply()]);
      if (!Number(total)) throw new Error('empty collection');
      return { name: name || canister, total: Number(total), link: `https://dashboard.internetcomputer.org/canister/${canister}` };
    },
    // read up to n items after the cursor (an item id, or null for the start)
    async read(after, n) {
      const x = await actor();
      const take = Math.min(n, 100);
      const ids = await x.icrc7_tokens(after == null ? [] : [BigInt(after)], [BigInt(take)]);
      if (!ids.length) return { items: [], cursor: after, done: true };
      const md = await x.icrc7_token_metadata(ids);
      const items = await Promise.all(md.map((m, i) => toItem(ids[i], m[0])));
      return { items, cursor: String(ids[ids.length - 1]), done: ids.length < take };
    },
  };
}
