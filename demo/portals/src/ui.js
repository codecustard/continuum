// Shared side panel and boot for both views. Rendering of the world itself is per view.

import { gameName } from './catch-card.js';
import { parseWorld } from '@continuum/world';
import { PortalSession, browserStorage, makeHandle, describeOutcome } from './session.js';
import { localRelaySupported, makeLocalSocket } from './local-socket.js';

/** ?pitch: the guided public view (game only, no logs). ?dev: developer knobs (seeds, relay, chunks, wallet). */
export const MODE = (() => { const q = new URLSearchParams(location.search); return { pitch: q.has('pitch'), clean: q.has('clean') || q.has('pitch'), dev: q.has('dev') }; })();

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const WORLDS = new URL('../worlds/', import.meta.url); // bundles live in /build/

/** Resolve a world reference to a URL: local copies by game/world:id, Walrus blobs, Sui ContentRefs. */
async function worldUrlFor(ref, AGG) {
  if (/^walrus:[A-Za-z0-9_-]{20,64}$/.test(ref)) return `${AGG}/v1/blobs/${ref.slice(7)}`;
  if (/^sui:0x[0-9a-fA-F]{1,64}$/.test(ref)) {
    const r = await fetch('https://graphql.testnet.sui.io/graphql', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: `{ object(address: "${ref.slice(4)}") { asMoveObject { contents { json } } } }` }) });
    const blob = (await r.json())?.data?.object?.asMoveObject?.contents?.json?.blob_id;
    if (!blob) throw new Error(`${ref} is not a ContentRef`);
    return `${AGG}/v1/blobs/${blob}`;
  }
  const index = await (await fetch(new URL('index.json', WORLDS))).json();
  if (!index[ref]) throw new Error(`no copy of ${ref} here (only ${Object.keys(index).join(', ')})`);
  return new URL(index[ref], WORLDS).href;
}

/** Step through a portal: same engine, another world. Reloads this view with the linked world. */
export function travel(link) {
  const q = new URLSearchParams(location.search);
  q.set('world', link.world);
  q.set('door', link.door);
  location.search = q.toString();
}

