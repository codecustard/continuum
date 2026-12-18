// "From other games": outside collections the hub indexes live, in the visitor's browser.
// Each source has an adapter with one job: list({ page, query }) → { items, total, live, more }.
// An item is { name, image, what, link, source, id }. Presentation only; not part of the spec.
// If the live read fails, the adapter falls back to the source's snapshot (rebuilt daily in CI).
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
  let actor;
  const get = async () => (actor ??= Actor.createActor(icrcIdl, { agent: await HttpAgent.create({ host: src.live.host }), canisterId: src.live.collection }));
  const text = (m) => Object.fromEntries((m ?? []).map(([k, v]) => [k, typeof v?.Text === 'string' ? v.Text : null]));
  const exclude = new Set(src.exclude ?? []);
  // the hub lists item designs with a picture; characters, creatures and places stay off
  const keep = (kv) => !kv.kind && kv.image && !exclude.has(kv.id);
  const metaFor = async (ids) => {
    const a = await get();
    const md = await withTimeout(a.icrc7_token_metadata(ids.map(BigInt)));
    return md.map((m, i) => ({ id: Number(ids[i]), ...text(m[0]) }));
  };
  const cursors = [null]; // id to start after, per page
  return {
    async list({ page = 0, query = '' }) {
      const snap = await snapshot(src);
      const q = query.trim().toLowerCase();
      if (q) { // search by name over the snapshot's names, then read those items live
        const hits = (snap?.list ?? []).filter((it) => it.name.toLowerCase().includes(q) && !exclude.has(it.id));
        const slice = hits.slice(page * PAGE, page * PAGE + PAGE);
        try {
          const live = slice.length ? (await metaFor(slice.map((h) => h.id))).filter(keep).map((kv) => ({ ...kv, what: kv.description })) : [];
          return { items: live, total: hits.length, live: true, more: (page + 1) * PAGE < hits.length };
        } catch { return { items: slice, total: hits.length, live: false, more: (page + 1) * PAGE < hits.length, fetched: snap?.fetched }; }
      }
      try { // browse: page through the collection live
        const a = await get();
        const out = []; let after = cursors[page] ?? null; let done = false;
        while (out.length < PAGE && !done) {
          const ids = await withTimeout(a.icrc7_tokens(after == null ? [] : [BigInt(after)], [100n]));
          if (!ids.length) { done = true; break; }
          for (const kv of await metaFor(ids.map(Number))) { if (out.length < PAGE && keep(kv)) out.push({ ...kv, what: kv.description }); after = kv.id; if (out.length === PAGE) break; }
          if (ids.length < 100 && out.length < PAGE) done = true;
        }
        cursors[page + 1] = after;
        return { items: out, total: snap?.list.length, live: true, more: !done };
      } catch {
        const list = (snap?.list ?? []).filter((it) => !exclude.has(it.id));
        return { items: list.slice(page * PAGE, page * PAGE + PAGE), total: list.length, live: false, more: (page + 1) * PAGE < list.length, fetched: snap?.fetched };
      }
    },
  };
}
const ADAPTERS = { icrc7 };

// ---- page ----
fetch('outside.json').then((r) => r.json()).then((O) => {
  const sources = (O.sources ?? []).filter((s) => !s.hidden && ADAPTERS[s.adapter]);
  if (!sources.length) return;
  $('#oList').innerHTML = sources.map((s) => `<div class="ocol" data-src="${esc(s.id)}">
    <div class="oh"><h3>${esc(s.name)}</h3><a href="${esc(s.link)}" rel="noopener">${esc(host(s.link))}</a></div>
    <p class="small">${esc(s.credit)} ${esc(s.reuse)}</p>
    <label class="search osearch"><span class="vh">Search ${esc(s.name)} by name</span><input type="search" placeholder="Search ${esc(s.name)} by name" data-q></label>
    <p class="small" data-state role="status" aria-live="polite">Loading…</p>
    <div class="ogrid" data-grid></div>
    <div class="opager"><button class="btn line" data-prev>Previous</button><span class="small" data-pg></span><button class="btn line" data-next>Next</button></div></div>`).join('');
  $('#outside').hidden = false;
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
        || `<p class="small">${query ? `Nothing called “${esc(query)}”.` : 'Nothing to show right now.'}</p>`;
      const n = r.total ? `${r.total.toLocaleString('en-US')} ${query ? 'found' : 'items'}` : '';
      box.querySelector('[data-state]').textContent = r.live ? n : `${n}${n ? ' · ' : ''}Couldn't reach ${s.name} just now, so this list may be out of date${r.fetched ? ` (saved ${String(r.fetched).slice(0, 10)})` : ''}.`;
      box.querySelector('[data-pg]').textContent = `Page ${page + 1}`;
      box.querySelector('[data-prev]').disabled = page === 0;
      box.querySelector('[data-next]').disabled = !r.more;
    };
    box.querySelector('[data-prev]').onclick = () => { if (page > 0) { page--; draw(); } };
    box.querySelector('[data-next]').onclick = () => { page++; draw(); };
    let t; box.querySelector('[data-q]').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { query = e.target.value.slice(0, 60); page = 0; draw(); }, 250); };
    draw().catch(() => { box.querySelector('[data-state]').textContent = `Couldn't load ${s.name} right now.`; });
  }
}).catch(() => {});
