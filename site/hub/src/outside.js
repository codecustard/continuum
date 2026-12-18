// "From other games": outside collections the hub indexes live, in the visitor's browser.
// Each source has an adapter with one job: list({ page, query }) → { items, total, live, more }.
// An item is { name, image, what, link, source, id }. Presentation only; not part of the spec.
// Pages draw from the source's saved list (rebuilt daily in CI); one check per visit adds anything newer.
// If the check fails, the list is shown with a "may be out of date" line.
// docs/outside.md
import { HttpAgent, Actor } from '@dfinity/agent';
import { cleanItem } from './outside-words.js';

const PAGE = 20;
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const host = (u) => { try { return new URL(u).host; } catch { return ''; } };
const withTimeout = (p, ms = 9000) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);

// ---- snapshot (fallback + name search) ----
const snapshots = {};
async function snapshot(src) {
  snapshots[src.id] ??= fetch(src.snapshot).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((s) => s && {
    ...s, list: s.items.map(([id, name, what, file]) => ({ id, name, what, image: /^https:/.test(file) ? file : s.image_base + file })),
  });
  return snapshots[src.id];
}

// ---- adapter: an ICRC-7 collection read with query calls only ----
const icrcIdl = ({ IDL }) => {
  const V = IDL.Rec();
  V.fill(IDL.Variant({ Array: IDL.Vec(V), Blob: IDL.Vec(IDL.Nat8), Int: IDL.Int, Map: IDL.Vec(IDL.Tuple(IDL.Text, V)), Nat: IDL.Nat, Text: IDL.Text }));
  return IDL.Service({
    icrc7_tokens: IDL.Func([IDL.Opt(IDL.Nat), IDL.Opt(IDL.Nat)], [IDL.Vec(IDL.Nat)], ['query']),
    icrc7_token_metadata: IDL.Func([IDL.Vec(IDL.Nat)], [IDL.Vec(IDL.Opt(IDL.Vec(IDL.Tuple(IDL.Text, V))))], ['query']),
  });
};
function icrc7(src) {
  // Cheap by design: pages draw from the saved list (rebuilt daily). One query per visit asks only
  // for item numbers after the newest one in that list; new items, if any, are read and added.
  // The result is kept for the visit (and for 10 minutes in this tab), so paging and search make no calls.
  // Edits to existing items show up with the next daily rebuild.
  const text = (m) => Object.fromEntries((m ?? []).map(([k, v]) => [k, typeof v?.Text === 'string' ? v.Text : null]));
  const exclude = new Set(src.exclude ?? []);
  // the hub lists item designs with a picture; characters, creatures and places stay off
  const keep = (kv) => !kv.kind && kv.image && !exclude.has(kv.id);
  const KEY = `outside:${src.id}`, TTL = 10 * 60 * 1000;
  let merged;
  const load = () => (merged ??= (async () => {
    const snap = await snapshot(src);
    const base = (snap?.list ?? []).filter((it) => !exclude.has(it.id));
    try { // same tab, recently checked: no call at all
      const c = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
      if (c && c.fetched === snap?.fetched && Date.now() - c.at < TTL) return { list: base.concat(c.added), live: true, added: c.added.length };
    } catch {}
    try {
      const a = Actor.createActor(icrcIdl, { agent: await HttpAgent.create({ host: src.live.host, retryTimes: 1 }), canisterId: src.live.collection });
      const added = []; let after = snap?.last_id ?? 0;
      for (let round = 0; round < 10; round++) { // the check: usually one call that returns nothing
        const ids = await withTimeout(a.icrc7_tokens([BigInt(after)], [100n]));
        if (!ids.length) break;
        const md = await withTimeout(a.icrc7_token_metadata(ids));
        md.forEach((m, i) => { const kv = { id: Number(ids[i]), ...text(m[0]) }; if (keep(kv)) added.push({ id: kv.id, name: kv.name, what: kv.description, image: kv.image }); });
        after = Number(ids[ids.length - 1]);
        if (ids.length < 100) break;
      }
      try { sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), fetched: snap?.fetched, added })); } catch {}
      return { list: base.concat(added), live: true, added: added.length };
    } catch { return { list: base, live: false, fetched: snap?.fetched }; }
  })());
  return {
    async list({ page = 0, query = '' }) {
      const m = await load();
      const q = query.trim().toLowerCase();
      const hits = q ? m.list.filter((it) => String(it.name).toLowerCase().includes(q)) : m.list;
      return { items: hits.slice(page * PAGE, page * PAGE + PAGE), total: hits.length, live: m.live, more: (page + 1) * PAGE < hits.length, fetched: m.fetched };
    },
  };
}
// ---- adapter: a list built daily in CI (for sources a browser can't read directly) ----
function list(src) {
  const exclude = new Set(src.exclude ?? []);
  let loaded;
  return {
    async list({ page = 0, query = '' }) {
      const snap = await (loaded ??= snapshot(src));
      if (!snap) throw new Error('no list');
      const all = snap.list.filter((it) => !exclude.has(it.id));
      const q = query.trim().toLowerCase();
      const hits = q ? all.filter((it) => String(it.name).toLowerCase().includes(q)) : all;
      return { items: hits.slice(page * PAGE, page * PAGE + PAGE), total: hits.length, live: true, more: (page + 1) * PAGE < hits.length };
    },
  };
}
const ADAPTERS = { icrc7, list };

