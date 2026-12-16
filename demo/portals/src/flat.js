// Engine: "Cozy Island", a top-down social game (think a cozy hangout game). Draws the world
// record its own way: pastel colors, soft round shapes, everyone a little bean with a hat, chat
// bubbles over heads, wave with E. It ignores the world's palette hints and uses its own look.
// It happens to know Suikoi's words (koi, lanterns) natively.

import { boot, mountPanel, MODE } from './ui.js';
import { mountCatchCard, koiColors, gameName } from './catch-card.js';
import { trackActions } from './actions.js';
import { backdropOf } from './backdrop.js';
import { meaning } from '@continuum/world';

const ENGINE = 'cozy-island';
const LOOK = { shape: 'bean', colors: ['#7bd3ea', '#ff8fab'], description: 'A round little bean with a pink hat.' };

const session = await boot({ engine: ENGINE, look: LOOK });
const ACT = trackActions(session);
const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');
const W = canvas.width;
const H = canvas.height;
// Cozy Island's own palette (world hints are optional; this game keeps its look).
const [INK_WATER, PAPER, RED, AMBER, LEAF] = ['#8fd3fe', '#cdeebd', '#ff8fab', '#ffd166', '#74c69d'];

let fishingUntil = 0;
const panel = mountPanel(session, document.querySelector('#panel'), {
  engineLabel: 'Cozy Island (top-down)',
  describePlayer: (p) => (p.engine === ENGINE ? 'a bean' : `a bean here (in their game: ${p.look?.description ?? p.look?.shape ?? 'unknown'})`),
  onFishStart: () => new Promise((r) => { fishingUntil = performance.now() + 700; ACT.cast(session.fishable()); setTimeout(r, 700); }),
});

// ---- input: click to walk, WASD/arrows -------------------------------------------
let target = null;
const keys = new Set();
canvas.addEventListener('click', (e) => {
  const r = canvas.getBoundingClientRect();
  target = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
});
addEventListener('keydown', (e) => { if (e.target.tagName !== 'INPUT') keys.add(e.key.toLowerCase()); });
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

let lastSent = 0;
let moved = false;
function step(dt) {
  const speed = 0.35 * dt;
  let { x, y } = session.at;
  const dx = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
  const dy = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
  if (dx || dy) { x += dx * speed; y += dy * speed; target = null; moved = true; }
  else if (target) {
    const vx = target.x - x, vy = target.y - y, d = Math.hypot(vx, vy);
    if (d < 0.01) target = null;
    else { x += (vx / d) * Math.min(speed, d); y += (vy / d) * Math.min(speed, d); moved = true; }
  }
  if (moved) {
    session.at = { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) };
    const exit = session.exitAt();
    if (exit) { target = null; session.go(exit); moved = false; return; }
    const now = performance.now();
    if (now - lastSent > 100) { session.sendMove(); lastSent = now; moved = false; }
  }
}

// ---- drawing ----------------------------------------------------------------------
const px = (at) => [(at?.x ?? 0.5) * W, (at?.y ?? 0.5) * H]; // `at` is optional in a world: no position means the middle
const scatter = (t, i) => {
  // Deterministic spread for things with count > 1 (presentation only).
  const a = i * 2.399 + t.id.length;
  const r = 0.03 + 0.025 * Math.sqrt(i);
  return { x: (t.at?.x ?? 0.5) + Math.cos(a) * r * 1.3, y: (t.at?.y ?? 0.5) + Math.sin(a) * r };
};

