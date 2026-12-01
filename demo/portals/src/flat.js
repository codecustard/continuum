// Engine: "Cozy Island", a top-down social game (think a cozy hangout game). Draws the world
// record its own way: pastel colors, soft round shapes, everyone a little bean with a hat, chat
// bubbles over heads, wave with E. It ignores the world's palette hints and uses its own look.
// It happens to know Suikoi's words (koi, lanterns) natively.

import { boot, mountPanel } from './ui.js';

const ENGINE = 'cozy-island';
const LOOK = { shape: 'bean', colors: ['#7bd3ea', '#ff8fab'], description: 'A round little bean with a pink hat.' };

const session = await boot({ engine: ENGINE, look: LOOK });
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
  onFishStart: () => new Promise((r) => { fishingUntil = performance.now() + 700; setTimeout(r, 700); }),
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
const px = (at) => [at.x * W, at.y * H];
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
  structure(t) {
    const [x, y] = px(t.at ?? { x: 0.5, y: 0.5 });
    ink(() => {
      ctx.fillStyle = '#b89a72';
      ctx.fillRect(x - 70, y - 160, 140, 300); ctx.strokeRect(x - 70, y - 160, 140, 300);
      for (let i = 1; i < 10; i++) { ctx.beginPath(); ctx.moveTo(x - 70, y - 160 + i * 30); ctx.lineTo(x + 70, y - 160 + i * 30); ctx.stroke(); }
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
    ink(() => { ctx.translate(x, y); ctx.scale(breathe, breathe); ctx.fillStyle = /\bred\b/i.test(t.description) ? RED : '#9a8a70';
      ctx.beginPath(); ctx.ellipse(0, 0, 18, 11, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(12, -6); ctx.lineTo(22, -14); ctx.lineTo(20, -2); ctx.fill(); ctx.stroke(); });
    label(t.name ?? t.is, x, y + 24);
  },
  light(t) { const [x, y] = px(t.at); ink(() => { ctx.fillStyle = AMBER; ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }); },
};

function drawThing(t, time) {
  // Own words first, then the core fallback (`like`), then a plain marker with the name.
  const fn = DRAW[t.is] ?? DRAW[t.like];
  const n = t.count ?? 1;
  if (fn) { for (let i = 0; i < n; i++) fn(t, i, time); return; }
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
const waving = new Map(); // id -> until
const bubbles = new Map(); // id -> { text, until }
function custard(at, colors, name, sub, time, self, id) {
  const [x, y] = px(at);
  const hop = Math.abs(Math.sin(time / 260 + x)) * 2;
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
  });
  label(name, x, y + 32, self ? '#d6336c' : '#3d3552');
  if (sub) label(sub, x, y + 47, '#7a7090');
  const b = bubbles.get(id);
  if (b && b.until > time) bubble(b.text, x, y - 34);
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
addEventListener('keydown', (e) => { if (e.target.tagName !== 'INPUT' && e.key.toLowerCase() === 'e') session.send({ t: 'act', verb: 'wave', target: null }); });

const shown = new Map(); // smoothed positions of others (presentation only)
function draw(time) {
  const place = session.currentPlace;
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H);
  // grass tufts and little flowers
  for (let i = 0; i < 70; i++) {
    const gx = (i * 97) % W, gy = (i * 53 + (i % 7) * 31) % H;
    ctx.fillStyle = i % 9 === 0 ? '#fff' : i % 11 === 0 ? '#ffd6e0' : 'rgba(64,145,108,.35)';
    ctx.beginPath(); ctx.arc(gx, gy, i % 9 === 0 || i % 11 === 0 ? 2.5 : 1.8, 0, Math.PI * 2); ctx.fill();
  }
  const order = ['path', 'water', 'structure', 'ground'];
  const things = [...(place.things ?? [])].sort((a, b) => (order.indexOf(b.is) - order.indexOf(a.is)));
  for (const t of things) drawThing(t, time);
  // exits
  for (const e of place.exits ?? []) {
    const p = { n: [W / 2, 18], s: [W / 2, H - 10], e: [W - 40, H / 2], w: [40, H / 2] }[e.dir];
    if (!p) continue;
    const dest = session.placeById(e.to.split(':').pop())?.name ?? (e.to.includes(':') ? 'the woods' : e.to);
    label(`${{ n: '↑', s: '↓', e: '→', w: '←' }[e.dir]} ${dest}`, p[0], p[1], RED);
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
    custard(s, p.look?.colors, p.handle, `from ${p.engine}`, time, false, p.id);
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
window.portal = { session, panel }; // for the smoke test and the curious
