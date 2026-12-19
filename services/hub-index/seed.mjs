// The starting index: the Hub's built lists (site/hub/outside.json + outside/<id>.json) as sources
// the service then keeps up to date itself.
//   node services/hub-index/seed.mjs --sql > seed.sql   # for D1: wrangler d1 execute ... --file seed.sql
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export function seedRows(hubDir, day = new Date().toISOString().slice(0, 10)) {
  const cfg = JSON.parse(readFileSync(join(hubDir, 'outside.json'), 'utf8'));
  const out = [];
  for (const c of cfg.sources ?? []) {
    if (!c.snapshot || !existsSync(join(hubDir, c.snapshot))) continue;
    const snap = JSON.parse(readFileSync(join(hubDir, c.snapshot), 'utf8'));
    const typed = c.build?.group;
    const items = snap.items.map(([id, name, what, file]) => {
      const image = /^https:/.test(file) ? file : (snap.image_base ?? '') + file;
      return { key: typed ? `t:${id}` : `n:${name}|${image}`, ref: String(id), name, what, image, type: typed ? String(id) : null };
    });
    const icp = c.adapter === 'icrc7';
    out.push({ source: {
      id: c.id, name: c.name, link: c.link, kind: c.kind ?? null, hidden: !!c.hidden, origin: 'seed', added: day, updated: day, status: 'done',
      chain: icp ? 'icp' : 'ronin', address: icp ? c.live?.collection : c.build?.contract,
      cursor: icp ? (snap.last_id != null ? String(snap.last_id) : null) : 0, skip_kinded: icp, sample: !icp, total: null, checked_on: day,
    }, items });
  }
  return out;
}
const q = (v) => (v == null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
export function seedSql(rows) {
  const lines = [];
  for (const { source: s, items } of rows) {
    lines.push(`INSERT OR REPLACE INTO sources (id, chain, address, status, hidden, added, data) VALUES (${[s.id, s.chain, s.address, s.status, s.hidden ? 1 : 0, s.added, JSON.stringify(s)].map(q).join(', ')});`);
    items.forEach((it, i) => lines.push(`INSERT OR IGNORE INTO items (source, key, n, ref, name, what, image, type) VALUES (${[s.id, it.key, i + 1, it.ref, it.name, it.what ?? '', it.image, it.type].map(q).join(', ')});`));
  }
  return lines.join('\n') + '\n';
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop()) && process.argv.includes('--sql')) {
  process.stdout.write(seedSql(seedRows(new URL('../../site/hub/', import.meta.url).pathname)));
}
