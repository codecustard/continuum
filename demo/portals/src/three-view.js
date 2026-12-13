// View (b): simple three.js 3D, the "custard scene" engine. Loads the same world record and
// builds it its own way: meters instead of pixels, primitives instead of sprites. It knows only
// core words. Extension words go: saved translation → interpreter (rules, offline) → `like`.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { boot, mountPanel } from './ui.js';
import { ruleInterpreter, translateWorld, CATALOG_3D } from './interpret.js';
import { isCoreNoun } from '@continuum/world';
import { backdropOf } from './backdrop.js';

const ENGINE = 'portals-3d';
const LOOK = { shape: 'custard', colors: ['#f5d547', '#7a3e12'], description: 'A shiny 3D custard pudding with a caramel top.' };
const SIZE_M = { small: 12, medium: 24, large: 48 }; // this engine's reading of size hints

const session = await boot({ engine: ENGINE, look: LOOK });
const panelEl = document.querySelector('#panel');

// ---- gap filling: translations -----------------------------------------------------
const TKEY = 'continuum.portals.translations.portals-3d';
const savedLocal = (() => { try { return JSON.parse(localStorage.getItem(TKEY) ?? '[]'); } catch { return []; } })();
const savedShared = await fetch('./translations/portals-3d.the-pond.json').then((r) => (r.ok ? r.json() : [])).catch(() => []);
const useSaved = new URLSearchParams(location.search).get('fresh') === null;
const { translations, made } = await translateWorld(session.world, {
  knows: (word) => isCoreNoun(word),
  interpreter: ruleInterpreter(CATALOG_3D),
  saved: useSaved ? [...savedShared, ...savedLocal] : [],
  engine: ENGINE,
  author: session.handle,
});
if (made.length) { try { localStorage.setItem(TKEY, JSON.stringify([...savedLocal, ...made].slice(-100))); } catch { /* ignore */ } }

let fishAnim = 0;
const panel = mountPanel(session, panelEl, {
  engineLabel: '3D view (custard scene)',
  describePlayer: (p) => (p.engine === ENGINE ? 'a 3D custard' : `built here as a 3D custard (in their game: ${p.look?.description ?? p.look?.shape ?? 'unknown'})`),
  onFishStart: () => new Promise((r) => { fishAnim = performance.now(); setTimeout(r, 900); }),
});
const tbox = document.createElement('section');
tbox.innerHTML = `<h3>Filled gaps <span class="muted small">(things this engine didn't know)</span></h3><ul class="small">${[...translations.values()]
  .map((x) => `<li><code>${x.body.of.is}</code> → <b>${x.body.piece}</b>${x.body.tint ? ` <span class="swatch" style="background:${x.body.tint}"></span>` : ''}${x.body.float ? ' floating' : ''} <span class="muted">· ${made.includes(x) ? 'interpreted now' : 'saved translation'} by ${x.body.by} · <code>${x.id}</code> credits <code>${x.body.derive.from}</code></span></li>`)
  .join('')}</ul>`;
panelEl.insertBefore(tbox, panelEl.children[3]);

// ---- scene -------------------------------------------------------------------------
const canvas = document.querySelector('canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#9fc6d9');
scene.fog = new THREE.Fog('#9fc6d9', 40, 110);
const camera = new THREE.PerspectiveCamera(50, canvas.clientWidth / canvas.clientHeight, 0.1, 300);
scene.add(new THREE.HemisphereLight('#ffffff', '#5a6b4a', 1.1));
const sun = new THREE.DirectionalLight('#fff1d6', 1.6);
sun.position.set(10, 20, 8);
sun.castShadow = true;
scene.add(sun);

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra });
let world = new THREE.Group();
scene.add(world);
let S = 24; // current place size in meters
const toWorld = (at, y = 0) => new THREE.Vector3((at.x - 0.5) * S, y, (at.y - 0.5) * S);
const fromWorld = (v) => ({ x: v.x / S + 0.5, y: v.z / S + 0.5 });
const animated = [];

function rand(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32); }