export async function boot({ engine, look }) {
  const params = new URLSearchParams(location.search);
  const storage = browserStorage();
  // One handle per device, shared by every engine on it: the same player in 2D, 3D and the
  // savanna, so take-outs follow the player across engines. (?handle= overrides, for demos.)
  const key = 'continuum.portals.handle';
  let handle = params.get('handle') || storage.get(key);
  if (!handle) {
    handle = makeHandle('p');
    storage.set(key, handle);
  }
  handle = handle.slice(0, 32);

  // ?world=<game>/world:<id> (local copy), walrus:<blobId> or sui:<ContentRef id>; default: the pond.
  const w = params.get('world') || 'suikoi/world:the-pond';
  const AGG = params.get('aggregator') || 'https://aggregator.walrus-testnet.walrus.space';
  let res;
  try {
    res = parseWorld(await (await fetch(await worldUrlFor(w, AGG))).text());
  } catch (e) {
    res = { ok: false, errors: [{ path: w, message: e.message }] };
  }
  if (!res.ok) {
    document.body.innerHTML = `<pre>World record failed validation:\n${esc(res.errors.map((e) => `${e.path}: ${e.message}`).join('\n'))}</pre>`;
    throw new Error('invalid world');
  }
  const knownRefs = (params.get('ref') ?? '').split(',').filter((r) => /^(sui|walrus):[A-Za-z0-9_x-]+$/.test(r));
  if (/^(walrus|sui):/.test(w)) knownRefs.push(w);
  // Relay: ?relay=ws(s)://… or the server that served this page. On a static site (no server),
  // or with ?relay=local, an in-browser relay links the tabs and engines on this device.
  const staticSite = location.hostname.endsWith('github.io') || document.querySelector('meta[name=continuum-static]');
  const relayParam = params.get('relay') ?? (staticSite ? 'local' : null);
  let WS;
  if (relayParam === 'local' && localRelaySupported()) {
    const base = new URL('.', import.meta.url);
    WS = makeLocalSocket(new URL('local-relay-worker.js', base).href);
  }
  const chunkLoader = async (decl) => (await fetch(await worldUrlFor(decl.ref, AGG))).text();
  const session = new PortalSession({ world: res.record, engine, handle, look, storage, knownRefs, chunkLoader, ...(WS ? { WebSocket: WS } : {}) });
  // Arriving through a portal: start at the linked door.
  const arrival = res.record.body.doors.find((d) => d.id === params.get('door'));
  if (arrival) {
    session.place = arrival.place;
    session.at = arrival.at ? { ...arrival.at } : { x: 0.5, y: 0.5 };
    session.arrivedAt = arrival.id;
  }
  window.addEventListener('storage', (e) => { if (e.key === 'continuum.portals.souvenirs') session.refreshSouvenirs(); });
  const relayUrl = relayParam && relayParam !== 'local' ? relayParam : `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;
  if (relayParam === 'local' && !WS) session.emit('log', MODE.dev ? 'this browser has no SharedWorker: playing offline' : 'Playing on your own for now.');
  else session.connect(WS ? 'local' : relayUrl).catch((e) => session.emit('log', MODE.dev ? `${e.message}: playing offline` : 'Playing on your own for now: others who open this link explore it separately.'));
  return session;
}

export function mountPanel(session, el, { engineLabel, describePlayer, onFishStart, fishInGame = null, miniLog = true }) {
  el.innerHTML = `
    <header><b>${esc(engineLabel)}</b> <span class="muted">in</span> <b>${esc(session.world.name)}</b>
      <div class="muted small">world <code>${esc(session.ref)}</code> · you are <code>${esc(session.handle)}</code> · <span data-status>connecting…</span></div></header>
    <section><h3 data-place-name></h3><p data-place-desc class="small"></p><div data-exits class="small"></div></section>
    <section data-portals-box><h3>Portals</h3><div data-portals class="small"></div></section>
    <section><h3>Here</h3><ul data-players class="small"></ul></section>
    <section data-fish-box><h3>Fish</h3>
      <div class="row"><label class="small">seed <input data-seed size="18" spellcheck="false" placeholder="relay picks"></label><button data-fish>Fish</button></div>
      <div class="small muted">Leave the seed empty and the relay picks it (fair). Type one to practice: same seed, same catch anywhere.</div>
      <div data-result class="result"></div>
      <button data-keep hidden>Keep it (take home)</button>
    </section>
    <section data-catch hidden><h3>Catch</h3><div data-catch-text class="result"></div><button data-keep2 hidden>Keep it (take home)</button>${fishInGame ? `<div class="small muted">${esc(fishInGame)}</div>` : ''}</section>
    <section data-shelf-box><h3>${MODE.dev ? 'Your shelf <span class="muted small">(things you took home, from any engine)</span>' : 'Things you caught and kept'}</h3><ul data-shelf class="small"></ul></section>
    <section><h3>${MODE.dev ? 'Log' : 'Chat'}</h3><ul data-log class="small log"></ul>
      <form data-say class="row"><input data-text placeholder="say something" maxlength="280"><button>Say</button></form></section>`;
  const $ = (s) => el.querySelector(s);
  if (!MODE.dev) {
    // Developer knobs only with ?dev: seed field, relay status and world ids, raw world refs.
    el.querySelector('[data-seed]')?.closest('label')?.remove();
    el.querySelector('[data-fish-box] .muted')?.remove();
    el.querySelector('header div.muted')?.remove(); // world id, handle id, relay status (keeps the "in" between game and world)
    el.insertAdjacentHTML('beforeend', '<details class="small muted"><summary>For developers</summary>Add <code>?dev</code> to the address for seeds, ids and the relay.</details>');
  }
  // ?clean: game only (for side-by-side clips). The panel is hidden; a small overlay shows the
  // last few log lines and the shelf.
  let mini = null;
  if (MODE.clean) {
    el.style.display = 'none';
    mini = document.createElement('div');
    mini.style.cssText = 'position:fixed;left:8px;top:6px;max-width:70%;font:600 12px system-ui;color:#fff;pointer-events:none;z-index:5';
    document.body.appendChild(mini);
    document.querySelector('.hint')?.remove();
    document.getElementById('hint')?.remove();
  }
  const miniLines = [];
  if (MODE.pitch) mini.style.display = 'none'; // the pitch view shows the game only; catches get a big card
  const miniShow = () => {
    if (!mini) return;
    const shelf = session.souvenirList();
    mini.innerHTML = (miniLog ? miniLines.slice(-3) : []).map((l) => `<div style="background:rgba(20,16,28,.72);padding:3px 8px;border-radius:6px;margin-top:3px">${l}</div>`).join('') +
      (shelf.length ? `<div style="background:rgba(43,138,62,.9);padding:3px 8px;border-radius:6px;margin-top:3px">Shelf: ${shelf.map(({ record: r, check }) => `${esc(r.name)} ${check.checked ? '✓' : ''} (from ${esc(r.game)})`).join(', ')}</div>` : '');
  };
  const log = (html) => {
    miniLines.push(html);
    miniShow();
    const li = document.createElement('li');
    li.innerHTML = html;
    $('[data-log]').prepend(li);
    while ($('[data-log]').children.length > 30) $('[data-log]').lastChild.remove();
  };

  const renderPlace = () => {
    const p = session.currentPlace;
    $('[data-place-name]').textContent = p.name;
    $('[data-place-desc]').textContent = p.description;
    const exitName = (to) => session.placeById(to.split(':').pop())?.name ?? (to.includes(':') ? `${to.split(':')[1]} (${to.split(':')[0]})` : to);
    $('[data-exits]').innerHTML = (p.exits ?? []).map((e) => `<button data-exit="${esc(e.to)}" title="${esc(e.description)}">${MODE.dev ? `${esc(e.dir ?? '')} → ` : 'Go to '}${esc(exitName(e.to))}</button>`).join(' ');
    $('[data-fish-box]').hidden = !session.fishable() || !!fishInGame;
    // nothing to catch here and nothing kept yet: no "Things you caught and kept" list to puzzle over
    $('[data-shelf-box]').hidden = !MODE.dev && !session.fishable() && !session.souvenirList().length;
    const links = session.world.body.doors.filter((d) => d.place === p.id && d.link);
    $('[data-portals-box]').hidden = !links.length;
    $('[data-portals]').innerHTML = links.map((d) => `<button data-portal="${esc(d.id)}" title="${esc(d.description)}">✦ ${esc(d.link.description ?? d.link.world)}</button> <span class="muted">${esc(d.link.world)}</span>`).join('<br>');
    if ($('[data-seed]')) $('[data-seed]').value = '';
    if (!MODE.dev) $('[data-portals]').querySelectorAll('.muted').forEach((x) => x.remove());
  };
  $('[data-portals]').addEventListener('click', (ev) => {
    const d = session.world.body.doors.find((x) => x.id === ev.target.closest('[data-portal]')?.dataset.portal);
    if (d?.link) { log(`stepping through to ${esc(d.link.world)}…`); session.close(); travel(d.link); }
  });
  // Walking into a linked door steps through it (after you've stepped off the door you arrived on).
  let armed = false; // armed once you've stood somewhere that isn't a portal
  setInterval(() => {
    const near = session.world.body.doors.find((d) => d.link && d.place === session.place && d.at && Math.hypot(d.at.x - session.at.x, d.at.y - session.at.y) < 0.05);
    if (!near) { armed = true; return; }
    if (armed) { armed = false; log(`stepping through to ${esc(near.link.world)}…`); session.close(); travel(near.link); }
  }, 200);
  $('[data-exits]').addEventListener('click', (ev) => {
    const to = ev.target.closest('[data-exit]')?.dataset.exit;
    const exit = session.currentPlace.exits?.find((e) => e.to === to);
    if (exit) session.go(exit);
  });

  const renderPlayers = () => {
    const here = [...session.players.values()].filter((p) => p.place === session.place);
    const elsewhere = [...session.players.values()].filter((p) => p.place !== session.place);
    $('[data-players]').innerHTML =
      (MODE.dev ? `<li><b>${esc(session.handle)}</b> (you) at ${fmt(session.at)}</li>` : '<li><b>You</b></li>') +
      here.map((p) => `<li>${esc(shownName(p.handle))} <span class="muted">from ${esc(MODE.dev ? p.engine : gameName(p.engine))}</span>${MODE.dev ? ` — ${esc(describePlayer(p))} at ${fmt(p.at)}` : ''}</li>`).join('') +
      (elsewhere.length ? `<li class="muted">${elsewhere.map((p) => `${esc(p.handle)} in ${esc(session.placeById(p.place)?.name ?? p.place ?? '?')}`).join(', ')}</li>` : '');
  };
  const fmt = (at) => (at ? `(${at.x.toFixed(2)}, ${at.y.toFixed(2)})` : '?');

  const renderShelf = (list = session.souvenirList()) => {
    $('[data-shelf]').innerHTML = list.length
      ? list.map(({ record: r, check }) => !MODE.dev ? `<li data-rec="${esc(r.id)}"><b>${esc(r.name)}</b> <span class="muted">kept in ${esc(gameName(r.game))}</span> ${onchainHtml(r)}</li>` : `<li data-rec="${esc(r.id)}"><b>${esc(r.name)}</b> <span class="muted">from <code>${esc(r.body.derive.from)}</code>, kept in ${esc(r.game)}</span> ${check.checked ? '<span class="ok" title="' + esc(check.reason) + '">✓ checked</span>' : '<span class="muted">' + esc(check.reason) + '</span>'}${r.body.derive.witness ? ' <span class="ok" title="the relay picked and signed the seed">· fair seed</span>' : ' <span class="muted">· practice seed</span>'} ${onchainHtml(r)}</li>`).join('')
      : '<li class="muted">Nothing yet. Catch something and keep it.</li>';
  };

  // ---- put a souvenir on Sui testnet (player's wallet signs) ----
  const ONCHAIN = 'continuum.portals.onchain';
  const onchain = () => { try { return JSON.parse(localStorage.getItem(ONCHAIN) ?? '{}'); } catch { return {}; } };
  function onchainHtml(r) {
    const o = onchain()[r.id];
    if (o?.contentRef) return `<a class="small" href="https://suiscan.xyz/testnet/object/${esc(o.contentRef)}" target="_blank" rel="noopener">on Sui ↗</a>`;
    if (!MODE.dev) return '';
    return `<button class="small" data-publish="${esc(r.id)}" title="Save it on Sui testnet with your wallet, credited to the world">put on testnet</button>`;
  }
  $('[data-shelf]').addEventListener('click', async (ev) => {
    const id = ev.target.closest('[data-publish]')?.dataset.publish;
    if (!id) return;
    const rec = session.souvenirs().find((r) => r.id === id);
    const btn = ev.target;
    btn.disabled = true;
    try {
      const { publishTakeout } = await import('./publish.js');
      const res = await publishTakeout(rec, { worldContentRef: session.knownRefs.find((r) => r.startsWith('sui:'))?.slice(4), onStatus: (t) => (btn.textContent = t) });
      const all = onchain();
      all[id] = { contentRef: res.contentRef, digest: res.digest, blobId: res.blobId };
      try { localStorage.setItem(ONCHAIN, JSON.stringify(all)); } catch { /* ignore */ }
      log(`put <b>${esc(rec.name)}</b> on Sui testnet: <a href="https://suiscan.xyz/testnet/tx/${esc(res.digest)}" target="_blank" rel="noopener">transaction</a>, a remix of the world (verified parent)`);
      renderShelf();
    } catch (e) {
      btn.textContent = 'put on testnet';
      btn.disabled = false;
      log(`couldn't publish: ${esc(e.message ?? e)}`);
    }
  });

  let pending = null;
  $('[data-fish]').addEventListener('click', async () => {
    const seed = $('[data-seed]')?.value.trim() ?? '';
    $('[data-fish]').disabled = true;
    $('[data-keep]').hidden = true;
    $('[data-result]').textContent = 'casting…';
    await (onFishStart?.() ?? Promise.resolve());
    let o;
    try { o = await session.fish(seed); } catch (e) { $('[data-result]').textContent = e.message; $('[data-fish]').disabled = false; return; }
    pending = o;
    $('[data-result]').innerHTML = `<b>${esc(describeOutcome(o))}</b>${MODE.dev ? ` <span class="muted small">${o.witness ? 'relay-picked' : 'your'} seed "${esc(o.seed)}" · entry ${o.entry} of <code>${esc(o.table)}</code></span>` : ''}`;
    $('[data-keep]').hidden = o.nothing;
    $('[data-fish]').disabled = false;
    if ($('[data-seed]')) $('[data-seed]').value = seed;
  });
  $('[data-keep]').addEventListener('click', () => {
    if (!pending) return;
    const rec = session.keep(pending);
    log(`kept <b>${esc(rec.name)}</b>: take-out <code>${esc(rec.id)}</code>, derive from <code>${esc(rec.body.derive.from)}</code>`);
    $('[data-keep]').hidden = true;
    pending = null;
  });
  $('[data-say]').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const t = $('[data-text]').value.trim();
    if (t) session.say(t);
    $('[data-text]').value = '';
  });

  session.on('status', ({ connected }) => { if ($('[data-status]')) $('[data-status]').textContent = connected ? 'linked to relay' : 'offline'; });
  session.on('place', () => { renderPlace(); renderPlayers(); });
  session.on('players', renderPlayers);
  session.on('souvenirs', (l) => { renderShelf(l); miniShow(); });
  session.on('log', (s) => log(esc(s)));
  session.on('said', ({ who, text }) => log(`<b>${esc(who)}</b>: ${esc(text)}`));
  session.on('acted', (a) => {
    if (a.verb !== 'fish') return log(`${esc(a.who)} ${esc(a.verb)} ${esc(a.target ?? '')}`);
    if (a.self && a.id !== 'me') return log(`you fished (${a.seedBy === 'relay' ? 'relay-picked seed' : 'seed'} "${esc(a.seed)}"): <b>${esc(a.outcome ? describeOutcome(a.outcome) : '?')}</b>${a.seedBy === 'relay' ? '' : ' — relay echo matches ✓'}`);
    if (a.self) return;
    log(a.checked
      ? `${esc(a.who)} fished (${a.seedBy === 'relay' ? 'relay-picked seed' : 'seed'} "${esc(a.seed)}"): <b>${esc(describeOutcome(a.outcome))}</b> <span class="ok">✓ ${a.seedBy === 'relay' ? 'rolled here from the relay\'s seed' : 're-rolled here, same result'}</span>`
      : `${esc(a.who)} claims a catch that doesn't match the pond's table <span class="bad">✗</span>`);
  });

  if ($('[data-status]')) $('[data-status]').textContent = session.connected ? 'linked to relay' : 'connecting…';
  renderPlace();
  renderPlayers();
  renderShelf();
  setInterval(renderPlayers, 500);
  // For engines that fish their own way (a minigame): show the catch and offer to keep it.
  function showCatch(o) {
    pending = o;
    const box = $('[data-catch]');
    box.hidden = false;
    box.querySelector('[data-catch-text]').innerHTML = `<b>${esc(describeOutcome(o))}</b>${MODE.dev ? ` <span class="muted small">${o.witness ? 'relay-picked' : 'your'} seed "${esc(o.seed)}"</span>` : ''}`;
    box.querySelector('[data-keep2]').hidden = o.nothing;
  }
  $('[data-keep2]')?.addEventListener('click', () => {
    if (!pending) return;
    const rec = session.keep(pending);
    log(`kept <b>${esc(rec.name)}</b>: take-out <code>${esc(rec.id)}</code>, derive from <code>${esc(rec.body.derive.from)}</code>`);
    $('[data-keep2]').hidden = true;
    pending = null;
  });
  return { log, renderPlace, showCatch, keepPending: () => $('[data-keep2]') && !$('[data-keep2]').hidden && $('[data-keep2]').click() };
}

