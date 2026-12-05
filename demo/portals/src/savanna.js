// Portal layer for the Custard savanna (a real studio scene, not a stand-in).
// The savanna already has a pond and a dock of its own. It reads the pond world record and
// decides where each place is in its own geography, then puts the pond's things there in its
// own toon style. Players from other engines show up as savanna custards.
//
// Facts (place + normalized position, catches, take-outs) go through PortalSession exactly as
// in the other views; everything you see is the savanna's own.

import { isCoreNoun } from '@continuum/world';
import { boot, mountPanel, MODE } from './ui.js';
import { mountCatchCard, koiColors, gameName } from './catch-card.js';
import { trackActions } from './actions.js';
import { ruleInterpreter, translateWorld, CATALOG_3D } from './interpret.js';

const ENGINE = 'custard-savanna';
const LOOK = { shape: 'custard', colors: ['#f8de8c', '#a8601f'], description: 'A toon custard pudding with a caramel cap and a leaf on top.' };

const S = await new Promise((ok) => (window.__savanna ? ok(window.__savanna) : (window.__onSavanna = ok)));
const { T, scene, camera, player, ground, inDock, POND, WATER, DECK } = S;
const session = await boot({ engine: ENGINE, look: LOOK });
const ACT = trackActions(session);
window.__onHop = () => ACT.jump(); // the others see you hop

// ---- the savanna's reading of each world's places ------------------------------------------
// Each place is a rectangle in savanna meters, with the normalized axes mapped onto it.
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const rect = (x0, z0, sx, sz, flip = false) => flip
  // flip: normalized y runs along -x (used where "near/far" points along the savanna's x axis)
  ? { toXZ: (a) => [x0 - sx * a.y, z0 + sz * a.x], fromXZ: (x, z) => ({ x: (z - z0) / sz, y: (x0 - x) / sx }) }
  : { toXZ: (a) => [x0 + sx * a.x, z0 + sz * a.y], fromXZ: (x, z) => ({ x: (x - x0) / sx, y: (z - z0) / sz }) };
const inRect = (r, x, z) => { const a = r.fromXZ(x, z); return a.x >= 0 && a.x <= 1 && a.y >= 0 && a.y <= 1; };
const DOCK_AREA = rect(0.7, -10, 12, 10, true);
const nearPond = (x, z) => Math.hypot((x - POND.x) * 0.85, z - POND.z) < 12.5;
const LAYOUTS = {
  // Visiting the pond: its dock is the savanna's dock (y=0 at the water end), its pond is the
  // savanna's pond, and the rest of the savanna reads as the pond's path.
  // The dock place is the whole spot around the dock (as every engine draws it), not just the planks:
  // from 4 m out in the pond past the dock's end to 1.5 m behind its land end, 10 m across. The planks then
  // cover y ≈ 0.33–0.88 and x ≈ 0.38–0.62, the same part of the place the top-down view draws them in,
  // and the far third is pond water, as it is there.
  'suikoi/world:the-pond': {
    regions: { dock: DOCK_AREA, pond: rect(16, -18, 22, 22, true), path: rect(-10, -12, 14, 14, true) },
    placeOf: (x, z) => (inRect(DOCK_AREA, x, z) ? 'dock' : nearPond(x, z) ? 'pond' : 'path'),
    native: false,
  },
  // At home: the savanna's own world. Everything in it is already in the scene.
  'custard-savanna/world:the-savanna': {
    regions: { grassland: rect(-60, -60, 120, 120), waterhole: rect(-6, -18, 22, 22), 'tortoise-hill': rect(2, -24, 21, 21) },
    placeOf: (x, z) => (inDock(x, z) || nearPond(x, z) ? 'waterhole' : Math.hypot(x - 12.5, z + 13.5) < 10 ? 'tortoise-hill' : 'grassland'),
    native: true,
  },
};
// Any other world: no geography to borrow, so every place uses the middle of the savanna and
// places change only through exits and portals.
const layout = LAYOUTS[session.ref] ?? { regions: {}, placeOf: () => session.place, native: false, generic: true };
const generic = rect(-20, -20, 40, 40);
const regionOf = (place) => layout.regions[place] ?? generic;
function toWorld(place, at, lift = 0) {
  const [x, z] = regionOf(place).toXZ(at);
  return new T.Vector3(x, Math.max(ground(x, z), WATER) + lift, z); // someone standing in the pond floats on it
}
function fromWorld(x, z) {
  const place = layout.placeOf(x, z);
  const a = regionOf(place).fromXZ(x, z);
  return { place, at: { x: +clamp01(a.x).toFixed(3), y: +clamp01(a.y).toFixed(3) } };
}
// Start where the session says (a door, after stepping through a portal).
if (MODE.pitch && session.ref === 'suikoi/world:the-pond' && !session.arrivedAt) { session.place = 'dock'; session.at = { x: 0.45, y: 0.45 }; } // pitch: start on the dock, by the water
{ const w0 = toWorld(session.place, session.at); if (MODE.pitch) window.__dbg.set(w0.x, w0.z, -1.6, 0.62, 12); else window.__dbg.set(w0.x, w0.z); } // pitch: look over the dock at the pond