// This engine's pieces (by core word, and by catalog piece for translations).
const PIECES = {
  water: (t) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(S * (t.id.startsWith('pond') ? 0.42 : 0.5), S * 0.45, 0.3, 48), mat('#2f7f9a', { roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.9 })); m.position.y = -0.05; if (!t.id.startsWith('pond')) { m.scale.set(1.3, 1, 0.7); m.position.z += S * 0.15; } m.receiveShadow = true; return m; },
  // A dock only when it says it's a dock; any other structure (a stall, a bed, a window) is a small block.
  structure: (t, i) => /\b(dock|pier|jetty|boardwalk)\b/i.test(`${t?.name ?? ''} ${t?.description ?? ''}`) ? PIECES.dock() : PIECES.hut(t, i),
  hut: (t, i = 0) => { const g = new THREE.Group(); const body = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 1.2), mat('#c9b08a')); body.position.y = 0.55; body.castShadow = true; g.add(body); const top = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.15, 1.5), mat(i % 2 ? '#ff8fab' : '#ffd166')); top.position.y = 1.2; g.add(top); return g; },
  dock: () => { const g = new THREE.Group(); const deck = new THREE.Mesh(new THREE.BoxGeometry(4, 0.3, S * 0.75), mat('#a3835d')); deck.position.y = 0.4; deck.castShadow = deck.receiveShadow = true; g.add(deck); for (let i = -2; i <= 2; i++) for (const sx of [-1.8, 1.8]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 1.4), mat('#6b5236')); post.position.set(sx, -0.1, (i * S * 0.7) / 5); g.add(post); } return g; },
  seat: () => { const g = new THREE.Group(); const s = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.15, 0.5), mat('#7a5230')); s.position.y = 1; g.add(s); for (const x of [-0.6, 0.6]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.5, 0.4), mat('#5a3a20')); l.position.set(x, 0.75, 0); g.add(l); } return g; },
  sign: () => { const g = new THREE.Group(); const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.6), mat('#5a3a20')); p.position.y = 1.2; const b = new THREE.Mesh(new THREE.BoxGeometry(1, 0.6, 0.08), mat('#efe6cf')); b.position.y = 1.9; g.add(p, b); return g; },
  plant: (t, i) => { const lily = /lily/i.test(t.name ?? t.description); if (lily) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.05, 16), mat('#5d9c59')); m.position.y = 0.12; return m; } return PIECES.tree(t, i); },
  tree: (t, i) => { const g = new THREE.Group(); const r = rand(i + 7)(); const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 2), mat('#5a3a20')); trunk.position.y = 1; const top = new THREE.Mesh(new THREE.ConeGeometry(1.4 + r, 3 + r, 8), mat(/maple/i.test(t.name ?? '') ? (r > 0.5 ? '#d9542b' : '#e98a2e') : '#3f7f4f')); top.position.y = 3.2; top.castShadow = true; g.add(trunk, top); return g; },
  bush: () => new THREE.Mesh(new THREE.SphereGeometry(0.8, 10, 8), mat('#4f8a4f')),
  rock: () => { const m = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1), mat('#7d8a6a')); m.position.y = 0.5; m.castShadow = true; return m; },
  boulder: () => PIECES.rock(),
  path: () => { const m = new THREE.Mesh(new THREE.BoxGeometry(3, 0.05, S), mat('#b59a72')); m.position.y = 0.03; m.receiveShadow = true; return m; },
  npc: () => { const g = new THREE.Group(); const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 0.9, 4, 8), mat('#6b7f8f')); body.position.y = 0.9; const hat = new THREE.Mesh(new THREE.ConeGeometry(0.7, 0.35, 16), mat('#e8c060')); hat.position.y = 1.85; g.add(body, hat); return g; },
  creature: (t, i) => { const g = PIECES['fish-blob'](t, i); return g; },
  'fish-blob': (t, i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 8), mat(['#f4f1ea', '#ff8c2a', '#e8b923', '#d94a3a', '#222'][i % 5])); m.scale.set(1, 0.5, 2); m.position.y = 0.05; m.userData.swim = { r: 1.2 + (i % 3) * 0.5, speed: 0.5 + (i % 4) * 0.15, phase: i }; return m; },
  item: () => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), mat('#c0b090')); m.position.y = 0.3; return m; },
  container: () => PIECES.crate(),
  crate: () => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), mat('#9a7448')); m.position.y = 0.45; return m; },
  light: () => PIECES['lamp-post'](),
  'lamp-post': () => { const g = new THREE.Group(); const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 3), mat('#333')); p.position.y = 1.5; const l = new THREE.Mesh(new THREE.SphereGeometry(0.25), new THREE.MeshBasicMaterial({ color: '#ffd27a' })); l.position.y = 3.1; g.add(p, l); return g; },
  'orb-light': (t, i, x) => { const tint = x?.body.tint ?? '#ffd27a'; const g = new THREE.Group(); const orb = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), new THREE.MeshStandardMaterial({ color: tint, emissive: tint, emissiveIntensity: 1.4, transparent: true, opacity: 0.92 })); const light = new THREE.PointLight(tint, 6, 6); g.add(orb, light); g.position.y = x?.body.float ? 0.35 : 1.2; if (x?.body.float) g.userData.bob = i; return g; },
  buoy: () => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.4), mat('#d94a3a')); m.position.y = 0.2; return m; },
  marker: () => { const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.4), mat('#ffffff', { wireframe: true })); m.position.y = 0.8; return m; },
};

