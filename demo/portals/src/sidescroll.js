// Engine: "Pixel Hop", a side-scrolling platformer. A completely different kind of game from
// the cozy top-down plaza and the 3D savanna, reading the same world records.
//
// Its reading of a world: every place is a level you run through, along the place's own long way:
// a place whose exits run north–south (the dock: pond to the north, path to the south) is run
// south (left) to north (right), so normalized y is where you are along the level; otherwise west
// to east along x. The other axis is depth: not drawn; we send the room's path line (0.5) for it, so
// top-down and 3D games see us on the path, not stuck at the door we came in by (docs/mmo.md). The exits on that axis are the level's edges; the rest, and portals, are doors
// you enter with Up. Fishing is a timing minigame:
// the game decides whether you hook something, the world's table decides what it is.

import { boot, mountPanel, travel, MODE } from './ui.js';
import { mountCatchCard, koiColors, gameName } from './catch-card.js';
import { describeOutcome } from '@continuum/world';
import { trackActions } from './actions.js';
import { backdropOf } from './backdrop.js';

const ENGINE = 'pixel-hop';
const LOOK = { shape: 'knight', colors: ['#ff5d73', '#2b2d42'], description: 'A tiny pixel knight with a red cape and a big helmet.' };

const session = await boot({ engine: ENGINE, look: LOOK });
const ACT = trackActions(session);
const panel = mountPanel(session, document.querySelector('#panel'), {
  engineLabel: 'Pixel Hop (side-scroller)',
  describePlayer: (p) => `a pixel sprite here (in their game: ${p.look?.description ?? p.look?.shape ?? 'unknown'})`,
  fishInGame: 'Fish in the game: stand by the water, press F, then F again in the green.',
});

// ---- screen ----------------------------------------------------------------------------------
// Low-res world, scaled up with no smoothing. 320×180 on a wide screen; on a tall one (?pitch)
// a narrower, taller view: more sky, same floor height from the bottom.
const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');
const LW = canvas.width >= canvas.height ? 320 : 150;
const LH = Math.round(LW * canvas.height / canvas.width);
const lo = document.createElement('canvas');
lo.width = LW; lo.height = LH;
const g = lo.getContext('2d');
const SCALE = canvas.width / LW;
const FLOOR = LH - 38;
const STAGE = { small: 320, medium: 520, large: 800 };
const sw = () => STAGE[session.currentPlace.size] ?? 520;

const C = { sky1: '#6ec3ff', sky2: '#c4ecff', hill: '#55b36b', hill2: '#3f9a57', dirt: '#a8683a', dirt2: '#8a5129', grass: '#7ed957', water: '#3a86ff', water2: '#8ecbff', wood: '#b9794a', wood2: '#7d4b2a', ink: '#1d1d2b', white: '#fff8e7' };

const px = (x) => Math.round(x);
// Which way a place runs: 'y' when its exits go north/south and none go east/west.
const axisOf = (place) => { const d = (place.exits ?? []).map((e) => e.dir); return d.some((x) => x === 'n' || x === 's') && !d.some((x) => x === 'e' || x === 'w') ? 'y' : 'x'; };
const EDGES = { x: { left: 'w', right: 'e' }, y: { left: 's', right: 'n' } };
// Normalized position -> 0..1 along the level, and back.
const PATH_LINE = 0.5; // depth we send: the room's path line
const along = (at, axis) => axis === 'y' ? 1 - (at?.y ?? 0.5) : (at?.x ?? 0.5);
const depth = (at, axis) => axis === 'y' ? (at?.x ?? 0.5) : (at?.y ?? 0.5);
function rect(x, y, w, h, c) { g.fillStyle = c; g.fillRect(px(x), px(y), w, h); }