// ---- gap filling: same interpreter, this engine's own translations ------------------------
const TKEY = 'continuum.portals.translations.custard-savanna';
let saved = [];
try { saved = JSON.parse(localStorage.getItem(TKEY) ?? '[]'); } catch { /* ignore */ }
const { translations, made } = await translateWorld(session.world, {
  knows: (w) => isCoreNoun(w), interpreter: ruleInterpreter(CATALOG_3D), saved, engine: ENGINE, author: session.handle,
});
if (made.length) { try { localStorage.setItem(TKEY, JSON.stringify([...saved, ...made].slice(-100))); } catch { /* ignore */ } }

// ---- the pond's things, in savanna style ------------------------------------------------------
const toon = S.toon;
const animated = [];
function rand(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32); }
function wetSpot(pos) {
  // Nearest wet spot along the line toward the savanna's pond.
  for (let k = 0; k < 40 && S.H(pos.x, pos.z) > WATER - 0.15; k++) { pos.x += (POND.x - pos.x) * 0.08; pos.z += (POND.z - pos.z) * 0.08; }
  return pos;
}

const PIECES = {
  'fish-blob': (t, i) => {
    const g = new T.Group();
    const cols = [['#f7f2e6', '#e0502d'], ['#2a2420', '#ff8a2a'], ['#f2c14a', '#f2c14a'], ['#f7f2e6', '#e0502d'], ['#f7f2e6', '#2a2420']][i % 5];
    const body = new T.Mesh(new T.SphereGeometry(0.22, 12, 8), toon(cols[0])); body.scale.set(1, 0.45, 2.2);
    const spot = new T.Mesh(new T.SphereGeometry(0.1, 8, 6), toon(cols[1])); spot.position.set(0, 0.08, 0.1);
    const tail = new T.Mesh(new T.ConeGeometry(0.14, 0.3, 6), toon(cols[0])); tail.rotation.x = Math.PI / 2; tail.position.z = -0.55;
    g.add(body, spot, tail);
    g.userData.swim = { r: 1.4 + (i % 3) * 0.7, speed: 0.35 + (i % 4) * 0.1, phase: i * 1.3 };
    return g;
  },
  'orb-light': (t, i, x) => {
    const tint = x?.body.tint ?? '#ffb35c';
    const g = new T.Group();
    const orb = new T.Mesh(new T.SphereGeometry(0.32, 14, 10), new T.MeshToonMaterial({ color: tint, emissive: tint, emissiveIntensity: 0.9 }));
    const rim = new T.Mesh(new T.TorusGeometry(0.2, 0.03, 6, 16), toon('#7a3e12')); rim.rotation.x = Math.PI / 2; rim.position.y = 0.3;
    const glow = new T.PointLight(tint, 3, 5);
    g.add(orb, rim, glow);
    if (x?.body.float) g.userData.bob = i;
    return g;
  },
  lily: () => { const m = new T.Mesh(new T.CircleGeometry(0.45, 14, 0.3, Math.PI * 1.8), toon('#7fa64a')); m.rotation.x = -Math.PI / 2; return m; },
  seat: () => { const g = new T.Group(); const s = new T.Mesh(new T.BoxGeometry(1.4, 0.12, 0.42), S.flat('#8f6e4a')); s.position.y = 0.42; g.add(s); for (const x of [-0.5, 0.5]) { const l = new T.Mesh(new T.BoxGeometry(0.1, 0.42, 0.36), S.flat('#6f5232')); l.position.set(x, 0.2, 0); g.add(l); } return g; },
  sign: () => { const g = new T.Group(); const p = new T.Mesh(new T.CylinderGeometry(0.05, 0.05, 1.3, 6), S.flat('#6f5232')); p.position.y = 0.65; const b = new T.Mesh(new T.BoxGeometry(0.9, 0.5, 0.06), toon('#fff3d6')); b.position.y = 1.35; g.add(p, b); return g; },
  npc: () => { const g = S.makeCustard(['#c9d4dc', '#5a6b78']); const hat = new T.Mesh(new T.ConeGeometry(0.7, 0.28, 18), toon('#e6c067')); hat.position.y = 1.05; g.add(hat); return g; },
};

