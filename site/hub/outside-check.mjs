// Checks the hub's outside collections: site/hub/outside.json (sources) and each source's snapshot.
//   node site/hub/outside-check.mjs     # shape, wording, no picture copies (CI, no network)
// Live text can't be checked here; the hub filters it when it draws (site/hub/src/outside-words.js).
// Index mode: name, a picture linked from the maker's site, their short description, a link back.
// No copies, no reuse, no Continuum records. See docs/outside.md.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { BANNED } from './src/outside-words.js';

const here = (p) => new URL(p, import.meta.url).pathname;
const data = JSON.parse(readFileSync(here('outside.json'), 'utf8'));
const errs = [];
const httpsUrl = (u) => { try { return new URL(u).protocol === 'https:'; } catch { return false; } };
const text = (where, s, optional = false) => {
  if (typeof s !== 'string' || (!optional && !s.trim())) errs.push(`${where}: missing`);
  else if (BANNED.test(s)) errs.push(`${where}: uses "${s.match(BANNED)[0]}"`);
};
const ADAPTERS = ['icrc7', 'list'];
const pictures = new Set();

if (!Array.isArray(data.sources) || !data.sources.length) errs.push('sources: empty');
for (const [i, s] of (data.sources ?? []).entries()) {
  const at = `sources[${i}]`;
  if (!/^[a-z0-9-]+$/.test(s.id ?? '')) errs.push(`${at}.id: lowercase slug`);
  if (!ADAPTERS.includes(s.adapter)) errs.push(`${at}.adapter: one of ${ADAPTERS.join(', ')}`);
  if (typeof s.hidden !== 'boolean') errs.push(`${at}.hidden: true or false`);
  for (const k of ['name', 'credit', 'reuse']) text(`${at}.${k}`, s[k]);
  if (s.reuse !== 'Ask the maker before using.') errs.push(`${at}.reuse: must read "Ask the maker before using."`);
  for (const k of ['link', 'item_link']) if (!httpsUrl(s[k])) errs.push(`${at}.${k}: https URL`);
  if (!s.live?.image_host) errs.push(`${at}.live.image_host: the host pictures are linked from`);
  if (s.adapter === 'icrc7' && !httpsUrl(s.live?.host)) errs.push(`${at}.live.host: https URL`);
  if (s.adapter === 'list' && !s.build?.kind) errs.push(`${at}.build.kind: how the daily list is built`);
  if (!Array.isArray(s.exclude) || s.exclude.some((n) => !Number.isInteger(n))) errs.push(`${at}.exclude: list of item ids`);
  let snap;
  try { snap = JSON.parse(readFileSync(here(s.snapshot), 'utf8')); } catch { errs.push(`${at}.snapshot: can't read ${s.snapshot}`); continue; }
  if (!Array.isArray(snap.items) || !snap.items.length) { errs.push(`${s.snapshot}: no items`); continue; }
  for (const [k, row] of snap.items.entries()) {
    const [id, name, what, file] = Array.isArray(row) ? row : [];
    const w = `${s.snapshot} items[${k}]`;
    if (!Number.isInteger(id)) errs.push(`${w}: id`);
    text(`${w} name`, name); text(`${w} description`, what, true);
    const url = /^https:/.test(file ?? '') ? file : (snap.image_base ?? '') + (file ?? '');
    try { if (new URL(url).host !== s.live?.image_host) errs.push(`${w}: picture not on ${s.live?.image_host}`); } catch { errs.push(`${w}: picture address`); }
    pictures.add(url.split('/').pop());
    if ((s.exclude ?? []).includes(id)) errs.push(`${w}: excluded item still in the snapshot`);
  }
}
// Hotlinks only: no picture files from an outside collection inside the site.
const walk = (d) => readdirSync(d).flatMap((f) => { const p = `${d}/${f}`; return statSync(p).isDirectory() ? walk(p) : [p]; });
for (const f of walk(here('..'))) if (pictures.has(f.split('/').pop())) errs.push(`${f}: a copy of an outside picture; link to it instead`);

if (errs.length) { console.error(errs.slice(0, 40).join('\n') + (errs.length > 40 ? `\n…and ${errs.length - 40} more` : '')); process.exit(1); }
const shown = data.sources.filter((s) => !s.hidden);
console.log(`outside.json ok: ${shown.length} shown, ${data.sources.length - shown.length} hidden; snapshots ok`);
