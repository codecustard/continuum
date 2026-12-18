// The record page (site/hub/record.html): any ref or file → the record drawn, its words, license, credit chain,
// storage and a snippet to use it. Bundled with the reference (packages/world) by site/hub/build.mjs, so it checks
// records exactly as validate.ts does. Every string in a record is a stranger's: escaped, capped, never acted on.
import { checkAnyRecord, checkRecordText, checkFeed, validateGameManifest, FEED_SCHEMA, layoutWorld, layoutSvg, reuseOf, reuseWords, creditedName, useLine, epochDate, recordPageUrl } from '../../../packages/world/src/index.ts';
import TEMPLATES from '../../../maker/templates.json';
import { playLinks } from '../../../maker/match.js';

const AGG = 'https://aggregator.walrus-testnet.walrus.space/v1/blobs/';
const GQL = 'https://graphql.testnet.sui.io/graphql';
const MAX = 512 * 1024;
const $ = (s) => document.querySelector(s);
const esc = (s, n = 400) => String(s ?? '').slice(0, n).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const BLOB = /^[A-Za-z0-9_-]{43}$/, ADDR = /^0x[0-9a-fA-F]{1,64}$/;
const REUSE = { free: 'Anyone may reuse it.', credit: 'Anyone may reuse it, with credit.', 'share-alike': 'Reuse keeps the same license.', ask: 'No open license: ask the author before reusing it.' };

let catalog = null;
const catalogP = fetch('../catalog.json').then((r) => (r.ok ? r.json() : null)).then((c) => (catalog = c)).catch(() => null);
const listed = (ref) => (catalog?.records ?? []).find((r) => r.ref === ref || r.walrus === ref);

async function suiContentRef(id) {
  const q = 'query($id: SuiAddress!) { object(address: $id) { asMoveObject { contents { type { repr } json } } } }';
  const res = await fetch(GQL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: q, variables: { id } }) });
  const c = (await res.json())?.data?.object?.asMoveObject?.contents;
  if (!c) throw new Error(`No object ${id} on Sui testnet.`);
  if (!String(c.type?.repr).endsWith('::content_ref::ContentRef')) throw new Error(`${id} is not a ContentRef.`);
  return c.json;
}

// → { text, ref, walrus }
async function fetchRef(ref) {
  ref = ref.trim();
  if (ref.startsWith('walrus:') || BLOB.test(ref)) {
    const blob = ref.replace(/^walrus:/, '');
    if (!BLOB.test(blob)) throw new Error("That isn't a Walrus blob id (43 letters, digits, - or _).");
    const r = await fetch(AGG + blob);
    if (!r.ok) throw new Error(`Walrus doesn't have ${blob} (HTTP ${r.status}). Its storage may have ended.`);
    return { text: await r.text(), ref: 'walrus:' + blob, walrus: 'walrus:' + blob };
  }
  if (ref.startsWith('sui:') || ADDR.test(ref)) {
    const id = ref.replace(/^sui:/, '');
    if (!ADDR.test(id)) throw new Error("That isn't a Sui object id (0x…).");
    const cr = await suiContentRef(id);
    const got = await fetchRef('walrus:' + cr.blob_id);
    return { ...got, ref: 'sui:' + id, sui: cr };
  }
  if (/^https:\/\//.test(ref)) {
    const r = await fetch(ref);
    if (!r.ok) throw new Error(`HTTP ${r.status} from ${ref}`);
    return { text: await r.text(), ref };
  }
  await catalogP;
  const hit = (catalog?.records ?? []).find((r) => `${r.game}/${r.kind}:${r.id}` === ref || `${r.game}/world:${r.id}` === ref);
  if (hit) return fetchRef(hit.walrus ?? hit.ref);
  throw new Error('Paste a record link, or drop a .json file.');
}

const assetUrl = (rec, name) => { const b = rec?.assets?.[name]; return b && BLOB.test(b) ? AGG + b : null; };