// ---- the level, built from the current place ---------------------------------------------------
let level = null;
function buildLevel() {
  const place = session.currentPlace;
  const W = sw();
  const items = [];
  const doors = [];
  const pools = [];
  const axis = axisOf(place);
  for (const t of place.things ?? []) {
    const n = t.count ?? 1;
    for (let i = 0; i < n; i++) {
      const jitter = n > 1 ? ((i * 37) % 11 - 5) / 60 + (i - (n - 1) / 2) * 0.07 : 0;
      const x = Math.min(0.97, Math.max(0.03, along(t.at, axis) + jitter)) * W;
      const kind = t.is.includes('/') ? t.like ?? 'item' : t.is;
      if (kind === 'water') pools.push({ x, w: /\b(spring|small|puddle)\b/i.test(t.description) ? 36 : place.size === 'small' ? 120 : 200, t });
      else items.push({ x, kind, t, i });
    }
  }
  for (const e of place.exits ?? []) {
    if (e.dir === EDGES[axis].left || e.dir === EDGES[axis].right) continue; // the level's edges
    const x = { n: 0.22, w: 0.22, up: 0.22, in: 0.22, s: 0.78, e: 0.78, down: 0.78, out: 0.78 }[e.dir] ?? 0.5;
    doors.push({ x: x * W, exit: e, label: session.placeById(e.to.split(':').pop())?.name ?? (e.to.includes(':') ? 'the woods' : e.to) });
  }
  for (const d of session.world.body.doors.filter((d) => d.place === place.id && d.link)) {
    doors.push({ x: along(d.at, axis) * W, portal: d, label: d.link.description ?? d.link.world });
  }
  // A dock or pier runs from the land to just past the water's edge, centred on where it stands
  // (the same stretch of the place the top-down and 3D views give it), so whoever stands past its
  // end is out over the water in every game.
  for (const it of items) {
    const pool = it.kind === 'structure' && /\b(dock|pier|jetty|boardwalk)\b/i.test(`${it.t.name ?? ''} ${it.t.description ?? ''}`) ? pools[0] : null;
    if (!pool) continue;
    const toward = pool.x > it.x ? 1 : -1;
    const end = pool.x - toward * (pool.w / 2); // ends right at the water's edge
    const start = Math.min(W, Math.max(0, 2 * it.x - end));
    it.from = Math.min(start, end); it.to = Math.max(start, end);
  }
  const bd = backdropOf(place, session.world);
  level = { W, items, doors, pools, place, axis, setting: bd.stage, details: bd.details, night: bd.night };
}

// ---- player ---------------------------------------------------------------------------------------
const me = { x: 0, y: FLOOR, vy: 0, face: 1, run: 0, onGround: true };
function placeMe() { me.x = along(session.at, level.axis) * sw(); me.y = FLOOR; me.vy = 0; }
buildLevel();
placeMe();
session.on('place', () => { buildLevel(); placeMe(); });

const keys = new Set();
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
  if (!keys.has(k)) pressed(k);
  keys.add(k);
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

// ---- fishing minigame ---------------------------------------------------------------------------------
let minigame = null; // { t0, zone: [a, b] }
let popup = null; // { text, until }
function nearWater() {
  const p = level.pools.find((p) => Math.abs(me.x - p.x) < p.w / 2 + 14);
  return p && session.fishable() ? p : null;
}
async function pressed(k) {
  if (k === 'f') {
    if (!minigame && nearWater()) {
      const a = 0.25 + Math.random() * 0.45;
      minigame = { t0: performance.now(), zone: [a, a + 0.18] };
      ACT.cast(session.fishable()); // the others see you cast
    } else if (minigame) {
      const v = markerAt(performance.now());
      const hit = v >= minigame.zone[0] && v <= minigame.zone[1];
      minigame = null;
      if (!hit) { popup = { text: 'It got away!', until: performance.now() + 1800 }; ACT.reel(); return; }
      popup = { text: 'Hooked!', until: performance.now() + 4000 };
      try {
        const o = await session.fish(window.__fishSeed ?? ''); // the relay picks the seed; the pond's table decides (recordings may fix one)
        popup = { text: o.nothing ? 'Nothing...' : `${describeOutcome(o)}!`, until: performance.now() + 3500, catch: !o.nothing };
        panel.showCatch(o);
      } catch (e) { popup = { text: e.message, until: performance.now() + 2500 }; }
    }
  } else if (k === 'k') panel.keepPending();
  else if (k === 'arrowup' || k === 'w') {
    const d = level.doors.find((d) => Math.abs(d.x - me.x) < 14);
    if (d?.portal) { session.close(); travel(d.portal.link); }
    else if (d?.exit) session.go(d.exit);
  } else if ((k === ' ' || k === 'z') && me.onGround) { me.vy = -230; me.onGround = false; ACT.jump(); }
}
const markerAt = (t) => (Math.sin((t - (minigame?.t0 ?? 0)) / 260) + 1) / 2;