function spread(t, i) {
  if ((t.count ?? 1) <= 1) return t.at ?? { x: 0.5, y: 0.5 };
  const r = rand(i * 31 + t.id.length);
  return { x: (t.at?.x ?? 0.5) + (r() - 0.5) * 0.25, y: (t.at?.y ?? 0.5) + (r() - 0.5) * 0.25 };
}

// A thing's own shape (the shared `model` component): load its glTF, true size (metres), in place
// of the generic piece. Files come from the record's `assets` (Walrus blob ids) or walrus:/https: refs.
const AGG = 'https://aggregator.walrus-testnet.walrus.space/v1/blobs/';
const MODEL_MAX = 8 * 1024 * 1024;
const gltf = new GLTFLoader();
function modelUrl(name) {
  if (typeof name !== 'string') return null;
  if (name.startsWith('walrus:')) return AGG + encodeURIComponent(name.slice(7));
  if (name.startsWith('https://')) return name;
  const blob = session.world.assets?.[name];
  return typeof blob === 'string' ? (blob.startsWith('https://') ? blob : AGG + encodeURIComponent(blob)) : null;
}
function loadModel(t, holder, fallback) {
  const url = modelUrl(t.components?.model?.glb);
  if (!url) return;
  fetch(url).then((r) => {
    if (!r.ok || Number(r.headers.get('content-length') ?? 0) > MODEL_MAX) throw new Error(`model ${r.status}`);
    return r.arrayBuffer();
  }).then((buf) => {
    if (buf.byteLength > MODEL_MAX) throw new Error('model too big');
    gltf.parse(buf, '', (g) => {
      const m = g.scene;
      if (t.components.model.up === 'z') m.rotation.x = -Math.PI / 2;
      m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      // This engine's choice: show shared models on a plinth at 3x, so a 1 m sculpture reads in a 24 m place.
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.3, 0.6, 24), mat('#d9d4c7'));
      plinth.position.y = 0.3; plinth.castShadow = plinth.receiveShadow = true;
      m.scale.multiplyScalar(3);
      m.position.y = 0.6;
      holder.remove(fallback);
      holder.add(plinth, m);
    }, () => {});
  }).catch(() => {}); // keep the fallback piece
}

function buildThing(t) {
  const x = translations.get(t.id); // saved or fresh translation for unknown words
  const key = isCoreNoun(t.is) ? t.is : x ? x.body.piece : t.like ?? 'marker';
  const make = PIECES[key] ?? PIECES[t.like] ?? PIECES.marker;
  const group = new THREE.Group();
  for (let i = 0; i < (t.count ?? 1); i++) {
    const obj = make(t, i, x);
    const at = spread(t, i);
    const base = toWorld(at);
    obj.position.x += base.x;
    obj.position.z += base.z;
    if (x?.body.scale) obj.scale.multiplyScalar(x.body.scale);
    if (obj.userData.swim) { obj.userData.swim.center = base.clone(); animated.push(obj); }
    if (obj.userData.bob !== undefined) { obj.userData.baseY = obj.position.y; animated.push(obj); }
    if (t.components?.model?.glb) {
      const holder = new THREE.Group();
      holder.position.copy(obj.position);
      obj.position.set(0, obj.position.y, 0);
      holder.add(obj);
      loadModel(t, holder, obj);
      group.add(holder);
      continue;
    }
    group.add(obj);
  }
  return group;
}