// A thing with no art: a simple icon for its core noun (the colours the layout reference uses), and its words.
const NOUN_ICONS = {
  water: '<path d="M10 60 q15 -12 30 0 t30 0 t30 0" stroke="#5aa6d6" stroke-width="8" fill="none"/><path d="M10 80 q15 -12 30 0 t30 0 t30 0" stroke="#5aa6d6" stroke-width="8" fill="none"/>',
  ground: '<rect x="10" y="55" width="100" height="35" rx="6" fill="#a9c98a"/>',
  path: '<path d="M30 100 L50 20 M90 100 L70 20" stroke="#b08a5a" stroke-width="8"/>',
  structure: '<path d="M20 55 L60 20 L100 55 Z" fill="#8a5a2b"/><rect x="30" y="55" width="60" height="45" fill="#8a5a2b"/><rect x="52" y="72" width="16" height="28" fill="#eef2ea"/>',
  plant: '<rect x="55" y="60" width="10" height="40" fill="#6b4a2a"/><circle cx="60" cy="45" r="28" fill="#3f8a3f"/>',
  rock: '<path d="M15 95 L30 50 L60 35 L95 55 L105 95 Z" fill="#888"/>',
  item: '<rect x="35" y="35" width="50" height="50" rx="8" fill="#5a5"/>',
  creature: '<ellipse cx="60" cy="68" rx="38" ry="24" fill="#f2643a"/><circle cx="92" cy="52" r="14" fill="#f2643a"/><circle cx="96" cy="48" r="3" fill="#222"/>',
  npc: '<circle cx="60" cy="35" r="16" fill="#7a3fbf"/><path d="M30 100 Q60 45 90 100 Z" fill="#7a3fbf"/>',
  container: '<rect x="25" y="45" width="70" height="50" fill="#a65"/><rect x="20" y="35" width="80" height="14" fill="#a65"/>',
  seat: '<rect x="25" y="55" width="70" height="12" fill="#6b4a2a"/><rect x="30" y="67" width="8" height="30" fill="#6b4a2a"/><rect x="82" y="67" width="8" height="30" fill="#6b4a2a"/>',
  light: '<circle cx="60" cy="50" r="22" fill="#f2b84b"/><rect x="54" y="72" width="12" height="25" fill="#6b4a2a"/>',
  sign: '<rect x="25" y="30" width="70" height="40" fill="#c9a46a"/><rect x="56" y="70" width="8" height="30" fill="#6b4a2a"/>',
};
function nounIcon(t) {
  const noun = NOUN_ICONS[t.is] ? t.is : NOUN_ICONS[t.like] ? t.like : null;
  const art = noun ? NOUN_ICONS[noun] : '<circle cx="60" cy="60" r="30" fill="none" stroke="#e33" stroke-width="6"/>';
  return `<figure class="noun"><svg viewBox="0 0 120 120" width="120" height="120" role="img" aria-label="${esc(noun ?? 'marker')}">${art}</svg><figcaption>No picture yet: each game draws ${esc(t.name ?? 'it', 60)} its own way.</figcaption></figure>`;
}

function picture(rec) {
  try {
    if (rec.kind === 'world') return layoutSvg(layoutWorld(rec), String(rec.name ?? ''), rec);
    if (rec.kind === 'thing') {
      const t = rec.body?.thing ?? {}, c = t.components ?? {};
      const glb = c.model?.glb && assetUrl(rec, c.model.glb);
      if (glb) return `<model-viewer src="${esc(glb, 300)}" alt="${esc(t.name ?? rec.name)}" camera-controls auto-rotate shadow-intensity="0.6" style="width:100%;height:360px;background:#D3E6BD"></model-viewer>`;
      const img = c.picture?.image && assetUrl(rec, c.picture.image);
      if (img) return `<img alt="${esc(c.picture.alt ?? '')}" src="${esc(img, 300)}">`;
      return nounIcon(t);
    }
    if (rec.kind === 'pack') {
      const cs = (rec.body?.characters ?? rec.body?.file?.characters ?? []).slice(0, 12);
      if (cs.length) return `<div class="crew">${cs.map((c) => { const u = assetUrl(rec, c.art); return `<figure>${u ? `<img alt="" src="${esc(u, 300)}" loading="lazy">` : '<span></span>'}<figcaption>${esc(c.name, 40)}</figcaption></figure>`; }).join('')}</div>`;
    }
    const waves = rec.kind === 'encounter' ? rec.body?.waves : rec.body?.file?.waves;
    if (Array.isArray(waves)) {
      const names = creatureNames(rec);
      return `<table class="waves">${waves.slice(0, 64).map((w, i) => `<tr><td>${i + 1}</td><td>${esc(w.name, 80)}</td><td>${(w.creatures ?? w.foes ?? []).slice(0, 32).map((c) => `${Number(c.count) || 1}× ${esc(creatureLabel(c, names), 40)}${c.boss ? ' (boss)' : ''}`).join(', ')}</td></tr>`).join('')}</table>`;
    }
  } catch { /* fall through */ }
  return `<p class="none">No drawing for a ${esc(rec.kind)} record yet.</p>`;
}