// ---- page ----
fetch('outside.json').then((r) => r.json()).then((O) => {
  const sources = (O.sources ?? []).filter((s) => !s.hidden && ADAPTERS[s.adapter]);
  if (!sources.length) return;
  $('#oList').innerHTML = sources.map((s) => `<div class="ocol" data-src="${esc(s.id)}">
    <div class="oh"><h3>${esc(s.name)}</h3><a href="${esc(s.link)}" rel="noopener">${esc(host(s.link))}</a></div>
    <p class="small">${esc(s.credit)} ${esc(s.reuse)}</p>
    <p class="small" data-state role="status" aria-live="polite">Loading…</p>
    <div class="ogrid" data-grid></div>
    <div class="opager"><button class="btn line" data-prev>Previous</button><span class="small" data-pg></span><button class="btn line" data-next>Next</button></div></div>`).join('');
  $('#outside').hidden = false;
  const redraw = [];
  let t; $('#oq').oninput = (e) => { clearTimeout(t); t = setTimeout(() => redraw.forEach((f) => f(e.target.value.slice(0, 60))), 250); };
  for (const s of sources) {
    const box = document.querySelector(`.ocol[data-src="${CSS.escape(s.id)}"]`);
    const ad = ADAPTERS[s.adapter](s);
    let page = 0, query = '', seq = 0;
    const draw = async () => {
      const my = ++seq;
      box.querySelector('[data-state]').textContent = 'Loading…';
      const r = await ad.list({ page, query });
      if (my !== seq) return;
      const items = r.items.map((it) => cleanItem(it, s)).filter(Boolean);
      box.querySelector('[data-grid]').innerHTML = items.map((it) => `<div class="oi">${it.image ? `<img src="${esc(it.image)}" alt="${esc(it.name)}" width="64" height="64" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.visibility='hidden'">` : '<span class="ph" aria-hidden="true"></span>'}<b>${esc(it.name)}</b><span class="small">${esc(it.what)}</span><a href="${esc(it.link)}" rel="noopener">See it on ${esc(host(it.link))}</a></div>`).join('')
        || `<p class="small">${query ? `Nothing called “${esc(query)}” in ${esc(s.name)}.` : 'Nothing to show right now.'}</p>`;
      const n = r.total ? `${r.total.toLocaleString('en-US')} ${query ? 'found' : 'items'}` : '';
      box.querySelector('[data-state]').textContent = r.live ? n : `${n}${n ? ' · ' : ''}Couldn't reach ${s.name} just now, so this list may be out of date${r.fetched ? ` (saved ${String(r.fetched).slice(0, 10)})` : ''}.`;
      box.querySelector('[data-pg]').textContent = `Page ${page + 1}`;
      box.querySelector('[data-prev]').disabled = page === 0;
      box.querySelector('[data-next]').disabled = !r.more;
    };
    box.querySelector('[data-prev]').onclick = () => { if (page > 0) { page--; draw(); } };
    box.querySelector('[data-next]').onclick = () => { page++; draw(); };
    redraw.push((q) => { query = q; page = 0; draw().catch(() => {}); });
    draw().catch(() => { box.querySelector('[data-state]').textContent = `Couldn't load ${s.name} right now.`; box.querySelector('[data-grid]').innerHTML = ''; });
  }
}).catch(() => {});