// ---- loop ---------------------------------------------------------------------------------------------
let lastSent = 0;
function step(dt) {
  const left = keys.has('arrowleft') || keys.has('a');
  const right = keys.has('arrowright') || keys.has('d');
  const vx = (right ? 1 : 0) - (left ? 1 : 0);
  if (vx && !minigame) { me.x += vx * 95 * dt; me.face = vx; me.run += dt * 10; } else me.run = 0;
  me.vy += 700 * dt;
  me.y += me.vy * dt;
  if (me.y >= FLOOR) { me.y = FLOOR; me.vy = 0; me.onGround = true; }
  // Level edges are the west/east exits.
  if (me.x < 0 || me.x > level.W) {
    const dir = me.x < 0 ? EDGES[level.axis].left : EDGES[level.axis].right;
    const exit = level.place.exits?.find((e) => e.dir === dir);
    me.x = Math.min(level.W, Math.max(0, me.x));
    if (exit) { session.go(exit); return; }
  }
  const a = +(me.x / level.W).toFixed(3);
  if (a !== +along(session.at, level.axis).toFixed(3) && performance.now() - lastSent > 100) {
    session.at = level.axis === 'y' ? { x: PATH_LINE, y: +(1 - a).toFixed(3) } : { x: a, y: PATH_LINE };
    session.sendMove(); lastSent = performance.now();
  }
}

// Remote players are drawn where the facts say, smoothed for display.
const shown = new Map();
const bubbles = new Map(); // id -> { text, until }
session.on('said', (s) => bubbles.set(s.self ? 'me' : s.id, { text: s.text, until: performance.now() + 4500 }));