// A wave's creatures by their names, never the game's internal ids (those stay in the raw record under "For developers").
// The names come from the record itself: the entry's own `name`, or the run file's foe table / boss (a game's own format).
function creatureNames(rec) {
  const m = new Map(), f = rec.body?.file ?? {};
  for (const x of [...(Array.isArray(f.foes) ? f.foes : []), ...(f.boss && typeof f.boss === 'object' ? [f.boss] : [])].slice(0, 200)) {
    if (x && typeof x.id === 'string' && typeof x.name === 'string' && x.name) m.set(x.id, x.name);
  }
  return m;
}
function creatureLabel(c, names) {
  if (typeof c?.name === 'string' && c.name) return c.name;
  const named = names.get(c?.foe) ?? names.get(c?.is);
  if (named) return named;
  const w = THING_WORDS[c?.like] ?? THING_WORDS[c?.is];
  return w ?? 'a creature';
}

async function parentChain(rec, depth = 6) {
  const out = [];
  let p = rec?.origin?.parent;
  while (p && out.length < depth) {
    if (!/^(walrus|sui):/.test(p)) { out.push({ ref: p }); break; }
    try { const got = await fetchRef(p); const r = JSON.parse(got.text); out.push({ ref: p, rec: r }); p = r?.origin?.parent; }
    catch { out.push({ ref: p, gone: true }); break; }
  }
  return out;
}

function snippet(rec, ref) {
  const r = ref && /^(walrus|sui):/.test(ref) ? ref : 'walrus:<blobId>';
  const blob = r.startsWith('walrus:') ? r.slice(7) : '<blobId>';
  return [
    `// JavaScript / TypeScript (reference: packages/world)`,
    `const text = await (await fetch('${AGG}${blob}')).text();`,
    `const rec = JSON.parse(text);`,
    `const check = checkAnyRecord(rec); // ok, errors, warnings`,
    ``,
    `# Godot (addons/continuum)`,
    `var got = await Continuum.load_ref("${r}")`,
    ``,
    `// C++ (ports/cpp/include/continuum.hpp): fetch the bytes your way, then`,
    `auto rec = continuum::json::parse(text);`,
    `auto ok  = continuum::validate_${rec.kind === 'thing' ? 'thing_record' : rec.kind === 'world' ? 'world' : 'envelope'}(rec);`,
  ].join('\n');
}