function textSprite(text, color = '#222') {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(0, 16, 512, 64);
  g.font = 'bold 40px system-ui, sans-serif'; g.fillStyle = color; g.textAlign = 'center'; g.fillText(text, 256, 62);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
  s.scale.set(2.6, 0.5, 1);
  return s;
}

function custardMesh(colors, label, sub) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.75, 1.1, 24), new THREE.MeshStandardMaterial({ color: colors?.[0] ?? '#f5d547', roughness: 0.25, metalness: 0.05 }));
  body.position.y = 0.55; body.castShadow = true;
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.18, 24), new THREE.MeshStandardMaterial({ color: colors?.[1] ?? '#7a3e12', roughness: 0.2 }));
  top.position.y = 1.15;
  for (const sx of [-0.18, 0.18]) { const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07), mat('#222')); eye.position.set(sx, 0.75, 0.62); g.add(eye); }
  const tag = textSprite(label);
  tag.position.y = 2.2;
  g.add(body, top, tag);
  if (sub) { const s2 = textSprite(sub, '#666'); s2.scale.set(2, 0.38, 1); s2.position.y = 1.75; g.add(s2); }
  return g;
}

let exitsGroup = new THREE.Group();
function buildPlace() {
  scene.remove(world);
  world = new THREE.Group();
  animated.length = 0;
  const place = session.currentPlace;
  S = SIZE_M[place.size] ?? 24;
  // ground and sky follow what the place says it is (meaning() via backdrop.js)
  const bd = backdropOf(place, session.world), setting = bd.stage, night = bd.night;
  scene.background = new THREE.Color({ underground: '#1c1714', indoors: '#d9c3a0', underwater: '#0b4f8a', space: '#05070f' }[setting] ?? (night ? '#16224a' : '#9fc6d9'));
  scene.fog.color.copy(scene.background);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(S * 1.6, S * 1.6), mat({ underground: '#5a4a3f', indoors: '#b9794a', underwater: '#e3c98f', space: '#2b3546' }[setting] ?? (place.id === 'pond' ? '#6f9f60' : '#7fae6a')));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.name = 'ground';
  world.add(ground);
  for (const t of place.things ?? []) world.add(buildThing(t));
  exitsGroup = new THREE.Group();
  for (const e of place.exits ?? []) {
    const at = { n: { x: 0.5, y: 0.02 }, s: { x: 0.5, y: 0.98 }, e: { x: 0.98, y: 0.5 }, w: { x: 0.02, y: 0.5 } }[e.dir] ?? session.exitSpot(e); // in/out/up/down: a doorway you walk through
    const arch = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.15, 8, 24, Math.PI), new THREE.MeshStandardMaterial({ color: '#7b5ea7', emissive: '#7b5ea7', emissiveIntensity: 0.5 }));
    arch.position.copy(toWorld(at));
    if (e.dir === 'e' || e.dir === 'w') arch.rotation.y = Math.PI / 2;
    const tag = textSprite(`→ ${session.placeById(e.to)?.name ?? e.to}`, '#7b5ea7');
    tag.scale.multiplyScalar(0.8);
    tag.position.copy(toWorld(at, 2.0));
    exitsGroup.add(arch, tag);
  }
  for (const d of session.world.body.doors.filter((x) => x.place === place.id && x.link && x.at)) {
    // A portal: a standing ring of light with where it leads.
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.12, 10, 40), new THREE.MeshStandardMaterial({ color: '#b48cff', emissive: '#7b5ea7', emissiveIntensity: 1.2 }));
    ring.position.copy(toWorld(d.at, 1.4));
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.2, 32), new THREE.MeshBasicMaterial({ color: '#cdb8ff', transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
    disc.position.copy(ring.position);
    ring.userData.bob = 0; ring.userData.baseY = ring.position.y; animated.push(ring);
    const tag = textSprite(`✦ ${d.link.description ?? d.link.world}`, '#7b5ea7');
    tag.position.copy(toWorld(d.at, 3.2));
    exitsGroup.add(ring, disc, tag);
  }
  world.add(exitsGroup);
  scene.add(world);
  camera.position.set(0, S * 0.75, S * 0.95);
  camera.lookAt(0, 0, 0);
  others.forEach((o) => scene.remove(o.mesh));
  others.clear();
}