function pieceFor(t) {
  if (t.is === 'plant' && /lily/i.test(`${t.name} ${t.description}`)) return 'lily';
  if (PIECES[t.is]) return t.is;
  const x = translations.get(t.id);
  if (x && PIECES[x.body.piece]) return x.body.piece;
  return null; // water, structure, path, rock, trees: the savanna's own scenery already stands for them
}

for (const place of layout.native ? [] : session.world.body.places) {
  for (const t of place.things ?? []) {
    const key = pieceFor(t);
    if (!key) continue;
    const r = rand(t.id.length * 97 + 7);
    for (let i = 0; i < (t.count ?? 1); i++) {
      const at = (t.count ?? 1) > 1 ? { x: clamp01((t.at?.x ?? 0.5) + (r() - 0.5) * 0.25), y: clamp01((t.at?.y ?? 0.5) + (r() - 0.5) * 0.25) } : t.at ?? { x: 0.5, y: 0.5 };
      let pos = toWorld(place.id, at);
      const wet = key === 'fish-blob' || key === 'lily' || (key === 'orb-light' && translations.get(t.id)?.body.float);
      if (wet) {
        wetSpot(pos); // things on or in the water go to the nearest wet spot
        pos.y = key === 'fish-blob' ? WATER - 0.12 : WATER + 0.03;
      }
      const obj = PIECES[key](t, i, translations.get(t.id));
      obj.position.copy(pos);
      if (obj.userData.swim) obj.userData.swim.center = pos.clone();
      if (obj.userData.bob !== undefined) obj.userData.baseY = pos.y + 0.12;
      if (obj.userData.swim || obj.userData.bob !== undefined) animated.push(obj);
      obj.traverse((m) => { if (m.isMesh) m.castShadow = true; });
      scene.add(obj);
    }
  }
}

// ---- name tags (DOM, projected) --------------------------------------------------------------
function tag(html) { const d = document.createElement('div'); d.className = 'tag'; d.innerHTML = html; document.body.appendChild(d); return d; }
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const v3 = new T.Vector3();
function place2D(el, obj, up) {
  v3.copy(obj.position); v3.y += up; v3.project(camera);
  if (v3.z > 1 || Math.abs(v3.x) > 1.1 || Math.abs(v3.y) > 1.1) { el.style.display = 'none'; return; }
  el.style.display = 'block';
  el.style.left = `${(v3.x * 0.5 + 0.5) * innerWidth}px`;
  el.style.top = `${(-v3.y * 0.5 + 0.5) * innerHeight}px`;
}
const myTag = tag(`${esc(session.handle)} <small>you</small>`);

// ---- other players: savanna custards --------------------------------------------------------
const others = new Map();
function syncOthers() {
  for (const [id, o] of others) if (!session.players.has(id)) { scene.remove(o.obj); o.tag.remove(); others.delete(id); }
  for (const p of session.players.values()) {
    if (!p.place || !p.at) continue;
    if (!others.has(p.id)) {
      const obj = new T.Group();
      obj.add(S.makeCustard(p.look?.colors));
      obj.position.copy(toWorld(p.place, p.at));
      scene.add(obj);
      const base = `${esc(p.handle)} <small>${MODE.pitch ? '' : 'from '}${esc(gameName(p.engine))}</small>`;
      others.set(p.id, { obj, base, tag: tag(base) });
    }
    others.get(p.id).target = toWorld(p.place, p.at);
  }
}
session.on('players', syncOthers);