// The backdrop follows what the place says it is (meaning() in packages/world, via backdrop.js): sky and hills outdoors (stars at
// night), rock walls underground, plaster and beams indoors, blue depths underwater.
const BACK = {
  underground: { top: '#1c1714', bottom: '#3b2f28', rock: '#4a3c33', rock2: '#2e2520', floor: '#5a4a3f', floor2: '#463931', edge: '#6e5d50' },
  indoors: { top: '#e8d5b5', bottom: '#d6bf98', beam: '#8a5a34', floor: '#b9794a', floor2: '#9a5f36', edge: '#7d4b2a' },
  underwater: { top: '#0b4f8a', bottom: '#1d7fc4', floor: '#e3c98f', floor2: '#cdb177', edge: '#f2dca6' },
  space: { top: '#05070f', bottom: '#141c33', floor: '#2b3546', floor2: '#3a4558', edge: '#5b6578' },
};
function drawBackground(camX, t) {
  const st = level.setting;
  if (st === 'underground') {
    const b = BACK.underground;
    const grd = g.createLinearGradient(0, 0, 0, FLOOR); grd.addColorStop(0, b.top); grd.addColorStop(1, b.bottom);
    g.fillStyle = grd; g.fillRect(0, 0, LW, LH);
    // rock blocks in the wall (parallax 0.5) and stalactites from the ceiling
    for (let i = -1; i < 14; i++) {
      const bx = i * 40 - (camX * 0.5) % 40;
      for (let r = 0; r < 4; r++) rect(bx + (r % 2) * 20, 20 + r * 22 + ((i * 7 + r * 3) % 5), 18 + ((i + r) % 3) * 4, 10, (i + r) % 3 ? b.rock : b.rock2);
      rect(bx + 10, 0, 6, 8 + ((i * 13) % 9), b.rock2); rect(bx + 12, 0, 2, 13 + ((i * 13) % 9), b.rock2);
    }
    // lanterns on the wall when the place mentions them but has none as things
    if (level.details.lanterns && !level.items.some((it) => it.kind === 'light')) for (let i = -1; i < 8; i++) {
      const lx = i * 80 + 40 - (camX * 0.8) % 80, ly = FLOOR - 46, f = Math.sin(t / 250 + i) * 0.04;
      g.fillStyle = `rgba(255,190,90,${0.18 + f})`; g.beginPath(); g.arc(px(lx), ly, 18, 0, Math.PI * 2); g.fill();
      rect(lx - 1, ly - 9, 2, 4, '#2e2520'); rect(lx - 3, ly - 5, 6, 7, '#ffb347'); rect(lx - 3, ly - 5, 6, 1, '#7d4b2a');
    }
    if (level.details.crystals) for (let i = 0; i < 24; i++) {
      const cx = ((i * 53 - camX * 0.5) % (LW + 20) + LW + 20) % (LW + 20) - 10, cy = 14 + (i * 37) % (FLOOR - 40);
      const on = Math.sin(t / 300 + i * 1.7) > 0.4;
      rect(cx, cy, 2, 2, on ? '#e6fcff' : '#7fd3e6');
    }
    if (level.details.water) for (let i = 0; i < 3; i++) {
      const dx = ((i * 157 + 60 - camX) % (LW + 40) + LW + 40) % (LW + 40) - 20, k = ((t / 1400 + i * 0.37) % 1);
      rect(dx, 10 + k * (FLOOR - 14), 1, 3, '#8ecbff');
    }
    return;
  }
  if (st === 'indoors') {
    const b = BACK.indoors;
    const grd = g.createLinearGradient(0, 0, 0, FLOOR); grd.addColorStop(0, b.top); grd.addColorStop(1, b.bottom);
    g.fillStyle = grd; g.fillRect(0, 0, LW, LH);
    for (let i = -1; i < 8; i++) {
      const bx = i * 90 - (camX * 0.8) % 90;
      rect(bx, 0, 8, FLOOR, b.beam); // posts
      if (i % 2) { rect(bx + 34, 40, 24, 30, level.night ? '#1b2a4a' : '#9fd3ff'); rect(bx + 45, 40, 2, 30, b.beam); rect(bx + 34, 54, 24, 2, b.beam); } // windows
    }
    rect(0, 12, LW, 6, b.beam); rect(0, FLOOR - 16, LW, 2, b.beam); // ceiling beam, wainscot
    return;
  }
  if (st === 'space') { // a deck under open space: stars and a far planet
    const b = BACK.space;
    const grd = g.createLinearGradient(0, 0, 0, FLOOR); grd.addColorStop(0, b.top); grd.addColorStop(1, b.bottom);
    g.fillStyle = grd; g.fillRect(0, 0, LW, LH);
    for (let i = 0; i < 70; i++) rect(((i * 61 - camX * 0.05) % LW + LW) % LW, (i * 29) % (FLOOR - 20), 1, 1, i % 6 ? '#cfd8ff' : '#fff');
    g.fillStyle = '#3b4a7a'; g.beginPath(); g.arc(px(LW - 60 - (camX * 0.02) % 40), 40, 18, 0, Math.PI * 2); g.fill();
    return;
  }
  if (st === 'underwater') {
    const b = BACK.underwater;
    const grd = g.createLinearGradient(0, 0, 0, FLOOR); grd.addColorStop(0, b.top); grd.addColorStop(1, b.bottom);
    g.fillStyle = grd; g.fillRect(0, 0, LW, LH);
    for (let i = 0; i < 12; i++) { const k = ((t / 2600 + i * 0.29) % 1); rect(((i * 71 - camX * 0.3) % LW + LW) % LW, FLOOR - k * FLOOR, 2, 2, 'rgba(255,255,255,.6)'); }
    return;
  }
  const night = level.night;
  const grd = g.createLinearGradient(0, 0, 0, LH);
  grd.addColorStop(0, night ? '#0f1a3a' : C.sky1); grd.addColorStop(1, night ? '#2a3c6e' : C.sky2);
  g.fillStyle = grd; g.fillRect(0, 0, LW, LH);
  if (night) {
    for (let i = 0; i < 40; i++) rect(((i * 61 - camX * 0.1) % LW + LW) % LW, (i * 29) % (FLOOR - 50), 1, 1, i % 5 ? '#cfd8ff' : '#fff');
    rect(LW - 46, 18, 14, 14, '#f4f1d0');
  } else {
    // clouds (parallax 0.2)
    for (let i = 0; i < 6; i++) {
      const cx = ((i * 97 - camX * 0.2 + t * 0.004) % (LW + 80) + LW + 80) % (LW + 80) - 40;
      const cy = 18 + (i % 3) * 14 + (LH > LW ? (i % 2) * (LH - 180) * 0.4 : 0);
      rect(cx, cy, 30, 6, C.white); rect(cx + 6, cy - 5, 18, 6, C.white);
    }
    if (LH > LW) { rect(LW - 46, 22, 16, 16, '#ffe066'); rect(LW - 48, 26, 20, 8, '#ffe066'); rect(LW - 42, 20, 8, 20, '#ffe066'); }
  }
  // hills (parallax 0.5)
  for (let i = -1; i < 8; i++) {
    const hx = i * 70 - (camX * 0.5) % 70;
    g.fillStyle = night ? (i % 2 ? '#24465a' : '#1c3a4c') : i % 2 ? C.hill : C.hill2;
    g.beginPath(); g.moveTo(hx - 10, FLOOR); g.lineTo(hx + 35, FLOOR - 40 - (i % 3) * 8); g.lineTo(hx + 80, FLOOR); g.fill();
  }
}