// A game's slug as words ("every-one-counts" → "Every One Counts"): its listed name when the maker knows it.
const gameTitle = (slug) => (Array.isArray(TEMPLATES?.templates) ? TEMPLATES.templates : []).find((t) => t.id === slug)?.name ?? String(slug).split(/[-_]/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

// Draft 0011: origin.credit, extra people and sources to credit. Shown as given; a label, never proof.
function creditList(rec, { skipParent = false } = {}) {
  const list = Array.isArray(rec.origin?.credit) ? rec.origin.credit : [];
  return list.slice(0, 16).filter((e) => e && typeof e.name === 'string' && e.name && !(skipParent && rec.origin?.parent && e.link === rec.origin.parent)).map((e) => {
    const link = typeof e.link === 'string' ? e.link : '';
    const name = /^https:\/\/\S+$/.test(link) ? `<a href="${esc(link, 256)}" rel="noopener nofollow">${esc(e.name, 120)}</a>`
      : /^(walrus:[A-Za-z0-9_-]{43}|sui:0x[0-9a-fA-F]{1,64})$/.test(link) ? `<a href="?ref=${esc(link, 120)}">${esc(e.name, 120)}</a>`
      : esc(e.name, 120);
    const bits = [typeof e.role === 'string' && e.role ? esc(e.role, 40) : '', typeof e.game === 'string' && e.game ? `in ${esc(gameTitle(e.game), 64)}` : ''].filter(Boolean);
    return name + (bits.length ? ` (${bits.join(', ')})` : '');
  });
}

const creditNames = (rec) => { const n = (Array.isArray(rec.origin?.credit) ? rec.origin.credit : []).slice(0, 16).filter((e) => e && typeof e.name === 'string' && e.name).map((e) => e.name.slice(0, 60)); return n.length ? `, and ${n.join(', ')}` : ''; };
const prompt = (rec, ref) => `Add Continuum to this game: github.com/codecustard/continuum. My goal: ${useLine(rec, ref)} Credit "${String(rec.name ?? '').slice(0, 80)}" by ${String(rec.origin?.author ?? 'its author').slice(0, 40)}${creditNames(rec)}${rec.license ? ` (${rec.license})` : ''}.`;

// Plain words for the person who made it and the people they share it with. The developer details live below, folded.
const THING_WORDS = { creature: 'a creature', npc: 'a character', plant: 'a plant', item: 'a thing you can carry', container: 'something that holds things', seat: 'somewhere to sit', light: 'a light', sign: 'a sign', structure: 'a building', rock: 'a rock', water: 'some water', ground: 'some ground', path: 'a path' };
function whatItIs(rec) {
  const b = rec.body ?? {};
  if (rec.kind === 'world') { const n = Array.isArray(b.places) ? b.places.length : 0; return n > 1 ? `A small world with ${n} places you can walk around` : 'A small place you can walk around'; }
  if (rec.kind === 'thing') { const t = b.thing ?? {}; const w = THING_WORDS[t.is] ?? THING_WORDS[t.like]; return w ? w[0].toUpperCase() + w.slice(1) : 'A thing games can show'; }
  if (rec.kind === 'pack') return 'A set of characters for a game';
  if (rec.kind === 'encounter' || rec.kind === 'run') return 'A level for a game';
  if (rec.kind === 'takeout') return 'Something someone found and kept';
  return 'Something made for games';
}
const REUSE_PLAIN = { free: () => 'Free to reuse.', credit: (a) => `Free to reuse, with credit to ${a}.`, 'share-alike': (a) => `Free to reuse, with credit to ${a}; changed copies keep the same terms.`, ask: () => 'Check with the maker before reusing it.' };
// Each place of a world and what's there, in words: readable on a phone even when the map is small.
function placeList(rec) {
  const places = Array.isArray(rec.body?.places) ? rec.body.places.slice(0, 24) : [];
  if (!places.length) return '';
  return `<ul class="places">${places.map((p) => { const ts = (Array.isArray(p.things) ? p.things : []).slice(0, 24).map((t) => `${esc(t?.name ?? t?.id, 40)}${t?.count > 1 ? ` ×${Number(t.count) | 0}` : ''}`); return `<li><b>${esc(p.name ?? p.id, 60)}</b>${ts.length ? `: ${ts.join(', ')}` : ''}</li>`; }).join('')}</ul>`;
}
const walkUrl = (rec, ref) => (rec.kind === 'world' && ref && /^(walrus|sui):/.test(ref) ? `../portals/3d.html?world=${encodeURIComponent(ref)}` : null);

async function show(text, ref, extra = {}) {
  const out = $('#out');
  if (text.length > MAX) { out.innerHTML = `<p class="err">Over 512 KB: not a record any game will load.</p>`; return; }
  let rec;
  try { rec = JSON.parse(text); } catch { out.innerHTML = '<p class="err">That isn\'t JSON.</p>'; return; }
  if (rec?.schema !== 'continuum.content/0') { out.innerHTML = '<p class="err">Not a Continuum record (its schema isn\'t continuum.content/0).</p>'; return; }
  document.body.classList.add('showing');
  const c = checkRecordText(text); // exactly what `npx … validate` checks
  const check = { ok: c.ok, errors: c.errors.map((e) => `${e.path}: ${e.message}`), warnings: c.warnings.map((e) => `${e.path}: ${e.message}`) };
  await catalogP;
  const cat = ref ? listed(extra.walrus ?? ref) ?? listed(ref) : null;
  const reuse = reuseOf(rec.license);
  const author = String(rec.origin?.author ?? 'its maker').slice(0, 64);
  const desc = rec.body?.description ?? rec.body?.thing?.description ?? rec.body?.blurb ?? '';
  const end = cat?.stored_until_epoch;
  const stored = !ref ? 'Not published: only in the file you opened.'
    : ref.startsWith('https://') ? `At ${esc(ref, 200)}.`
    : `Walrus testnet, <code>${esc(extra.walrus ?? ref, 60)}</code>${end ? `, until about ${epochDate(end)} (epoch ${end})` : ` (end date not recorded here${cat ? '' : ': not in the catalog'})`}.`;
  const plays = check.ok ? playLinks(TEMPLATES, rec, { ref, walrus: extra.walrus ?? cat?.walrus }) : [];
  const walk = check.ok ? walkUrl(rec, extra.walrus ?? ref) : null;
  if (ref) document.title = `${String(rec.name ?? 'Record').slice(0, 60)} by ${author}`;
  out.innerHTML = `
    <article class="box rec">
      <div class="pic">${picture(rec)}</div>
      <div class="in">
        <p class="what">${esc(whatItIs(rec), 80)}</p>
        <h1>${esc(rec.name, 80)}</h1>
        <p class="by">Made by <b>${esc(author, 64)}</b>${rec.origin?.game && rec.origin.game !== rec.game ? ` in ${esc(gameTitle(rec.origin.game), 64)}` : ''}<span id="remix"></span></p>
        ${creditList(rec, { skipParent: true }).length ? `<p class="small">Also credited: ${creditList(rec, { skipParent: true }).join(', ')}</p>` : ''}
        ${desc ? `<p>${esc(desc, 600)}</p>` : ''}
        ${placeList(rec)}
        <p class="reuse">${esc(REUSE_PLAIN[reuse](author), 160)}</p>
        ${check.ok ? '' : `<p class="err">This one has problems, so games may not load it. Details are under “For developers”.</p>`}
        <div class="row">${walk ? `<a class="btn koi" href="${esc(walk, 300)}" target="_blank" rel="noopener">Walk it in 3D</a>` : ''}${plays.map((l) => `<a class="btn ${walk ? 'line' : 'koi'}" href="${esc(l.url, 300)}" target="_blank" rel="noopener">Play this in ${esc(l.name, 40)}</a>`).join('')}${ref ? '<button class="btn line" id="cpL">Copy link to share</button>' : ''}</div>
      </div>
    </article>
    <details class="box dev">
      <summary>For developers</summary>
      <div class="use">
        <p class="${check.ok ? 'ok' : 'err'}">${check.ok ? `Valid${check.warnings.length ? `, ${check.warnings.length} warning${check.warnings.length > 1 ? 's' : ''}` : ''}: any game can load it.` : `Not valid: ${check.errors.length} problem${check.errors.length > 1 ? 's' : ''}. Games will refuse it.`}</p>
        ${[...check.errors, ...check.warnings].length ? `<ul class="probs">${[...check.errors, ...check.warnings].slice(0, 8).map((e) => `<li>${esc(e, 200)}</li>`).join('')}</ul>` : ''}
        <dl>
          <dt>Kind</dt><dd>${esc(rec.kind, 32)} from ${esc(rec.game, 64)}${cat ? ' (in the catalog)' : ''}</dd>
          <dt>License</dt><dd>${esc(rec.license ?? 'none', 64)}. ${REUSE[reuse]}</dd>
          <dt>Credit</dt><dd>${esc(rec.origin?.author, 64)}${rec.origin?.game && rec.origin.game !== rec.game ? ` in ${esc(rec.origin.game, 64)}` : ''}</dd>
          ${creditList(rec).length ? `<dt>Also credit</dt><dd>${creditList(rec).join('<br>')}</dd>` : ''}
          <dt>Made from</dt><dd id="chain">${rec.origin?.parent ? 'Loading…' : 'Nothing: an original.'}</dd>
          <dt>Stored</dt><dd>${stored}</dd>
          <dt>Reference</dt><dd>${ref ? `<code>${esc(ref, 80)}</code>` : '(none yet)'}${extra.walrus && extra.walrus !== ref ? `<br><code>${esc(extra.walrus, 60)}</code>` : ''}</dd>
        </dl>
        <h2>Use this in your game</h2>
        <p>${esc(useLine(rec, ref ?? 'the file'), 400)}</p>
        <label for="pr">Prompt for your coding agent</label>
        <textarea id="pr" readonly>${esc(prompt(rec, ref ?? 'the file'), 800)}</textarea>
        <label for="sn">Code</label>
        <pre id="sn">${esc(snippet(rec, ref), 2000)}</pre>
        <div class="row"><button class="btn koi" id="cpP">Copy prompt</button>${ref ? '<button class="btn line" id="cpR">Copy reference</button>' : ''}${ref && /^(walrus|sui):/.test(ref) ? `<a class="btn line" href="${esc(AGG + (extra.walrus ?? ref).replace('walrus:', ''), 200)}">Raw record</a>` : ''}</div>
      </div>
    </details>`;
  $('#cpP').onclick = () => navigator.clipboard.writeText($('#pr').value);
  if ($('#cpR')) $('#cpR').onclick = () => navigator.clipboard.writeText(ref);
  if ($('#cpL')) $('#cpL').onclick = () => { navigator.clipboard.writeText(recordPageUrl(ref)); $('#cpL').textContent = 'Link copied'; };
  if (rec.origin?.parent) {
    const chain = await parentChain(rec);
    $('#chain').innerHTML = chain.map((c) => c.rec
      ? `<a href="?ref=${esc(c.ref, 120)}">${esc(c.rec.name, 80)}</a> (${esc(c.rec.kind, 32)} from ${esc(c.rec.game, 64)}, by ${esc(c.rec.origin?.author, 64)})`
      : `<code>${esc(c.ref, 80)}</code>${c.gone ? ' (no longer stored)' : ''}`).join(' ← ');
    const first = chain[0];
    $('#remix').innerHTML = first?.rec ? `, from <a href="?ref=${esc(first.ref, 120)}">${esc(first.rec.name, 80)}</a> by ${esc(creditedName(rec, first.ref) ?? first.rec.origin?.author, 64)} <span class="small">(${esc(reuseWords(first.rec.license), 80)})</span>` : ', from an earlier version';
  }
}

async function go(ref) {
  $('#out').innerHTML = '<p class="small">Loading…</p>';
  try { const got = await fetchRef(ref); await show(got.text, got.ref, got); }
  catch (e) { $('#out').innerHTML = `<p class="err">${esc(e.message, 300)}</p>`; }
}

// Many files or a folder (a game's whole output): each record, feed and game manifest checked as `npx … validate` does,
// feeds with their hashes against the files dropped with them. Nothing leaves the browser.
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function checkMany(files) {
  const out = $('#out');
  out.innerHTML = '<p class="small">Checking…</p>';
  const byPath = new Map(files.map((f) => [f.path, f]));
  const rows = []; let other = 0;
  for (const f of files.filter((x) => x.path.endsWith('.json')).sort((a, b) => a.path.localeCompare(b.path))) {
    let rec; try { rec = JSON.parse(f.text); } catch { other++; continue; }
    if (rec?.feed === FEED_SCHEMA) {
      const dir = f.path.includes('/') ? f.path.slice(0, f.path.lastIndexOf('/') + 1) : '';
      const r = checkFeed(rec, 'https://feed.invalid/' + f.path);
      const errs = [...r.errors], warns = r.skipped.map((k) => `records[${k.entry}]: ${k.why}`);
      for (const e of Array.isArray(rec.records) ? rec.records : []) {
        if (typeof e?.url !== 'string' || /^[a-z]+:/.test(e.url)) continue;
        const target = new URL(e.url, 'https://feed.invalid/' + dir).pathname.slice(1);
        const g = byPath.get(target);
        if (!g) { errs.push(`${e.url}: not among the files you gave`); continue; }
        const h = 'sha256-' + b64url(await crypto.subtle.digest('SHA-256', g.bytes));
        if (e.hash && h !== e.hash) errs.push(`${e.url}: hash differs (the file changed after the feed was written: write the feed again)`);
      }
      rows.push({ path: f.path, ok: !errs.length, note: `feed, ${(rec.records ?? []).length} records`, probs: [...errs, ...warns] });
    } else if (rec?.manifest === 'continuum.game/0') {
      const m = validateGameManifest(rec);
      rows.push({ path: f.path, ok: m.ok, note: 'game manifest', probs: [...m.errors, ...m.warnings].map((e) => `${e.path}: ${e.message}`) });
    } else if (rec?.schema === 'continuum.content/0') {
      const c = checkRecordText(f.text);
      rows.push({ path: f.path, ok: c.ok, note: `${rec.kind}${c.note.includes('envelope') ? ', envelope only' : ''}`, probs: [...c.errors, ...c.warnings].map((e) => `${e.path}: ${e.message}`) });
    } else other++;
  }
  const bad = rows.filter((r) => !r.ok).length;
  out.innerHTML = `<section class="box use">
    <h2>${rows.length ? (bad ? `${bad} of ${rows.length} failed` : `All ${rows.length} ok`) : 'Nothing to check'}</h2>
    <p class="small">The same check as <code>npx -y github:codecustard/continuum validate</code>, run here in your browser. ${other ? `${other} other file${other === 1 ? '' : 's'} skipped (not a record, feed or game manifest).` : ''}</p>
    <ul class="probs">${rows.sort((a, b) => a.ok - b.ok).slice(0, 300).map((r) => `<li><span class="${r.ok ? 'ok' : 'err'}">${r.ok ? 'ok' : 'FAIL'}</span> ${esc(r.path, 200)} <span class="small">(${esc(r.note, 80)})</span>${r.probs.length ? `<ul>${r.probs.slice(0, 6).map((x) => `<li>${esc(x, 200)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ul>
  </section>`;
}
const readFiles = async (list) => Promise.all([...list].map(async (f) => { const bytes = await f.arrayBuffer(); return { path: (f.webkitRelativePath || f.name), bytes, text: new TextDecoder().decode(bytes) }; }));
// A dropped folder: walk it (one level of browser API per folder).
async function walkEntry(entry, prefix, acc) {
  if (entry.isFile) { const f = await new Promise((res, rej) => entry.file(res, rej)); const bytes = await f.arrayBuffer(); acc.push({ path: prefix + entry.name, bytes, text: new TextDecoder().decode(bytes) }); return; }
  const reader = entry.createReader();
  for (;;) { const batch = await new Promise((res, rej) => reader.readEntries(res, rej)); if (!batch.length) break; for (const e of batch) await walkEntry(e, prefix + entry.name + '/', acc); }
}
const showFiles = async (files) => (files.length === 1 ? show(files[0].text, null) : checkMany(files));

$('#f').addEventListener('submit', (e) => {
  e.preventDefault(); const v = $('#q').value.trim(); if (!v) return;
  if (v.startsWith('{')) { history.replaceState(null, '', location.pathname); show(v, null); return; } // a pasted record
  history.replaceState(null, '', `?ref=${encodeURIComponent(v).replace(/%3A/gi, ':')}`); go(v);
});
for (const id of ['#file', '#dir']) $(id).addEventListener('change', async (e) => { if (e.target.files?.length) { history.replaceState(null, '', location.pathname); await showFiles(await readFiles(e.target.files)); } });
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', async (e) => {
  e.preventDefault();
  const entries = [...(e.dataTransfer?.items ?? [])].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  if (entries.some((x) => x.isDirectory)) { const acc = []; for (const en of entries) await walkEntry(en, '', acc); return showFiles(acc); }
  if (e.dataTransfer?.files?.length) await showFiles(await readFiles(e.dataTransfer.files));
});
const start = new URLSearchParams(location.search).get('ref');
if (start) { $('#q').value = start; go(start); }
window.__recordPage = { recordPageUrl };