// ---- players -----------------------------------------------------------------------
const me = custardMesh(LOOK.colors, session.handle, 'you');
scene.add(me);
const others = new Map();
function syncOthers() {
  for (const [id, o] of others) if (!session.players.has(id) || session.players.get(id).place !== session.place) { scene.remove(o.mesh); others.delete(id); }
  for (const p of session.players.values()) {
    if (p.place !== session.place || !p.at) continue;
    if (!others.has(p.id)) {
      const mesh = custardMesh(p.look?.colors, p.handle, `from ${p.engine}`);
      mesh.position.copy(toWorld(p.at));
      scene.add(mesh);
      others.set(p.id, { mesh });
    }
    others.get(p.id).target = toWorld(p.at);
  }
}
session.on('players', syncOthers);
session.on('place', () => { buildPlace(); syncOthers(); });

// ---- input ---------------------------------------------------------------------------
const keys = new Set();
addEventListener('keydown', (e) => { if (e.target.tagName !== 'INPUT') keys.add(e.key.toLowerCase()); });
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
let target = null;
const ray = new THREE.Raycaster();
canvas.addEventListener('click', (e) => {
  const r = canvas.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  const hit = ray.intersectObject(world.getObjectByName('ground'))[0];
  if (hit) target = fromWorld(hit.point);
});

let lastSent = 0;
let dirty = false;
function step(dt) {
  const speed = 0.3 * dt;
  let { x, y } = session.at;
  const dx = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
  const dy = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
  if (dx || dy) { x += dx * speed; y += dy * speed; target = null; dirty = true; }
  else if (target) {
    const vx = target.x - x, vy = target.y - y, d = Math.hypot(vx, vy);
    if (d < 0.01) target = null; else { x += (vx / d) * Math.min(speed, d); y += (vy / d) * Math.min(speed, d); dirty = true; }
  }
  if (dirty) {
    session.at = { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) };
    const exit = session.exitAt();
    if (exit) { target = null; dirty = false; session.go(exit); return; }
    if (performance.now() - lastSent > 100) { session.sendMove(); lastSent = performance.now(); dirty = false; }
  }
}

// ---- loop ------------------------------------------------------------------------------
let last = performance.now();
const bobber = new THREE.Mesh(new THREE.SphereGeometry(0.15), mat('#d94a3a'));
scene.add(bobber);
function frame(time) {
  const dt = Math.min(0.05, (time - last) / 1000);
  last = time;
  step(dt);
  const p = toWorld(session.at);
  me.position.lerp(new THREE.Vector3(p.x, 0.45 + (session.currentPlace.id === 'dock' ? 0.15 : 0), p.z), 0.3);
  for (const o of others.values()) if (o.target) o.mesh.position.lerp(new THREE.Vector3(o.target.x, 0.6, o.target.z), 0.15);
  for (const a of animated) {
    if (a.userData.swim) { const s = a.userData.swim, k = time / 1000 * s.speed + s.phase; a.position.set(s.center.x + Math.cos(k) * s.r, 0.05, s.center.z + Math.sin(k) * s.r); a.rotation.y = -k; }
    if (a.userData.bob !== undefined) a.position.y = a.userData.baseY + Math.sin(time / 600 + a.userData.bob) * 0.08;
  }
  const casting = time - fishAnim < 900;
  bobber.visible = casting;
  if (casting) { const water = session.fishable(); if (water?.at) { const w = toWorld(water.at, 0.15 + Math.sin(time / 60) * 0.05); bobber.position.copy(w); } }
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.floor(w * renderer.getPixelRatio())) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
buildPlace();
syncOthers();
requestAnimationFrame(frame);
window.portal = { session, panel, translations, made, camera };