// The floor: dirt and grass outdoors, rock (and rails, if the place has them) underground,
// planks indoors, sand underwater.
function drawFloor(camX) {
  const b = BACK[level.setting];
  rect(0, FLOOR, LW, LH - FLOOR, b ? b.floor : C.dirt);
  for (let x = -(camX % 8); x < LW; x += 8) rect(x, FLOOR + 6 + ((x + camX) % 16 ? 0 : 3), 3, 2, b ? b.floor2 : C.dirt2);
  rect(0, FLOOR, LW, 3, b ? b.edge : level.night ? '#3f8a5a' : C.grass);
  if (level.setting === 'indoors') for (let x = -(camX % 24); x < LW; x += 24) rect(x, FLOOR + 3, 1, LH - FLOOR, b.floor2);
  if (level.details.rails && level.setting !== 'underwater') {
    for (let x = -(camX % 12); x < LW; x += 12) rect(x, FLOOR - 1, 6, 2, '#5c3d24'); // ties
    rect(0, FLOOR - 3, LW, 2, '#9aa3ad'); // the rail
  }
}

function drawThing(it, camX, t) {
  const x = it.x - camX;
  if ((it.to === undefined ? x : it.to - camX) < -40 || (it.from === undefined ? x : it.from - camX) > LW + 40) return;
  const y = FLOOR;
  switch (it.kind) {
    case 'plant':
      if (/lily/i.test(it.t.name ?? it.t.description)) { rect(x - 4, y + 4, 9, 2, '#4caf50'); return; }
      rect(x - 2, y - 22, 4, 22, C.wood2);
      g.fillStyle = /maple|red|orange/i.test(`${it.t.name} ${it.t.description}`) ? '#e85d2a' : /acacia|golden/i.test(`${it.t.name} ${it.t.description}`) ? '#f0b429' : '#2f9e44';
      g.beginPath(); g.arc(px(x), y - 28, 11, 0, Math.PI * 2); g.fill();
      return;
    case 'rock': rect(x - 7, y - 8, 14, 8, '#8d99ae'); rect(x - 5, y - 10, 9, 2, '#adb5bd'); return;
    case 'seat': rect(x - 8, y - 6, 16, 2, C.wood); rect(x - 7, y - 4, 2, 4, C.wood2); rect(x + 5, y - 4, 2, 4, C.wood2); return;
    case 'sign': rect(x - 1, y - 14, 2, 14, C.wood2); rect(x - 7, y - 18, 14, 8, '#f1e3c4'); rect(x - 5, y - 15, 10, 1, C.ink); return;
    case 'npc': sprite(x, y, ['#adb5bd', '#f0c040'], 0, 1); return;
    case 'structure': {
      if (it.from !== undefined) { // a dock: planks from the shore out over the water, posts down into it
        const a = it.from - camX - 6, w = it.to - it.from + 12;
        rect(a, y - 6, w, 4, C.wood); rect(a, y - 2, w, 1, C.wood2);
        for (let k = 2; k < w - 1; k += 14) rect(a + k, y - 2, 2, 14, C.wood2);
        return;
      }
      rect(x - 30, y - 6, 60, 4, C.wood); for (let k = -28; k < 30; k += 12) rect(x + k, y - 2, 2, 8, C.wood2); return;
    }
    case 'creature': {
      const p = level.pools.find((p) => Math.abs(p.x - it.x) < p.w);
      if (p) { // a fish leaping out of the water every few seconds
        const ph = ((t / 1000 + it.i * 0.7) % 3) / 3;
        if (ph < 0.35) { const k = ph / 0.35; rect(p.x - camX - 20 + it.i * 9 + k * 16, y + 4 - Math.sin(k * Math.PI) * 18, 5, 3, ['#ff8c42', '#fff', '#ffd43b'][it.i % 3]); }
        return;
      }
      rect(x - 6, y - 6, 12, 6, '#c96f3b'); rect(x + 5, y - 9, 4, 4, '#c96f3b'); return;
    }
    case 'light': {
      const bob = Math.sin(t / 400 + it.i) * 2;
      const dark = level.setting === 'underground' || level.night;
      g.fillStyle = dark ? 'rgba(255,190,90,0.22)' : 'rgba(255,190,90,0.35)'; g.beginPath(); g.arc(px(x), px(y - 10 + bob), dark ? 22 : 8, 0, Math.PI * 2); g.fill();
      rect(x - 3, y - 13 + bob, 6, 6, '#ffb347'); return;
    }
    case 'container': rect(x - 6, y - 8, 12, 8, C.wood); rect(x - 6, y - 5, 12, 1, C.wood2); return;
    case 'ground': case 'path': return;
    default: rect(x - 3, y - 6, 6, 6, '#ced4da');
  }
}