// ---- panel, fishing, keeping ------------------------------------------------------------------
const toast = document.getElementById('toast');
if (MODE.pitch) document.getElementById('bubble')?.remove(); // the savanna's idle thought bubble would cover the view
let toastTimer = 0;
function say(t) { if (MODE.pitch) return; toast.textContent = t; toast.style.opacity = 1; clearTimeout(toastTimer); toastTimer = setTimeout(() => (toast.style.opacity = 0), 3500); }
const bobber = new T.Mesh(new T.SphereGeometry(0.12, 10, 8), toon('#e0502d'));
bobber.visible = false;
scene.add(bobber);
let fishT = -1;
const panel = mountPanel(session, document.getElementById('cx'), {
  engineLabel: 'Custard savanna',
  miniLog: false,
  describePlayer: (p) => `a savanna custard here (in their game: ${p.look?.description ?? p.look?.shape ?? 'unknown'})`,
  onFishStart: () => new Promise((r) => { fishT = 0; ACT.cast(session.fishable()); setTimeout(r, 900); }),
});
const gaps = document.createElement('section');
gaps.innerHTML = `<h3>Filled gaps</h3><ul class="small">${[...translations.values()].map((x) => `<li><code>${esc(x.body.of.is)}</code> → ${esc(x.body.piece)}${x.body.float ? ', floating' : ''} <span class="muted">(${made.includes(x) ? 'interpreted' : 'saved'}, credits <code>${esc(x.body.derive.from)}</code>)</span></li>`).join('')}</ul>`;
document.getElementById('cx').appendChild(gaps);
session.on('acted', (a) => { if (a.verb === 'fish' && a.outcome) say(`${a.self ? 'You' : a.who} caught: ${a.outcome.nothing ? 'nothing' : (a.outcome.variant ?? a.outcome.thing?.name)}${a.outcome.size ? `, ${a.outcome.size.value} ${a.outcome.size.unit}` : ''}`); });
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.code === 'KeyF' && session.fishable()) document.querySelector('#cx [data-fish]')?.click();
});

// Exit buttons in the panel: walk the custard to that place's door side.
session.on('place', (p) => {
  const w = toWorld(p.id, session.at);
  window.__dbg.set(w.x, w.z);
});

// ---- per frame -----------------------------------------------------------------------------------
let lastSent = 0;
let lastKey = '';
window.__onFrame = (dt, time) => {
  // My facts from my position in the savanna.
  // Places the savanna has no geography for (e.g. a chunk just loaded) keep their place; only
  // the position moves, over a generic patch of the savanna.
  const mapped = session.place in layout.regions || layout.native;
  const f = mapped ? fromWorld(player.position.x, player.position.z) : { place: session.place, at: (() => { const a = generic.fromXZ(player.position.x, player.position.z); return { x: +clamp01(a.x).toFixed(3), y: +clamp01(a.y).toFixed(3) }; })() };
  if (f.place !== session.place) { session.place = f.place; panel.renderPlace(); }
  session.at = f.at;
  const key = `${f.place}:${f.at.x}:${f.at.y}`;
  const now = performance.now();
  if (key !== lastKey && now - lastSent > 100) { session.sendMove(); lastSent = now; lastKey = key; }
  place2D(myTag, player, 1.9);

  for (const [id, o] of others) {
    if (o.target) { o.obj.position.lerp(o.target, 0.15); o.obj.position.y = o.target.y + ACT.lift(id) * 1.2; } // their jumps, as hops
    showActions(id, o.obj, o, time);
    place2D(o.tag, o.obj, 1.9);
  }
  showActions('me', player, null, time);
  for (const a of animated) {
    if (a.userData.swim) { const s = a.userData.swim, k = time * s.speed + s.phase; a.position.set(s.center.x + Math.cos(k) * s.r, WATER - 0.12, s.center.z + Math.sin(k) * s.r * 0.7); a.rotation.y = -k; }
    if (a.userData.bob !== undefined) a.position.y = a.userData.baseY + Math.sin(time * 1.6 + a.userData.bob) * 0.05;
  }
  if (fishT >= 0) {
    fishT += dt;
    const water = session.fishable();
    if (water && fishT < 0.9) {
      const w = toWorld(session.place, water.at ?? { x: 0.5, y: 0.2 });
      wetSpot(w);
      bobber.visible = true;
      bobber.position.set(w.x, WATER + 0.05 + Math.sin(time * 18) * 0.04, w.z);
    } else { bobber.visible = false; fishT = -1; }
  }
};