function ink(fn) { ctx.save(); ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(70,60,90,.28)'; fn(); ctx.restore(); }

const DRAW = {
  water(t) {
    const [x, y] = px(t.at ?? { x: 0.5, y: 0.5 });
    const small = /\b(spring|puddle|small|tiny|well)\b/i.test(`${t.name ?? ''} ${t.description}`);
    if (small) { ink(() => { ctx.fillStyle = INK_WATER; ctx.beginPath(); ctx.ellipse(x, y, 46, 26, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }); return; }
    const big = session.currentPlace.size !== 'small' || t.id.startsWith('pond');
    // a soft sandy shore first (presentation only)
    ctx.save(); ctx.fillStyle = '#f3e3b5'; ctx.beginPath();
    if (big) ctx.ellipse(x, y, W * 0.42 + 14, H * 0.38 + 12, 0, 0, Math.PI * 2); else ctx.ellipse(x, y, W * 0.5 + 12, H * 0.2 + 10, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.restore();
    waterShape = big ? { x, y, rx: W * 0.42 + 24, ry: H * 0.38 + 22 } : { x, y, rx: W * 0.5 + 20, ry: H * 0.2 + 18 };
    ink(() => {
      ctx.fillStyle = INK_WATER;
      ctx.beginPath();
      if (big) ctx.ellipse(x, y, W * 0.42, H * 0.38, 0, 0, Math.PI * 2);
      else ctx.ellipse(x, y, W * 0.5, H * 0.2, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.25)';
      for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(x - 120 + i * 50, y + (i % 2) * 20 - 10, 14, 0.2, 1.2); ctx.stroke(); }
    });
  },
  structure(t, i) {
    if (!/\b(dock|pier|jetty|boardwalk)\b/i.test(`${t.name ?? ''} ${t.description ?? ''}`)) {
      // any other structure: a little hut with an awning; several (count) are scattered around its spot
      const [x, y] = px(t.count > 1 ? scatter(t, i) : t.at);
      ink(() => { ctx.fillStyle = '#e8d2b0'; ctx.fillRect(x - 12, y - 8, 24, 14); ctx.strokeRect(x - 12, y - 8, 24, 14); ctx.fillStyle = i % 2 ? '#ff8fab' : '#ffd166'; ctx.fillRect(x - 14, y - 13, 28, 6); ctx.strokeRect(x - 14, y - 13, 28, 6); });
      return;
    }
    if (i > 0) return; // one dock
    const [x, y] = px(t.at ?? { x: 0.5, y: 0.5 });
    // the dock reaches from the shore up into the water: length scales with the view's height
    const top = y - H * 0.3, len = H * 0.56, n = Math.round(len / 30);
    blocked.push({ x: x - 90, y: top - 20, w: 180, h: len + 40 });
    ink(() => {
      ctx.fillStyle = '#b89a72';
      ctx.fillRect(x - 70, top, 140, len); ctx.strokeRect(x - 70, top, 140, len);
      for (let i = 1; i < n; i++) { ctx.beginPath(); ctx.moveTo(x - 70, top + i * (len / n)); ctx.lineTo(x + 70, top + i * (len / n)); ctx.stroke(); }
    });
  },
  seat(t) { const [x, y] = px(t.at); ink(() => { ctx.fillStyle = '#7a5230'; ctx.fillRect(x - 28, y - 8, 56, 16); ctx.strokeRect(x - 28, y - 8, 56, 16); }); },
  sign(t) { const [x, y] = px(t.at); ink(() => { ctx.fillStyle = PAPER; ctx.fillRect(x - 22, y - 30, 44, 26); ctx.strokeRect(x - 22, y - 30, 44, 26); ctx.beginPath(); ctx.moveTo(x, y - 4); ctx.lineTo(x, y + 14); ctx.stroke(); ctx.fillStyle = '#2b2b2b'; ctx.fillRect(x - 14, y - 22, 28, 2); ctx.fillRect(x - 14, y - 15, 20, 2); }); },
  plant(t, i) { const p = t.count > 1 ? scatter(t, i) : t.at ?? { x: 0.5, y: 0.5 }; const [x, y] = px(p); const lily = /lily/i.test(t.name ?? t.description); ink(() => { ctx.fillStyle = lily ? '#5d9c59' : t.name?.match(/maple/i) ? RED : LEAF; ctx.beginPath(); ctx.arc(x, y, lily ? 12 : 22, lily ? 0.3 : 0, Math.PI * 2 - (lily ? 0.3 : 0)); ctx.lineTo(x, y); ctx.fill(); ctx.stroke(); }); },
  rock(t) { const [x, y] = px(t.at); ink(() => { ctx.fillStyle = '#8f9a7a'; ctx.beginPath(); ctx.ellipse(x, y, 30, 20, 0.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }); },
  path(t) { const [x] = px(t.at); ink(() => { ctx.fillStyle = '#c9b08a'; ctx.beginPath(); ctx.moveTo(x - 60, H); ctx.bezierCurveTo(x - 20, H * 0.6, x + 60, H * 0.4, x - 10, 0); ctx.lineTo(x + 50, 0); ctx.bezierCurveTo(x + 120, H * 0.4, x + 40, H * 0.6, x + 60, H); ctx.fill(); }); },
  npc(t) { const [x, y] = px(t.at); ink(() => { ctx.fillStyle = '#6b7f8f'; ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = AMBER; ctx.beginPath(); ctx.ellipse(x, y - 8, 18, 6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }); label(t.name, x, y + 26); },
  'suikoi/koi'(t, i, time) {
    const base = t.count > 1 ? scatter(t, i) : t.at;
    const [bx, by] = px(base);
    const a = time / 1400 + i;
    const x = bx + Math.cos(a) * 26, y = by + Math.sin(a * 1.3) * 14;
    const colors = [['#f4f1ea', RED], ['#222', '#ff8c2a'], [AMBER, AMBER], ['#f4f1ea', RED], ['#f4f1ea', '#222']][i % 5];
    ink(() => {
      ctx.translate(x, y); ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = colors[0]; ctx.beginPath(); ctx.ellipse(0, 0, 7, 16, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = colors[1]; ctx.beginPath(); ctx.arc(0, -4, 4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(0, 14); ctx.lineTo(-6, 24); ctx.lineTo(6, 24); ctx.closePath(); ctx.fillStyle = colors[0]; ctx.fill(); ctx.stroke();
    });
  },
  'suikoi/lantern'(t, i, time) {
    const base = t.count > 1 ? scatter(t, i) : t.at;
    const [x, y0] = px(base);
    const y = y0 + Math.sin(time / 700 + i) * 3;
    const g = ctx.createRadialGradient(x, y, 2, x, y, 34);
    g.addColorStop(0, 'rgba(255,170,80,.7)'); g.addColorStop(1, 'rgba(255,170,80,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 34, 0, Math.PI * 2); ctx.fill();
    ink(() => { ctx.fillStyle = '#ffb35c'; ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); });
  },
  ground(t) {
    // A carpet over the whole place, colored by its description (presentation only).
    const red = /\b(red|orange|leaves|autumn)\b/i.test(t.description);
    ctx.save(); ctx.fillStyle = red ? 'rgba(217,84,43,.18)' : 'rgba(45,106,79,.15)'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = red ? 'rgba(217,84,43,.45)' : 'rgba(45,106,79,.4)';
    for (let i = 0; i < 60; i++) { const a = i * 2.399; ctx.beginPath(); ctx.ellipse((i * 97) % W, (i * 61) % H, 6, 3, a, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  },
  creature(t, i, time) {
    const [x, y] = px(t.count > 1 ? scatter(t, i) : t.at ?? { x: 0.5, y: 0.5 });
    const breathe = 1 + Math.sin(time / 500 + i) * 0.04;
    const k = ({ tiny: 0.5, small: 0.7, medium: 1, large: 1.4, huge: 1.8 })[meaning(t).size_class] ?? 1; // its usual size, from its words
    ink(() => { ctx.translate(x, y); ctx.scale(breathe * k, breathe * k); ctx.fillStyle = /\bred\b/i.test(t.description) ? RED : '#9a8a70';
      ctx.beginPath(); ctx.ellipse(0, 0, 18, 11, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(12, -6); ctx.lineTo(22, -14); ctx.lineTo(20, -2); ctx.fill(); ctx.stroke(); });
    label(t.name ?? t.is, x, y + 24 * k);
  },
  light(t) { const [x, y] = px(t.at); ink(() => { ctx.fillStyle = AMBER; ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }); },
};

function drawThing(t, time) {
  // Own words first, then the core fallback (`like`), then a plain marker with the name.
  const fn = DRAW[t.is] ?? DRAW[t.like];
  const n = t.count ?? 1;
  if (fn) {
    // Drawers that place one piece (seat, sign, rock, npc, light) get each copy at its own scattered spot.
    const own = fn.length >= 2 || ['water', 'ground', 'path'].includes(DRAW[t.is] ? t.is : t.like);
    for (let i = 0; i < n; i++) fn(own || n === 1 ? t : { ...t, at: scatter(t, i) }, i, time);
    // every piece gets its name (a fireplace drawn as a small light still reads as the fireplace); creatures and people label themselves
    const kind = DRAW[t.is] ? t.is : t.like;
    if (!['water', 'ground', 'path', 'npc', 'creature'].includes(kind)) {
      const [x, y] = px(t.at ?? { x: 0.5, y: 0.5 });
      label(`${t.name ?? t.is}${n > 1 ? ` ×${n}` : ''}`, x, y + 24);
    }
    return;
  }
  const [x, y] = px(t.at ?? { x: 0.5, y: 0.5 });
  ink(() => { ctx.fillStyle = '#fff'; ctx.strokeRect(x - 6, y - 6, 12, 12); });
  label(t.name ?? t.is, x, y + 18);
}

function label(text, x, y, color = '#2b2b2b') {
  ctx.save();
  ctx.font = '600 12px ui-rounded, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,.82)';
  const w = ctx.measureText(text).width + 12;
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - 12, w, 17, 8); ctx.fill();
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

// Everyone on Cozy Island is a bean with a hat, whatever they look like in their own game.
const tagsUsed = []; // name tags drawn this frame
const waving = new Map(); // id -> until
const bubbles = new Map(); // id -> { text, until }
function custard(at, colors, name, sub, time, self, id) {
  const [x, y] = px(at);
  const hop = Math.abs(Math.sin(time / 260 + x)) * 2 + ACT.lift(id) * 16; // a jump in any game shows as a hop here
  const carry = ACT.carrying(id);
  // casting a line in any game: rod and line out to the water, bobber bobbing
  const water = ACT.casting(id) ? session.fishable() : null;
  if (water?.at) {
    const [x2, y2] = px(water.at);
    ctx.save(); ctx.strokeStyle = '#2b2b2b'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x + 10, y - 16); ctx.quadraticCurveTo((x + x2) / 2, Math.min(y, y2) - 50, x2, y2); ctx.stroke();
    ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(x2, y2 + Math.sin(time / 120) * 2, 4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; const r = 6 + ((time / 40) % 14); ctx.globalAlpha = 1 - r / 20; ctx.beginPath(); ctx.ellipse(x2, y2 + 2, r, r * 0.4, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  }
  const wave = (waving.get(id) ?? 0) > time;
  ink(() => {
    ctx.translate(x, y - hop);
    ctx.fillStyle = 'rgba(70,60,90,.15)'; ctx.beginPath(); ctx.ellipse(0, 15 + hop, 14, 4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = colors?.[0] ?? '#7bd3ea';
    ctx.beginPath(); ctx.ellipse(0, 0, 14, 16, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = colors?.[1] ?? RED; // hat
    ctx.beginPath(); ctx.ellipse(0, -12, 12, 6, 0, Math.PI, 0); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -19, 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3d3552'; ctx.beginPath(); ctx.arc(-5, -2, 2, 0, Math.PI * 2); ctx.arc(5, -2, 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,143,171,.55)'; ctx.beginPath(); ctx.arc(-9, 3, 3, 0, Math.PI * 2); ctx.arc(9, 3, 3, 0, Math.PI * 2); ctx.fill();
    if (wave) { ctx.fillStyle = colors?.[0] ?? '#7bd3ea'; ctx.beginPath(); ctx.arc(15 + Math.sin(time / 90) * 3, -10, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    if (self) { ctx.strokeStyle = RED; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.ellipse(0, 16 + hop, 20, 6, 0, 0, Math.PI * 2); ctx.stroke(); }
    if (carry) { // the catch, held up: a soft pastel koi
      const k = koiColors(carry.thing);
      ctx.setLineDash([]); ctx.translate(20, -6); ctx.rotate(-0.5 + Math.sin(time / 300) * 0.08);
      ctx.fillStyle = k.body; ctx.beginPath(); ctx.ellipse(0, 0, 11, 5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-16, -5); ctx.lineTo(-16, 5); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = k.spots[0]; ctx.beginPath(); ctx.arc(2, -1, 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = k.spots[1]; ctx.beginPath(); ctx.arc(-4, 1, 2, 0, Math.PI * 2); ctx.fill();
    }
  });
  // players standing together: stack their name tags instead of overlapping them
  let ly = y + 32;
  while (tagsUsed.some((u) => Math.abs(u.x - x) < 70 && Math.abs(u.y - ly) < 28)) ly += 30;
  tagsUsed.push({ x, y: ly });
  label(name, x, ly, self ? '#d6336c' : '#3d3552');
  if (sub) label(sub, x, ly + 15, '#7a7090');
  if (carry) label(`${carry.name} · caught in ${gameName(carry.game)}`, x, ly + (sub ? 30 : 15), '#2f7a5b');
  const b = bubbles.get(id);
  const news = ACT.caughtText(id);
  if (b && b.until > time) bubble(b.text, x, y - 34);
  else if (news) bubble(news, x, y - 34);
}

function bubble(text, x, y) {
  ctx.save();
  ctx.font = '600 13px ui-rounded, system-ui, sans-serif';
  const w = Math.min(220, ctx.measureText(text).width + 18);
  ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(70,60,90,.3)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - 26, w, 24, 12); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 5, y - 3); ctx.lineTo(x, y + 4); ctx.lineTo(x + 5, y - 3); ctx.fill();
  ctx.fillStyle = '#3d3552'; ctx.textAlign = 'center'; ctx.fillText(text, x, y - 9, 210);
  ctx.restore();
}
session.on('said', (s) => bubbles.set(s.self ? 'me' : s.id, { text: s.text, until: performance.now() + 5000 }));
session.on('acted', (a) => {
  if (a.verb !== 'wave') return;
  const id = a.self ? 'me' : a.id;
  waving.set(id, performance.now() + 2000);
  bubbles.set(id, { text: '👋', until: performance.now() + 2000 });
});
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.repeat) return;
  if (e.key.toLowerCase() === 'e') session.send({ t: 'act', verb: 'wave', target: null });
  if (e.key === ' ') { e.preventDefault(); ACT.jump(); }
});


// ---- Cozy Island's own scenery (presentation only, never facts) -------------------------------
// Round trees, bushes and flower patches around the edges, avoiding the water and the dock.
let waterShape = null;
const blocked = [];
const decorCache = new Map();
function decorFor(placeId) {
  if (decorCache.has(placeId)) return decorCache.get(placeId);
  let s = [...placeId].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0;
  const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const free = (x, y, pad) => !(waterShape && ((x - waterShape.x) / (waterShape.rx + pad)) ** 2 + ((y - waterShape.y) / (waterShape.ry + pad)) ** 2 < 1)
    && !blocked.some((b) => x > b.x - pad && x < b.x + b.w + pad && y > b.y - pad && y < b.y + b.h + pad);
  const items = [];
  for (let i = 0; i < 18; i++) { // trees hug the left and right edges
    const left = i % 2 === 0, x = left ? r() * W * 0.12 : W - r() * W * 0.12, y = (i / 18) * H + r() * 40;
    if (free(x, y, 30)) items.push({ k: 'tree', x, y, s: 0.8 + r() * 0.5, hue: r() });
  }
  for (let i = 0; i < 22; i++) { const x = r() * W, y = r() * H; if (free(x, y, 24)) items.push({ k: r() < 0.5 ? 'bush' : 'flowers', x, y, s: 0.7 + r() * 0.6, hue: r() }); }
  items.sort((a, b) => a.y - b.y);
  if (waterShape) decorCache.set(placeId, items);
  return items;
}
function drawDecor(time, front) {
  if (backdropOf(session.currentPlace, session.world).stage !== 'outdoors') return; // no trees in a tunnel
  for (const d of decorFor(session.place)) {
    if ((d.k === 'tree') !== front) continue;
    ctx.save(); ctx.translate(d.x, d.y); ctx.scale(d.s, d.s);
    if (d.k === 'tree') {
      const sway = Math.sin(time / 1300 + d.x) * 1.5;
      ctx.fillStyle = 'rgba(70,60,90,.14)'; ctx.beginPath(); ctx.ellipse(4, 22, 30, 10, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#a07850'; ctx.fillRect(-4, 0, 8, 22);
      const leaf = d.hue < 0.45 ? ['#74c69d', '#52b788'] : d.hue < 0.8 ? ['#95d5b2', '#74c69d'] : ['#ffb3c6', '#ff8fab'];
      ink(() => { ctx.fillStyle = leaf[1]; for (const [cx, cy, rr] of [[-14, -6, 16], [14, -6, 16], [0, -18, 19]]) { ctx.beginPath(); ctx.arc(cx + sway, cy, rr, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); } });
      ctx.fillStyle = leaf[0]; ctx.beginPath(); ctx.arc(-4 + sway, -20, 10, 0, Math.PI * 2); ctx.fill();
    } else if (d.k === 'bush') {
      ink(() => { ctx.fillStyle = '#74c69d'; for (const [cx, cy, rr] of [[-8, 0, 9], [8, 0, 9], [0, -6, 11]]) { ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); } });
      ctx.fillStyle = '#ffd6e0'; ctx.beginPath(); ctx.arc(-3, -8, 2.5, 0, Math.PI * 2); ctx.arc(6, -3, 2.5, 0, Math.PI * 2); ctx.fill();
    } else {
      const c = d.hue < 0.5 ? '#fff' : d.hue < 0.75 ? '#ffd166' : '#ff8fab';
      for (let k = 0; k < 5; k++) {
        const fx = Math.cos(k * 2.4) * 10, fy = Math.sin(k * 2.4) * 6;
        ctx.fillStyle = c; for (let p = 0; p < 5; p++) { ctx.beginPath(); ctx.arc(fx + Math.cos(p * 1.256) * 3, fy + Math.sin(p * 1.256) * 3, 2.4, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillStyle = '#f4a261'; ctx.beginPath(); ctx.arc(fx, fy, 1.6, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }
}

const shown = new Map(); // smoothed positions of others (presentation only)
function draw(time) {
  const place = session.currentPlace;
  // the ground follows what the place says it is (meaning() via backdrop.js): grass outdoors, rock underground, planks indoors
  const bd = backdropOf(place, session.world), setting = bd.stage;
  const outdoors = setting === 'outdoors';
  ctx.fillStyle = { underground: '#8f8378', indoors: '#e2c9a0', underwater: '#9cc9e6', space: '#0b1020' }[setting] ?? PAPER; ctx.fillRect(0, 0, W, H);
  if (setting === 'space') for (let i = 0; i < 120; i++) { ctx.fillStyle = i % 7 ? 'rgba(207,216,255,.55)' : '#fff'; ctx.fillRect((i * 97) % W, (i * 53 + (i % 7) * 31) % H, i % 11 ? 1.5 : 2.5, i % 11 ? 1.5 : 2.5); }
  if (setting === 'indoors') { ctx.fillStyle = 'rgba(125,75,42,.25)'; for (let y = 0; y < H; y += 28) ctx.fillRect(0, y, W, 2); }
  for (let i = 0; i < 70; i++) {
    const gx = (i * 97) % W, gy = (i * 53 + (i % 7) * 31) % H;
    if (setting === 'underground') { ctx.fillStyle = i % 3 ? 'rgba(60,50,44,.35)' : 'rgba(255,255,255,.18)'; ctx.fillRect(gx, gy, 3 + (i % 4), 2 + (i % 3)); continue; }
    if (!outdoors) continue;
    ctx.fillStyle = i % 9 === 0 ? '#fff' : i % 11 === 0 ? '#ffd6e0' : 'rgba(64,145,108,.35)';
    ctx.beginPath(); ctx.arc(gx, gy, i % 9 === 0 || i % 11 === 0 ? 2.5 : 1.8, 0, Math.PI * 2); ctx.fill();
  }
  if (outdoors && bd.night) { ctx.fillStyle = 'rgba(20,30,70,.28)'; ctx.fillRect(0, 0, W, H); }
  const order = ['path', 'water', 'structure', 'ground'];
  const things = [...(place.things ?? [])].sort((a, b) => (order.indexOf(b.is) - order.indexOf(a.is)));
  blocked.length = 0;
  tagsUsed.length = 0;
  waterShape = null;
  for (const t of things) drawThing(t, time);
  drawDecor(time, false);
  // exits
  for (const e of place.exits ?? []) {
    const p = { n: [W / 2, 18], s: [W / 2, H - 10], e: [W - 40, H / 2], w: [40, H / 2] }[e.dir];
    const dest = session.placeById(e.to.split(':').pop())?.name ?? (e.to.includes(':') ? 'the woods' : e.to);
    if (p) { label(`${{ n: '↑', s: '↓', e: '→', w: '←' }[e.dir]} ${dest}`, p[0], p[1], RED); continue; }
    // in / out / up / down / no direction: a doorway on the ground you walk onto
    const [x, y] = px(session.exitSpot(e));
    ctx.save(); ctx.strokeStyle = RED; ctx.setLineDash([5, 4]); ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(x, y, 26, 10, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    label(`${{ in: '⤵', out: '⤴', up: '⇡', down: '⇣' }[e.dir] ?? '•'} ${dest}`, x, y - 18, RED);
  }
  for (const d of session.world.body.doors.filter((d) => d.place === place.id && d.at)) {
    const [x, y] = px(d.at);
    ctx.save(); ctx.strokeStyle = '#7b5ea7'; ctx.setLineDash([4, 4]); ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(x, y, 30, 10, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    if (d.link) {
      // A portal: ink swirl that shimmers, labeled with where it goes.
      ctx.save(); ctx.strokeStyle = `rgba(123,94,167,${0.5 + 0.3 * Math.sin(time / 300)})`; ctx.lineWidth = 3;
      for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(x, y - 18, 10 + k * 7, time / 600 + k, time / 600 + k + 4); ctx.stroke(); }
      ctx.restore();
      label(`✦ ${d.link.description ?? d.link.world}`, x, y - 44, '#7b5ea7');
    }
  }
  // others in this place
  for (const p of session.players.values()) {
    if (p.place !== place.id || !p.at) continue;
    const s = shown.get(p.id) ?? { ...p.at };
    s.x += (p.at.x - s.x) * 0.2; s.y += (p.at.y - s.y) * 0.2;
    shown.set(p.id, s);
    custard(s, p.look?.colors, p.handle, MODE.pitch ? gameName(p.engine) : `from ${gameName(p.engine)}`, time, false, p.id);
  }
  // me + fishing line
  if (performance.now() < fishingUntil) {
    const water = session.fishable();
    if (water?.at) {
      const [x1, y1] = px(session.at), [x2, y2] = px(water.at);
      ctx.save(); ctx.strokeStyle = '#2b2b2b'; ctx.beginPath(); ctx.moveTo(x1, y1 - 10); ctx.quadraticCurveTo((x1 + x2) / 2, Math.min(y1, y2) - 60, x2, y2); ctx.stroke();
      ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(x2, y2 + Math.sin(time / 80) * 2, 4, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
  }
  custard(session.at, LOOK.colors, session.handle, 'you', time, true, 'me');
  drawDecor(time, true);
}

let last = performance.now();
function frame(time) {
  const dt = Math.min(0.05, (time - last) / 1000);
  last = time;
  step(dt);
  draw(time);
  window.__frames = (window.__frames ?? 0) + 1;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
// ---- a big catch card, Cozy Island style: pastel, round, the koi swimming seen from above ----
mountCatchCard(session, {
  css: {
    card: 'background:#fffaf3;border:4px solid #ff8fab;border-radius:28px;padding:16px 22px 18px;text-align:center;box-shadow:0 10px 30px rgba(70,60,90,.3);font-family:ui-rounded,"SF Pro Rounded",system-ui,sans-serif;color:#3d3552;min-width:260px',
    top: 'font:700 15px ui-rounded,system-ui,sans-serif;color:#d6336c;margin-bottom:6px',
    art: 'display:block;margin:0 auto;border-radius:50%;width:180px;height:180px',
    title: 'font:800 28px ui-rounded,system-ui,sans-serif;margin-top:8px',
    sub: 'font:600 15px ui-rounded,system-ui,sans-serif;color:#7a7090;margin-top:2px',
  },
  art: { w: 360, h: 360, draw(c, thing, t) {
    const g = c.getContext('2d'), k = koiColors(thing);
    g.clearRect(0, 0, 360, 360);
    g.fillStyle = '#8fd3fe'; g.beginPath(); g.arc(180, 180, 178, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 4;
    for (let i = 0; i < 3; i++) { const r = ((t / 18 + i * 60) % 180); g.globalAlpha = 1 - r / 180; g.beginPath(); g.arc(180, 180, r, 0, Math.PI * 2); g.stroke(); }
    g.globalAlpha = 1;
    g.fillStyle = '#5d9c59'; g.beginPath(); g.arc(80, 270, 34, 0.4, Math.PI * 2 - 0.2); g.lineTo(80, 270); g.fill();
    g.save(); g.translate(180, 180); g.rotate(-0.6 + Math.sin(t / 400) * 0.08);
    g.lineWidth = 5; g.strokeStyle = 'rgba(70,60,90,.35)'; g.lineJoin = 'round';
    const wig = Math.sin(t / 160) * 10;
    g.fillStyle = k.body; g.beginPath(); g.moveTo(0, 70); g.lineTo(-30 + wig, 120); g.lineTo(30 + wig, 120); g.closePath(); g.fill(); g.stroke();
    for (const sx of [-1, 1]) { g.beginPath(); g.ellipse(sx * 42, -10, 22, 10, sx * 0.6, 0, Math.PI * 2); g.fill(); g.stroke(); }
    g.beginPath(); g.ellipse(0, 0, 40, 92, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.save(); g.beginPath(); g.ellipse(0, 0, 40, 92, 0, 0, Math.PI * 2); g.clip();
    g.fillStyle = k.spots[0]; g.beginPath(); g.ellipse(-8, -46, 26, 22, 0.3, 0, Math.PI * 2); g.ellipse(14, 22, 22, 28, -0.4, 0, Math.PI * 2); g.fill();
    g.fillStyle = k.spots[1]; g.beginPath(); g.ellipse(-16, 46, 12, 10, 0, 0, Math.PI * 2); g.ellipse(18, -16, 9, 8, 0, 0, Math.PI * 2); g.fill();
    g.restore();
    g.fillStyle = '#3d3552'; g.beginPath(); g.arc(-14, -72, 5, 0, Math.PI * 2); g.arc(14, -72, 5, 0, Math.PI * 2); g.fill();
    g.restore();
  } },
  words: ({ self, who, game, name, size }) => ({ top: self ? 'You caught it!' : `${who} caught it in ${game}`, title: name, sub: `${size}${size ? ' · ' : ''}from the pond` }),
});

window.portal = { session, panel }; // for the smoke test and the curious
