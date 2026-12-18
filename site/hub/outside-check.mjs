// Checks site/hub/outside.json, the outside collections the hub shows in index mode.
//   node site/hub/outside-check.mjs            # shape + wording (CI, no network)
//   node site/hub/outside-check.mjs --rehash   # also re-fetch each picture and report changed sha256
// Index mode: name, a picture linked from the maker's own site, their short description, a link back.
// No copies, no reuse, no Continuum records. See docs/outside.md.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';

const here = (p) => new URL(p, import.meta.url).pathname;
const data = JSON.parse(readFileSync(here('outside.json'), 'utf8'));
// Words the public page must not use for outside collections (legal review open).
export const BANNED = /\b(nfts?|tokens?|on-?chain|canisters?|wallets?|mint(ed|ing)?|trad(e|es|ed|ing)|owns?|owned|owner|prices?|markets?|marketplace)\b/i;
const errs = [];
const httpsUrl = (u) => { try { return new URL(u).protocol === 'https:'; } catch { return false; } };
const text = (where, s) => { if (typeof s !== 'string' || !s.trim()) errs.push(`${where}: missing`); else if (BANNED.test(s)) errs.push(`${where}: uses "${s.match(BANNED)[0]}"`); };

if (!Array.isArray(data.collections)) errs.push('collections: not a list');
for (const [ci, c] of (data.collections ?? []).entries()) {
  const at = `collections[${ci}]`;
  if (!/^[a-z0-9-]+$/.test(c.id ?? '')) errs.push(`${at}.id: lowercase slug`);
  if (typeof c.hidden !== 'boolean') errs.push(`${at}.hidden: true or false`);
  for (const k of ['name', 'credit', 'reuse']) text(`${at}.${k}`, c[k]);
  if (c.reuse !== 'Ask the maker before using.') errs.push(`${at}.reuse: must read "Ask the maker before using."`);
  if (!httpsUrl(c.link)) errs.push(`${at}.link: https URL`);
  if (!Array.isArray(c.items) || !c.items.length) errs.push(`${at}.items: empty`);
  for (const [i, it] of (c.items ?? []).entries()) {
    const ia = `${at}.items[${i}]`;
    text(`${ia}.name`, it.name); text(`${ia}.what`, it.what);
    if (!httpsUrl(it.image)) errs.push(`${ia}.image: https URL (a link, never a copy)`);
    if (!httpsUrl(it.link)) errs.push(`${ia}.link: https URL`);
    if (!/^[0-9a-f]{64}$/.test(it.sha256 ?? '')) errs.push(`${ia}.sha256: hex sha256 of the picture when listed`);
  }
}
// Hotlinks only: no picture files from an outside collection inside the site.
const files = new Set((data.collections ?? []).flatMap((c) => (c.items ?? []).map((it) => { try { return new URL(it.image).pathname.split('/').pop(); } catch { return ''; } })));
const walk = (d) => readdirSync(d).flatMap((f) => { const p = `${d}/${f}`; return statSync(p).isDirectory() ? walk(p) : [p]; });
for (const f of walk(here('..'))) if (files.has(f.split('/').pop())) errs.push(`${f}: a copy of an outside picture; link to it instead`);

if (process.argv.includes('--rehash')) {
  for (const c of data.collections) for (const it of c.items) {
    try {
      const r = await fetch(it.image);
      const h = createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex');
      if (!r.ok) console.log(`${c.id} · ${it.name}: HTTP ${r.status}`);
      else if (h !== it.sha256) console.log(`${c.id} · ${it.name}: picture changed (${it.sha256.slice(0, 12)} → ${h.slice(0, 12)})`);
    } catch (e) { console.log(`${c.id} · ${it.name}: ${e.message}`); }
  }
}
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
const shown = data.collections.filter((c) => !c.hidden);
console.log(`outside.json ok: ${shown.length} shown, ${data.collections.length - shown.length} hidden, ${shown.reduce((n, c) => n + c.items.length, 0)} items`);