// ---- what others do, drawn the savanna's way: a rod and line when they cast, a news bubble when
// they catch something, and the catch in their arms (toon 3D, with where it was caught) after.
const lineMat = new T.LineBasicMaterial({ color: 0x2e1f10 });
const gear = new Map(); // id -> { line, rodM, bob, ring, koi, koiKey }
const UP = new T.Vector3(0, 1, 0);
function span(mesh, a, b) { // stretch a unit-tall cylinder from a to b
  const d = b.clone().sub(a);
  mesh.position.copy(a).addScaledVector(d, 0.5);
  mesh.scale.set(1, d.length(), 1);
  mesh.quaternion.setFromUnitVectors(UP, d.normalize());
}
function showActions(id, obj, o, time) {
  let g = gear.get(id);
  if (!g) {
    // rod (a thin pole held up and out), line to a bobber a few meters out, and a ripple around it
    const line = new T.Mesh(new T.CylinderGeometry(0.018, 0.018, 1, 5), lineMat);
    const rodM = new T.Mesh(new T.CylinderGeometry(0.03, 0.05, 1, 6), toon('#7d4b2a'));
    const bob = new T.Mesh(new T.SphereGeometry(0.17, 12, 8), toon('#e0502d'));
    const ring = new T.Mesh(new T.TorusGeometry(0.4, 0.035, 6, 24), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }));
    ring.rotation.x = Math.PI / 2;
    line.visible = rodM.visible = bob.visible = ring.visible = false; scene.add(line, rodM, bob, ring);
    gear.set(id, (g = { line, rodM, bob, ring, koi: null, koiKey: '' }));
  }
  const water = id !== 'me' && ACT.casting(id) ? session.fishable() : null;
  if (water) {
    const w = toWorld(session.place, water.at ?? { x: 0.5, y: 0.2 }); wetSpot(w);
    // out toward the water, at least 3 m from the caster so the line reads
    const dir = new T.Vector3(w.x - obj.position.x, 0, w.z - obj.position.z);
    if (dir.length() < 0.1) dir.set(1, 0, 0);
    dir.normalize();
    const hand = obj.position.clone().add(new T.Vector3(0, 1.0, 0)).addScaledVector(dir, 0.4);
    const tip = obj.position.clone().add(new T.Vector3(0, 2.3, 0)).addScaledVector(dir, 1.1);
    const b = obj.position.clone().addScaledVector(dir, 3.4); b.y = WATER + 0.06 + Math.sin(time * 6 + 1) * 0.05;
    span(g.rodM, hand, tip); span(g.line, tip, b);
    g.bob.position.copy(b);
    const k = (time * 0.8) % 1; g.ring.position.set(b.x, WATER + 0.02, b.z); g.ring.scale.setScalar(0.6 + k * 1.6); g.ring.material.opacity = 0.7 * (1 - k);
  }
  g.line.visible = g.rodM.visible = g.bob.visible = g.ring.visible = !!water;
  const carry = ACT.carrying(id);
  const key = carry ? `${carry.name}:${carry.game}` : '';
  if (key !== g.koiKey) {
    if (g.koi) g.koi.parent?.remove(g.koi);
    g.koi = null; g.koiKey = key;
    if (carry) { g.koi = buildKoi(carry.thing); g.koi.scale.setScalar(0.42); g.koi.position.set(0.6, 1.25, 0.1); g.koi.rotation.set(0.3, 0.9, -0.4); obj.add(g.koi); }
  }
  if (g.koi) g.koi.rotation.z = -0.4 + Math.sin(time * 3) * 0.12;
  if (o) {
    const news = ACT.caughtText(id);
    const html = o.base + (news ? `<br><b>${esc(news)}</b>` : carry ? `<br><small>${esc(carry.name)} · caught in ${esc(gameName(carry.game))}</small>` : '');
    if (html !== o.shownHtml) { o.tag.innerHTML = html; o.shownHtml = html; }
  }
}

