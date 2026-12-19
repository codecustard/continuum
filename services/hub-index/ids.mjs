// What a search query is: a collection address/id we could read, or just words.
export function classify(q) {
  const s = String(q ?? '').trim();
  if (/^0x[0-9a-fA-F]{40}$/.test(s)) return { kind: 'evm', chain: 'ronin', address: s.toLowerCase() };
  if (/^ronin:[0-9a-fA-F]{40}$/i.test(s)) return { kind: 'evm', chain: 'ronin', address: '0x' + s.slice(6).toLowerCase() };
  if (/^[a-z0-9]{5}-[a-z0-9]{5}-[a-z0-9]{5}-[a-z0-9]{5}-cai$/.test(s)) return { kind: 'icp', chain: 'icp', address: s };
  if (/^0x[0-9a-fA-F]{64}$/.test(s)) return { kind: 'sui', chain: 'sui', address: s.toLowerCase() };
  return { kind: 'words', q: s.slice(0, 80) };
}
export const sourceId = (chain, address) => `${chain}-${address.replace(/^0x/, '').replace(/-cai$/, '').replace(/-/g, '').slice(0, 10)}`;