// A tiny pixel character: helmet, body, cape. colors[0] cape/body, colors[1] helmet.
function sprite(x, y, colors, run, face) {
  const leg = Math.floor(run) % 2;
  const a = colors?.[0] ?? '#ff5d73', b = colors?.[1] ?? '#2b2d42';
  rect(x - 4, y - 16, 8, 7, b); // helmet
  rect(x + (face > 0 ? 0 : -3), y - 13, 3, 2, C.white); // visor
  rect(x - 4, y - 9, 8, 6, a); // body
  rect(x - (face > 0 ? 6 : -4), y - 9, 2, 6, a); // cape
  rect(x - 3, y - 3, 2, 3 - leg, C.ink); rect(x + 1, y - 3, 2, 2 + leg, C.ink); // legs
}

// Standing out in the water, past the dock's end (the top-down and 3D views show players there too):
// sink a little and draw the water over the feet.
function inWater(x) {
  if (!level.pools.some((p) => Math.abs(x - p.x) < p.w / 2)) return false;
  return !level.items.some((it) => it.from !== undefined && x >= it.from - 4 && x <= it.to + 4);
}
function wade(x, camX, t) {
  rect(x - camX - 7, FLOOR - 1, 14, 3, C.water);
  rect(x - camX - 5 + ((t / 150) % 4), FLOOR - 1, 3, 1, C.water2);
}

// A fishing rod and line, cast toward the way you face; the bobber bobs.
function rod(x, y, face, t) {
  const tipX = x + face * 10, tipY = y - 18, bx = x + face * 34, by = FLOOR + 6 + Math.round(Math.sin(t / 140));
  g.strokeStyle = C.wood2; g.lineWidth = 1; g.beginPath(); g.moveTo(px(x + face * 3), px(y - 8)); g.lineTo(px(tipX), px(tipY)); g.stroke();
  g.strokeStyle = '#1d1d2b'; g.beginPath(); g.moveTo(px(tipX), px(tipY)); g.lineTo(px(bx), px(by)); g.stroke();
  rect(bx - 1, by - 1, 3, 3, '#e03131');
}
// A caught koi held over the head, as pixels.
function pixelKoi(x, y, thing, t) {
  const k = koiColors(thing), bob = Math.floor(t / 300) % 2;
  rect(x - 6, y + bob, 10, 4, k.body); rect(x - 8, y - 1 + bob, 2, 6, k.body); rect(x + 4, y + 1 + bob, 2, 2, k.body);
  rect(x - 3, y + bob, 3, 2, k.spots[0]); rect(x + 1, y + 2 + bob, 2, 2, k.spots[1]);
}

function hiLabel(text, x, y, color = '#1d1d2b', bg = 'rgba(255,248,231,.9)') {
  ctx.font = 'bold 13px ui-monospace, Menlo, monospace';
  const w = ctx.measureText(text).width + 8;
  ctx.fillStyle = bg; ctx.fillRect(x - w / 2, y - 13, w, 17);
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.fillText(text, x, y);
}