// ---- a big catch card, savanna style: warm and toony, the koi as a spinning 3D toon model ----
const cardR = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
cardR.setPixelRatio(1); cardR.setSize(240, 170);
const cardScene = new T.Scene(), cardCam = new T.PerspectiveCamera(32, 240 / 170, 0.1, 50);
cardCam.position.set(0, 3.1, 2.7); cardCam.lookAt(0, -0.1, 0);
cardScene.add(new T.HemisphereLight(0xfff0dc, 0xd9a53e, 2.2));
const cardSun = new T.DirectionalLight(0xfff0cf, 2.2); cardSun.position.set(2, 4, 3); cardScene.add(cardSun);
let cardKoi = null, cardKey = '';
function buildKoi(thing) {
  const k = koiColors(thing), g = new T.Group();
  const body = new T.Mesh(new T.SphereGeometry(0.5, 24, 16), toon(k.body)); body.scale.set(0.8, 0.62, 1.9); g.add(body);
  [[k.spots[0], 0.18, 0.2, 0.45, 0.32], [k.spots[0], -0.12, 0.18, -0.25, 0.28], [k.spots[1], 0.2, 0.12, -0.55, 0.18], [k.spots[1], -0.22, 0.1, 0.15, 0.16]].forEach(([c, x, y, z, r]) => {
    const sp = new T.Mesh(new T.SphereGeometry(r, 12, 8), toon(c)); sp.scale.set(1, 0.5, 1.2); sp.position.set(x, y + 0.14, z); g.add(sp);
  });
  const tail = new T.Mesh(new T.ConeGeometry(0.32, 0.7, 10), toon(k.body)); tail.rotation.x = -Math.PI / 2; tail.scale.set(1, 1, 0.35); tail.position.z = -1.15; tail.name = 'tail'; g.add(tail);
  for (const s of [-1, 1]) { const fin = new T.Mesh(new T.ConeGeometry(0.16, 0.42, 8), toon(k.body)); fin.rotation.z = s * 1.9; fin.position.set(s * 0.42, -0.08, 0.3); g.add(fin); }
  const eye = new T.MeshBasicMaterial({ color: 0x2e1f10 });
  for (const s of [-1, 1]) { const e = new T.Mesh(new T.SphereGeometry(0.06, 8, 6), eye); e.position.set(s * 0.26, 0.12, 0.82); g.add(e); }
  return g;
}
mountCatchCard(session, {
  css: {
    card: 'background:linear-gradient(#fff6dc,#ffe8b0);border:3px solid #c98a3e;border-radius:22px;padding:14px 20px 16px;text-align:center;box-shadow:0 12px 30px rgba(74,52,24,.35);font-family:system-ui,sans-serif;color:#4a3418;min-width:260px',
    top: 'font:700 15px system-ui,sans-serif;color:#a8601f;margin-bottom:2px',
    art: 'display:block;margin:0 auto;width:240px;height:170px',
    title: 'font:800 28px system-ui,sans-serif;margin-top:2px',
    sub: 'font:600 15px system-ui,sans-serif;color:#8f6e4a;margin-top:2px',
  },
  art: { w: 240, h: 170, draw(c, thing, t) {
    const key = JSON.stringify(thing?.components?.['suikoi/koi'] ?? thing?.name ?? '');
    if (key !== cardKey) { if (cardKoi) cardScene.remove(cardKoi); cardKoi = buildKoi(thing); cardScene.add(cardKoi); cardKey = key; }
    cardKoi.rotation.y = t / 900; cardKoi.position.y = Math.sin(t / 300) * 0.08;
    const tl = cardKoi.getObjectByName('tail'); if (tl) tl.rotation.y = Math.sin(t / 120) * 0.35;
    cardR.render(cardScene, cardCam);
    const g2 = c.getContext('2d'); g2.clearRect(0, 0, 240, 170); g2.drawImage(cardR.domElement, 0, 0);
  } },
  words: ({ self, who, game, name, size }) => ({ top: self ? 'You caught it!' : `${who} caught it in ${game}`, title: name, sub: `${size}${size ? ' · ' : ''}from the pond` }),
});

window.portal = { session, panel, translations, made, fromWorld, toWorld };
