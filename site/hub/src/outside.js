// "From other games": outside collections the hub indexes, side by side, with cross-links between them.
// With the index service up (outside.json index_url), everything comes from it, including collections
// added because someone searched their address; else the lists built into the site are used.
// Each source has an adapter with one job: list({ page, query }) → { items, total, live, more }.
// An item is { name, image, what, link, source, id }. Presentation only; not part of the spec.
// Pages draw from the source's saved list (rebuilt daily in CI); one check per visit adds anything newer.
// If the check fails, the list is shown with a "may be out of date" line.
// docs/outside.md
import { HttpAgent, Actor } from '@dfinity/agent';
import { cleanItem, kindOf } from './outside-item.js';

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

// ---- adapter: the hub index service (served from our box), when it's up ----
// It holds every source, including collections added because someone searched their address.
function box(src, base, cache) {
  return {
    async list({ page = 0, query = '' }) {
      if (query) {
        const r = await cache(query);
        const hits = (r.results ?? []).filter((x) => x.source === src.id);
        return { items: hits.slice(page * PAGE, page * PAGE + PAGE), total: hits.length, live: true, more: (page + 1) * PAGE < hits.length };
      }
      const r = await withTimeout(fetch(`${base}/source/${encodeURIComponent(src.id)}?page=${page}`).then((x) => { if (!x.ok) throw new Error(x.status); return x.json(); }), 8000);
      return { items: r.items, total: r.source.count, live: true, more: r.more };
    },
  };
}
const looksLikeId = (q) => /^(0x[0-9a-fA-F]{40}|ronin:[0-9a-fA-F]{40}|0x[0-9a-fA-F]{64}|[a-z0-9]{5}(-[a-z0-9]{5}){3}-cai)$/.test(q.trim());

