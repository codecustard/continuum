// Portal layer for the Custard savanna (a real studio scene, not a stand-in).
// The savanna already has a pond and a dock of its own. It reads the pond world record and
// decides where each place is in its own geography, then puts the pond's things there in its
// own toon style. Players from other engines show up as savanna custards.
//
// Facts (place + normalized position, catches, take-outs) go through PortalSession exactly as
// in the other views; everything you see is the savanna's own.

import { isCoreNoun } from '@continuum/world';
import { boot, mountPanel } from './ui.js';
import { ruleInterpreter, translateWorld, CATALOG_3D } from './interpret.js';

const ENGINE = 'custard-savanna';
const LOOK = { shape: 'custard', colors: ['#f8de8c', '#a8601f'], description: 'A toon custard pudding with a caramel cap and a leaf on top.' };

const S = await new Promise((ok) => (window.__savanna ? ok(window.__savanna) : (window.__onSavanna = ok)));
const { T, scene, camera, player, ground, inDock, POND, WATER, DECK } = S;
const session = await boot({ engine: ENGINE, look: LOOK, worldUrl: '../worlds/pond.world.json' });

// ---- the savanna's reading of the pond's places -------------------------------------------
// Each place is a rectangle in savanna meters, with the normalized axes mapped onto it.
// Dock: y=0 is the water end (east, toward the pond), y=1 the bank (west).
// Pond: around the savanna's pond; y=1 is the dock side (west).
// Path: west of the dock; y=0 meets the dock.
const REGIONS = {
  dock: { toXZ: (a) => [-3.3 - 6.5 * a.y, -6.2 + 2.4 * a.x], fromXZ: (x, z) => ({ x: (z + 6.2) / 2.4, y: (-3.3 - x) / 6.5 }) },
  pond: { toXZ: (a) => [16 - 22 * a.y, -18 + 22 * a.x], fromXZ: (x, z) => ({ x: (z + 18) / 22, y: (16 - x) / 22 }) },
  path: { toXZ: (a) => [-10 - 14 * a.y, -12 + 14 * a.x], fromXZ: (x, z) => ({ x: (z + 12) / 14, y: (-10 - x) / 14 }) },
};
const clamp01 = (v) => Math.min(1, Math.max(0, v));
function placeOf(x, z) {
  if (inDock(x, z)) return 'dock';
  if (Math.hypot((x - POND.x) * 0.85, z - POND.z) < 12.5) return 'pond';
  return 'path'; // the rest of the savanna reads as the pond world's path
}
function toWorld(place, at, lift = 0) {
  const r = REGIONS[place] ?? REGIONS.path;
  const [x, z] = r.toXZ(at);
  return new T.Vector3(x, ground(x, z) + lift, z);
}
function fromWorld(x, z) {
  const place = placeOf(x, z);
  const a = REGIONS[place].fromXZ(x, z);
  return { place, at: { x: +clamp01(a.x).toFixed(3), y: +clamp01(a.y).toFixed(3) } };
}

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

for (const place of session.world.body.places) {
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
      others.set(p.id, { obj, tag: tag(`${esc(p.handle)} <small>from ${esc(p.engine)}</small>`) });
    }
    others.get(p.id).target = toWorld(p.place, p.at);
  }
}
session.on('players', syncOthers);

// ---- panel, fishing, keeping ------------------------------------------------------------------
const toast = document.getElementById('toast');
let toastTimer = 0;
function say(t) { toast.textContent = t; toast.style.opacity = 1; clearTimeout(toastTimer); toastTimer = setTimeout(() => (toast.style.opacity = 0), 3500); }
const bobber = new T.Mesh(new T.SphereGeometry(0.12, 10, 8), toon('#e0502d'));
bobber.visible = false;
scene.add(bobber);
let fishT = -1;
const panel = mountPanel(session, document.getElementById('cx'), {
  engineLabel: 'Custard savanna',
  describePlayer: (p) => `a savanna custard here (in their game: ${p.look?.description ?? p.look?.shape ?? 'unknown'})`,
  onFishStart: () => new Promise((r) => { fishT = 0; setTimeout(r, 900); }),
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
  const f = fromWorld(player.position.x, player.position.z);
  if (f.place !== session.place) { session.place = f.place; panel.renderPlace(); }
  session.at = f.at;
  const key = `${f.place}:${f.at.x}:${f.at.y}`;
  const now = performance.now();
  if (key !== lastKey && now - lastSent > 100) { session.sendMove(); lastSent = now; lastKey = key; }
  place2D(myTag, player, 1.9);

  for (const o of others.values()) {
    if (o.target) o.obj.position.lerp(o.target, 0.15);
    place2D(o.tag, o.obj, 1.9);
  }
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

window.portal = { session, panel, translations, made, fromWorld, toWorld };