function draw(t) {
  const camX = Math.min(Math.max(0, me.x - LW / 2), Math.max(0, level.W - LW));
  drawBackground(camX, t);
  drawFloor(camX);
  for (const p of level.pools) {
    const x = p.x - camX - p.w / 2;
    rect(x, FLOOR, p.w, 16, C.water);
    for (let k = 0; k < p.w; k += 10) rect(x + k + ((t / 120) % 10), FLOOR + 2, 4, 1, C.water2);
  }
  for (const it of level.items) if (it.kind !== 'creature') drawThing(it, camX, t);
  for (const it of level.items) if (it.kind === 'creature') drawThing(it, camX, t);
  for (const d of level.doors) {
    const x = d.x - camX;
    if (d.portal) {
      for (let k = 0; k < 3; k++) { g.strokeStyle = ['#b388ff', '#7c4dff', '#e1bee7'][k]; g.beginPath(); g.arc(px(x), FLOOR - 14, 10 - k * 3, t / 300 + k, t / 300 + k + 4.5); g.stroke(); }
    } else if (level.setting === 'underground') { rect(x - 9, FLOOR - 24, 18, 24, '#7d4b2a'); rect(x - 7, FLOOR - 22, 14, 22, '#0c0a09'); } // a timbered opening
    else if (level.setting === 'indoors') { rect(x - 8, FLOOR - 24, 16, 24, '#7d4b2a'); rect(x - 6, FLOOR - 22, 12, 22, '#a8683a'); rect(x + 3, FLOOR - 12, 2, 2, '#ffd43b'); } // a door
    else { rect(x - 7, FLOOR - 20, 14, 20, '#2f9e44'); rect(x - 9, FLOOR - 22, 18, 4, '#40c057'); }
  }
  // others
  for (const p of session.players.values()) {
    if (p.place !== session.place || !p.at) continue;
    const s = shown.get(p.id) ?? { x: along(p.at, level.axis) * level.W, run: 0, face: 1 };
    const tx = along(p.at, level.axis) * level.W;
    const dx = tx - s.x;
    s.x += dx * 0.2; s.run = Math.abs(dx) > 0.5 ? s.run + 0.4 : 0; if (Math.abs(dx) > 0.5) s.face = Math.sign(dx);
    shown.set(p.id, s);
    const sy = FLOOR - Math.round((0.5 - depth(p.at, level.axis)) * 8) - Math.round(ACT.lift(p.id) * 26) + (inWater(s.x) ? 3 : 0);
    sprite(s.x - camX, sy, p.look?.colors, s.run, s.face);
    if (ACT.casting(p.id)) rod(s.x - camX, sy, s.face, t);
    if (ACT.carrying(p.id)) pixelKoi(s.x - camX, sy - 22, ACT.carrying(p.id).thing, t);
    if (inWater(s.x) && !ACT.lift(p.id)) wade(s.x, camX, t);
  }
  const meWet = inWater(me.x) && me.onGround;
  sprite(me.x - camX, me.y + (meWet ? 3 : 0), LOOK.colors, me.run, me.face);
  if (meWet) wade(me.x, camX, t);
  if (minigame) rod(me.x - camX, me.y, me.face, t);
  if (ACT.carrying('me')) pixelKoi(me.x - camX, me.y - 22, ACT.carrying('me').thing, t);
  // minigame bar
  if (minigame) {
    const bx = me.x - camX - 30, by = me.y - 34;
    rect(bx - 1, by - 1, 62, 8, C.ink); rect(bx, by, 60, 6, '#e9ecef');
    rect(bx + minigame.zone[0] * 60, by, (minigame.zone[1] - minigame.zone[0]) * 60, 6, '#51cf66');
    rect(bx + markerAt(t) * 60 - 1, by - 2, 2, 10, '#e03131');
  }

  // scale up, then crisp hi-res text on top
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(lo, 0, 0, canvas.width, canvas.height);
  const S = SCALE;
  hiLabel(level.place.name, canvas.width / 2, 24, '#fff', 'rgba(29,29,43,.75)');
  for (const d of level.doors) hiLabel(d.portal ? `✦ ${d.label}  [↑]` : `${d.label}  [↑]`, (d.x - camX) * S, (FLOOR - 26) * S, d.portal ? '#5f3dc4' : '#1d1d2b');
  const edge = (dir) => level.place.exits?.find((e) => e.dir === dir);
  const L = edge(EDGES[level.axis].left), R = edge(EDGES[level.axis].right);
  if (L && camX < 4) hiLabel(`← ${session.placeById(L.to.split(':').pop())?.name ?? 'the woods'}`, 70, (FLOOR - 50) * S);
  if (R && camX > level.W - LW - 4) hiLabel(`${session.placeById(R.to.split(':').pop())?.name ?? '…'} →`, canvas.width - 70, (FLOOR - 50) * S);
  // Name tags: stack the ones that would overlap (players standing together).
  const tags = [{ x: me.x, text: `${session.handle} (you)`, color: '#c92a2a', id: 'me', y: me.y }];
  for (const p of session.players.values()) {
    if (p.place !== session.place || !p.at) continue;
    const s = shown.get(p.id); if (!s) continue;
    tags.push({ x: s.x, text: `${p.handle} · ${gameName(p.engine)}`, color: '#495057', id: p.id, y: FLOOR });
  }
  tags.sort((a, b) => a.x - b.x);
  let prevX = -1e9, lift = 0;
  for (const tg of tags) {
    lift = tg.x - prevX < 40 ? lift + 1 : 0; prevX = tg.x;
    const y = (tg.y - 20) * S - lift * 18;
    hiLabel(tg.text, (tg.x - camX) * S, y, tg.color);
    const b = bubbles.get(tg.id), news = ACT.caughtText(tg.id), carry = ACT.carrying(tg.id);
    if (b && b.until > t && tg.id !== 'me') hiLabel(b.text, (tg.x - camX) * S, y - 18, '#1d1d2b', '#fff');
    else if (news) hiLabel(news, (tg.x - camX) * S, y - 18, '#1d1d2b', '#fff3bf');
    else if (carry && !(tg.id === 'me' && popup && popup.until > t)) hiLabel(`${carry.name} · caught in ${gameName(carry.game)}`, (tg.x - camX) * S, y - 36, '#2b8a3e');
  }
  const mb = bubbles.get('me'); if (mb && mb.until > t) hiLabel(mb.text, (me.x - camX) * S, (me.y - 32) * S, '#1d1d2b', '#fff');
  if (popup && popup.until > t) hiLabel(popup.text, (me.x - camX) * S, (me.y - 46) * S, popup.catch ? '#2b8a3e' : '#1d1d2b', '#fff3bf');
  if (minigame) hiLabel('F when the red line is in the green!', canvas.width / 2, canvas.height - 16);
  else if (nearWater()) hiLabel('F to fish · K to keep a catch', canvas.width / 2, canvas.height - 16);
}