/** The things this game had no piece for, and what it drew instead. Players see names in plain words; ?dev shows the translation records. */
export function gapsHtml(translations, made) {
  const list = [...translations.values()];
  if (!list.length) return '';
  if (MODE.dev) return `<h3>Filled gaps <span class="muted small">(things this engine didn't know)</span></h3><ul class="small">${list
    .map((x) => `<li><code>${esc(x.body.of.is)}</code> → <b>${esc(x.body.piece)}</b>${x.body.float ? ' floating' : ''} <span class="muted">· ${made.includes(x) ? 'interpreted now' : 'saved translation'} by ${esc(x.body.by)} · <code>${esc(x.id)}</code> credits <code>${esc(x.body.derive.from)}</code></span></li>`).join('')}</ul>`;
  // Only things shown as a placeholder sign are "not drawn yet"; the rest this game draws with a piece of its own (a koi as a fish, a bear as a creature).
  const word = (is) => String(is).split('/').pop().replace(/[-_]+/g, ' ');
  const signs = [...new Set(list.filter((x) => x.body.piece === 'marker').map((x) => word(x.body.of.is)))];
  if (!signs.length) return '';
  return `<h3>Not drawn yet</h3><p class="small">This game doesn't have a picture for ${signs.map((w) => `the ${esc(w)}`).join(', ')} yet, so you'll see a small sign there instead.</p>`;
}

/** A name to show over a player: their chosen name, or "You" / "Visitor" when the handle is only a generated id (the id stays under ?dev). */
export function shownName(handle, self = false) {
  if (MODE.dev) return handle;
  return /^[a-z]+-[0-9a-f]{8,}$/.test(String(handle)) ? (self ? 'You' : 'Visitor') : handle;
}