// ---- page ----
const pic = (it, size = 64) => it.image ? `<img src="${esc(it.image)}" alt="" width="${size}" height="${size}" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.visibility='hidden'">` : '<span class="ph" aria-hidden="true"></span>';
async function boxUp(url) {
  if (!url) return null;
  try { const r = await withTimeout(fetch(`${url}/index.json`), 4000); return r.ok ? await r.json() : null; } catch { return null; }
}
Promise.all([fetch('outside.json').then((r) => r.json()), fetch('outside/links.json').then((r) => (r.ok ? r.json() : null)).catch(() => null)]).then(async ([O, L]) => {
  const base = String(O.index_url ?? '').replace(/\/$/, '');
  const B = await boxUp(base); // null: the box is down or not set up, so use the lists built into the site
  const CONF = Object.fromEntries((O.sources ?? []).map((s) => [s.id, s]));
  const fromBox = (b) => ({ ...(CONF[b.id] ?? {}), id: b.id, name: b.name, link: b.link, item_link: CONF[b.id]?.item_link ?? b.link, kind: b.kind ?? CONF[b.id]?.kind, any_image: true, adapter: 'box', fresh: b.fresh });
  let sources = B ? (B.sources ?? []).filter((b) => !CONF[b.id]?.hidden).map(fromBox) : (O.sources ?? []).filter((s) => !s.hidden && ADAPTERS[s.adapter]);
  if (!sources.length) return;
  const SRC = Object.fromEntries(sources.map((s) => [s.id, s]));
  const searches = new Map();
  const cache = (q) => { if (!searches.has(q)) searches.set(q, withTimeout(fetch(`${base}/search?q=${encodeURIComponent(q)}`).then((r) => r.json()), 30000)); return searches.get(q); };
  const adapterFor = (s) => (B ? box(s, base, cache) : ADAPTERS[s.adapter](s));
  const related = L?.related ?? {}, takes = L?.takes ?? {}, kinds = L?.kinds ?? {};
  const shown = new Map(); // "src:id" -> item, for the detail view
  const find = async (sid, id) => shown.get(`${sid}:${id}`) ?? (CONF[sid]?.snapshot ? (await snapshot(CONF[sid]))?.list.find((x) => String(x.id) === String(id)) : null);

  // detail: picture, what it is, the game it's from, related things in other games, our games that take it
  async function open(sid, id) {
    const s = SRC[sid]; const raw = await find(sid, id); if (!s || !raw) return;
    const it = cleanItem(raw, s); if (!it) return;
    const rel = (await Promise.all((related[`${sid}:${id}`] ?? []).map(async ([os, oid]) => {
      const o = SRC[os] && await find(os, oid); const c = o && cleanItem(o, SRC[os]); return c && { ...c, source: os };
    }))).filter(Boolean);
    const noun = kinds[kindOf(it, s)] ?? 'item';
    const games = takes[noun] ?? [];
    $('#dPic').innerHTML = it.image ? `<img class="opix" src="${esc(it.image)}" alt="${esc(it.name)}" referrerpolicy="no-referrer">` : '';
    $('#dInfo').innerHTML = `<div class="use"><h2 id="dName">${esc(it.name)}</h2>${it.what ? `<p>${esc(it.what)}</p>` : ''}
      <p class="small">From <a href="${esc(it.link)}" rel="noopener">${esc(s.name)}</a></p>
      ${rel.length ? `<h3 class="oh3">Similar in other games</h3><div class="orel">${rel.map((r) => `<button class="oi orow" data-oitem="${esc(r.source)}:${esc(r.id)}">${pic(r, 40)}<span><b>${esc(r.name)}</b><span class="small">${esc(SRC[r.source].name)}${r.what ? ' · ' + esc(r.what) : ''}</span></span></button>`).join('')}</div>` : ''}
      ${games.length ? `<h3 class="oh3">Could show up in</h3><p>${games.map((g) => `<a href="#game-${esc(g.game)}" data-close>${esc(g.name)}</a> <span class="small">${esc(g.as)}</span>`).join('<br>')}</p>` : ''}</div>`;
    if (!$('#dlg').open) $('#dlg').showModal();
  }
  const pick = (e) => { const b = e.target.closest('[data-oitem]'); if (!b) return false; const k = b.dataset.oitem; const i = k.indexOf(':'); open(k.slice(0, i), k.slice(i + 1)); return true; };
  $('#dInfo').addEventListener('click', (e) => { if (!pick(e) && e.target.closest('[data-close]')) $('#dlg').close(); });
  $('#oList').addEventListener('click', pick);
  $('#outside').hidden = false;

  const redraw = [];
  function column(s, { first = false } = {}) {
    const box = document.createElement('div');
    box.className = 'ocol'; box.dataset.src = s.id;
    box.innerHTML = `<div class="oh"><h3><a href="${esc(s.link)}" rel="noopener">${esc(s.name)}</a>${s.fresh ? ' <span class="onew">New to the Hub</span>' : ''}</h3><span class="small" data-state role="status" aria-live="polite">Loading…</span></div>
      <div class="ogrid" data-grid></div>
      <div class="opager"><button class="btn line" data-prev>Previous</button><span class="small" data-pg></span><button class="btn line" data-next>Next</button></div>`;
    $('#oList')[first ? 'prepend' : 'append'](box);
    const ad = adapterFor(s);
    let page = 0, query = '', seq = 0;
    const draw = async () => {
      const my = ++seq;
      box.querySelector('[data-state]').textContent = 'Loading…';
      const r = await ad.list({ page, query });
      if (my !== seq) return;
      const items = r.items.map((it) => cleanItem(it, s)).filter(Boolean);
      for (const it of items) shown.set(`${s.id}:${it.id}`, it);
      box.querySelector('[data-grid]').innerHTML = items.map((it) => {
        const also = [...new Set((related[`${s.id}:${it.id}`] ?? []).map(([os]) => SRC[os]?.name).filter(Boolean))];
        return `<div class="oi"><button class="oopen" data-oitem="${esc(s.id)}:${esc(it.id)}" aria-label="${esc(it.name)}: details">${pic(it)}<b>${esc(it.name)}</b><span class="small">${esc(it.what)}</span>${also.length ? `<span class="oalso">Also in ${esc(also.join(', '))}</span>` : ''}</button><a href="${esc(it.link)}" rel="noopener">${esc(s.name)}</a></div>`;
      }).join('') || `<p class="small">${query ? `Nothing called “${esc(query)}” in ${esc(s.name)}.` : 'Nothing to show right now.'}</p>`;
      const n = r.total ? `${r.total.toLocaleString('en-US')} ${query ? 'found' : ''}`.trim() : '';
      box.querySelector('[data-state]').textContent = r.live ? n : `${n}${n ? ' · ' : ''}may be out of date${r.fetched ? ` (saved ${String(r.fetched).slice(0, 10)})` : ''}`;
      box.querySelector('[data-pg]').textContent = `Page ${page + 1}`;
      box.querySelector('[data-prev]').disabled = page === 0;
      box.querySelector('[data-next]').disabled = !r.more;
    };
    box.querySelector('[data-prev]').onclick = () => { if (page > 0) { page--; draw(); } };
    box.querySelector('[data-next]').onclick = () => { page++; draw(); };
    redraw.push((q) => { query = q; page = 0; draw().catch(() => {}); });
    draw().catch(() => { box.querySelector('[data-state]').textContent = `couldn't load right now`; box.querySelector('[data-grid]').innerHTML = ''; });
    return box;
  }
  for (const s of sources) column(s);

  // search: names across every source; with the index service up, an address or id we don't have
  // yet is read right then and shows up as a new collection
  let t;
  $('#oq').oninput = (e) => {
    clearTimeout(t);
    t = setTimeout(async () => {
      const q = e.target.value.slice(0, 120).trim();
      $('#oNote').textContent = '';
      if (B && looksLikeId(q)) {
        $('#oNote').textContent = 'Looking that up…';
        redraw.forEach((f) => f(''));
        try {
          const r = await cache(q);
          if (r.error) { $('#oNote').textContent = /lookups|slow down/.test(r.error) ? 'Too many lookups right now. Try again in a bit.' : "Couldn't look that up right now."; return; }
          if (!r.lookup?.ok) { $('#oNote').textContent = r.lookup?.reason ? `Couldn't add that one: ${r.lookup.reason}.` : 'Nothing found for that.'; return; }
          $('#oNote').textContent = r.lookup.new ? `Added ${r.source.name} to the Hub. The rest of it fills in over the next day.` : `${r.source.name} is already here.`;
          if (!SRC[r.source.id]) { const s = fromBox({ ...r.source, fresh: r.lookup.new }); SRC[s.id] = s; sources.push(s); column(s, { first: true }).scrollIntoView({ block: 'nearest' }); }
          else document.querySelector(`.ocol[data-src="${CSS.escape(r.source.id)}"]`)?.scrollIntoView({ block: 'nearest' });
        } catch { $('#oNote').textContent = "Couldn't look that up right now."; }
        return;
      }
      if (!B && looksLikeId(q)) { $('#oNote').textContent = "Adding a new collection by its address isn't available right now."; redraw.forEach((f) => f('')); return; }
      redraw.forEach((f) => f(q.slice(0, 60)));
    }, looksLikeId(e.target.value) ? 0 : 250);
  };
}).catch(() => {});
