// Indexes the sets in catalog/collections/sources.json (proposal 0008):
//   - writes a wrapper record per set to catalog/collections/<id>.json
//   - samples items, reads trait layers out of their art, and writes site/hub/collections.json for the hub
//   node catalog/collections.ts [--sample 48] [--offline]
// Art is only read here to find trait layers; the hub shows it straight from the chain's own gateway.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const R = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const args = process.argv.slice(2);
const SAMPLE = Number(args[args.indexOf('--sample') + 1]) || 48;
const OFFLINE = args.includes('--offline');
const src = JSON.parse(readFileSync(`${R}/catalog/collections/sources.json`, 'utf8'));

// --- EXT token ids: "\x0Atid" + canister bytes + u32 index, as a principal (CRC32 + base32) ---
const B32 = 'abcdefghijklmnopqrstuvwxyz234567';
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const b32enc = (b: Uint8Array) => { let bits = 0, v = 0, out = ''; for (const x of b) { v = (v << 8) | x; bits += 8; while (bits >= 5) { out += B32[(v >>> (bits - 5)) & 31]; bits -= 5; } } if (bits) out += B32[(v << (5 - bits)) & 31]; return out; };
const b32dec = (s: string) => { const out: number[] = []; let bits = 0, v = 0; for (const ch of s) { v = (v << 5) | B32.indexOf(ch); bits += 5; if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8; } } return Uint8Array.from(out); };
const principalBytes = (text: string) => b32dec(text.replace(/-/g, '')).slice(4);
const principalText = (b: Uint8Array) => { const c = crc32(b); const s = b32enc(Uint8Array.from([c >>> 24, (c >>> 16) & 255, (c >>> 8) & 255, c & 255, ...b])); return s.match(/.{1,5}/g)!.join('-'); };
export const extTokenId = (canister: string, index: number) =>
  principalText(Uint8Array.from([10, 116, 105, 100, ...principalBytes(canister), (index >>> 24) & 255, (index >>> 16) & 255, (index >>> 8) & 255, index & 255]));
// self-check against a token id Entrepot shows for Motoko Ghost #7322 (index 7321)
if (extTokenId('oeee4-qaaaa-aaaak-qaaeq-cai', 7321) !== '37fkh-fakor-uwiaa-aaaaa-cuaab-eaqca-aadsm-q') throw new Error('EXT token id encoding is wrong');

const fill = (t: string, s: any, i: number) => t.replace('{canister}', s.canister).replace('{tokenid}', extTokenId(s.canister, i)).replace('{index}', String(i)).replace('{n}', String(i + 1));

// trait layers: Party Hats name layers "Phat__Yellow_Ph"; Motoko Ghosts "L3_eyes-9" / "eyes-9"
const traitsOf = (svg: string, s: any) => {
  const out: Record<string, string> = {};
  for (const [prefix, label] of Object.entries<string>(s.traitLayers ?? {})) {
    const a = svg.match(new RegExp(`id="${prefix}__([A-Za-z0-9]+(?:_[A-Za-z0-9]+)*?)_[A-Za-z]{1,3}"`));
    const b = svg.match(new RegExp(`id="(?:L\\d+_)?${prefix}-(\\d+)"`));
    if (a) out[label] = a[1].replace(/_/g, ' ');
    else if (b) out[label] = `#${b[1]}`;
  }
  return out;
};

const hubSets: any[] = [];
for (const s of src.sets) {
  const step = Math.max(1, Math.floor(s.count / SAMPLE));
  const idx = Array.from({ length: Math.min(SAMPLE, s.count) }, (_, k) => k * step);
  const prev = existsSync(`${R}/site/hub/collections.json`) ? JSON.parse(readFileSync(`${R}/site/hub/collections.json`, 'utf8')).sets.find((x: any) => x.id === s.id) : null;
  let items = idx.map((i) => ({ i, traits: prev?.items?.find((p: any) => p.i === i)?.traits ?? {} }));
  if (!OFFLINE && s.traitLayers) {
    items = [];
    for (let k = 0; k < idx.length; k += 8) {
      const batch = await Promise.all(idx.slice(k, k + 8).map(async (i) => {
        try { const r = await fetch(fill(s.art, s, i)); return { i, traits: traitsOf(await r.text(), s) }; } catch { return { i, traits: {} }; }
      }));
      items.push(...batch);
    }
  }
  const record = {
    format: 'continuum.content/0', kind: 'collection', game: 'continuum-hub', id: s.id, name: s.name, license: null,
    body: {
      name: s.name, summary: s.summary,
      wraps: { chain: s.chain, standard: s.standard, canister: s.canister, count: s.count, art: s.art, thumb: s.thumb, artType: s.artType },
      each: s.each, ...(s.layers ? { layers: s.layers } : {}), ...(s.wear ? { wear: s.wear } : {}),
      rights: { holder: s.artBy, contact: s.source },
    },
  };
  writeFileSync(`${R}/catalog/collections/${s.id}.json`, JSON.stringify(record, null, 2) + '\n');
  hubSets.push({ ...s, items });
  console.log(s.id, items.length, 'items,', items.filter((x) => Object.keys(x.traits).length).length, 'with traits');
}
writeFileSync(`${R}/site/hub/collections.json`, JSON.stringify({ indexed: new Date().toISOString().slice(0, 10), sets: hubSets }));