let last = performance.now();
let frames = 0;
function frame(t) {
  const dt = Math.min(0.05, (t - last) / 1000);
  last = t;
  step(dt);
  draw(t);
  frames++;
  window.__frames = frames;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
// ---- a big catch card, Pixel Hop style: chunky pixel frame, the koi as a pixel sprite ----
mountCatchCard(session, {
  css: {
    card: 'background:#fff8e7;border:6px solid #1d1d2b;box-shadow:6px 6px 0 #1d1d2b;padding:14px 18px 16px;text-align:center;font-family:ui-monospace,Menlo,monospace;color:#1d1d2b;min-width:250px;image-rendering:pixelated',
    top: 'font:800 15px ui-monospace,Menlo,monospace;color:#c92a2a;letter-spacing:1px;text-transform:uppercase;margin-bottom:8px',
    art: 'display:block;margin:0 auto;width:224px;height:128px;image-rendering:pixelated;background:#3a86ff;border:4px solid #1d1d2b',
    title: 'font:800 24px ui-monospace,Menlo,monospace;text-transform:uppercase;margin-top:10px',
    sub: 'font:700 15px ui-monospace,Menlo,monospace;color:#5f3dc4;margin-top:4px',
  },
  art: { w: 28, h: 16, draw(c, thing, t) {
    const q = c.getContext('2d'), k = koiColors(thing), r = (x, y, w, h, col) => { q.fillStyle = col; q.fillRect(x, y, w, h); };
    r(0, 0, 28, 16, '#3a86ff'); for (let i = 0; i < 28; i += 6) r((i + Math.floor(t / 120)) % 28, 2 + (i % 3) * 5, 3, 1, '#8ecbff');
    const y = 5 + (Math.floor(t / 300) % 2), tail = Math.floor(t / 180) % 2;
    r(4, y + 1 + tail, 3, 4 - tail * 2, k.body); r(2, y + tail * 2, 2, 6 - tail * 4, k.body); // tail
    r(7, y, 14, 6, k.body); r(9, y - 1, 10, 8, k.body); r(21, y + 1, 3, 4, k.body); // body + head
    r(10, y - 1, 4, 3, k.spots[0]); r(15, y + 3, 4, 3, k.spots[0]); r(19, y, 2, 2, k.spots[1]); r(12, y + 4, 2, 2, k.spots[1]);
    r(22, y + 2, 1, 1, '#1d1d2b'); r(13, y + 7, 4, 1, k.body); // eye, fin
  } },
  words: ({ self, who, game, name, size }) => ({ top: self ? '★ New catch! ★' : `${who} caught it in ${game}!`, title: name, sub: size ? `${size} · from the pond` : 'from the pond' }),
});

window.portal = { session, panel, me, fps: () => frames, game: () => ({ minigame: !!minigame, inZone: !!minigame && markerAt(performance.now()) >= minigame.zone[0] + 0.02 && markerAt(performance.now()) <= minigame.zone[1] - 0.02, popup: popup?.text ?? null }) };
