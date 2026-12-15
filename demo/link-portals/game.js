// A tiny walk-around game for the link-portal demo. Each page calls startGame() with its own look and exits.
// Everything that crosses between games goes through the drop-in script: readPortal, exitUrl, returnUrl, loadCarry.
import { readPortal, exitUrl, returnUrl, loadCarry, makePass, verifyPass, NonceCache } from '../../packages/link-portal/dist/link-portal.js';
import { signingKey, manifestFor, seenStore } from './demo-keys.js';

const KOI = 'walrus:UaMCwp4_ETf5siIOkwxbv-0rhDx9M5uapUXyrhrAX3M'; // a koi take-out from the portals demo (Showa, 22 cm)

export function startGame({ game, title, ground, exits }) {
  const self = location.origin + location.pathname;
  const arrived = readPortal(location.search);
  const cv = document.querySelector('canvas'), g = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  const me = { x: W / 2, y: H / 2, color: arrived.color ?? '#ffffff', name: arrived.username ?? 'pip', speed: arrived.speed ?? 3, carry: arrived.carry };
  const state = () => ({ username: me.name, color: me.color, speed: me.speed, carry: me.carry, extra: arrived.extra });
  // a pass for one trip, signed by this game (draft 0016); a real game signs on its server
  const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'guest';
  const passFor = async (to) => makePass({ name: slug(me.name), from: game, to, carry: me.carry, key: await signingKey(game) });
  const leave = () => { try { sessionStorage.setItem('link-portal-demo-home:' + game, me.name); } catch {} };
  const portals = exits.map((e) => ({ ...e, url: async () => leave() ?? exitUrl(new URL(e.to, location.href).href, { ...state(), pass: await passFor(e.game) }, self) }));
  if (returnUrl(arrived, self)) {
    const from = new URL(arrived.ref);
    const name = from.pathname.split('/').pop().replace('.html', '') || from.host;
    portals.push({ x: 60, y: H / 2, label: `Back to ${name}`, ret: true,
      url: async () => returnUrl({ ...arrived, ...state(), portal: true, ref: arrived.ref }, self) });
    me.x = 120; me.y = H / 2; // spawn out of the return portal: no start screen
  }

  // the panel: who arrived, and what they carried (checked, with its credit)
  const panel = document.getElementById('arrival');
  const line = (t, cls) => { const p = document.createElement('p'); p.textContent = t; if (cls) p.className = cls; panel.append(p); return p; };
  if (arrived.portal) {
    const who = line(`${me.name} arrived through a link portal${arrived.ref ? ` from ${new URL(arrived.ref).host}` : ''}. Checking their pass…`);
    const seen = seenStore(NonceCache);
    verifyPass(arrived.pass, { self: [game, location.origin], manifestFor, seen: seen.cache, allow: ['pond', 'meadow'] }).then((v) => {
      if (v.ok) {
        seen.remember(v.from, arrived.pass); me.home = v.from; me.name = v.name;
        who.textContent = `Welcome, ${v.who}: verified by the ${v.from}'s game key.`;
        if (arrived.carry && v.carry !== arrived.carry) line('(The carried record is not the one their game signed for this trip.)', 'dim');
      } else {
        let mine = null; try { mine = sessionStorage.getItem('link-portal-demo-home:' + game); } catch {}
        if (v.reason === 'no-pass' && mine) { me.name = mine; me.home = game; who.textContent = `Welcome back, ${mine}@${game}: your own player, no pass needed at home.`; }
        else { who.textContent = `${me.name} arrived as an anonymous guest (pass: ${v.reason}).`; who.className = 'warn'; }
      }
    });
    if (arrived.carry) {
      const p = line('Checking what they carried…', 'dim');
      loadCarry(arrived.carry).then((r) => {
        if (r.ok) {
          p.textContent = `Carrying: ${r.record.name} (${r.record.kind} from ${r.record.game}).`; p.className = '';
          const extra = r.credit.credit.length ? ` · with ${r.credit.credit.map((c) => c.name).join(', ')}` : '';
          line(`By ${r.credit.author}${r.credit.license ? ` · ${r.credit.license}` : ''}${extra}.`, 'dim');
          me.carried = r.record.name;
        } else {
          p.textContent = `Arrived empty-handed: the carried record didn't check out (${r.error}).`; p.className = 'warn';
          me.carry = undefined;
        }
      });
    }
  } else line('Walk into a ring. Arrow keys or WASD, or tap where to go.', 'dim');

  // start-page controls: colour, and whether to carry the koi
  const pick = document.getElementById('pick');
  if (pick) for (const c of ['#ff8800', '#3b82f6', '#22c55e', '#e11d48', '#ffffff']) {
    const b = document.createElement('button'); b.style.background = c; b.setAttribute('aria-label', `Colour ${c}`);
    b.onclick = () => { me.color = c; }; pick.append(b);
  }
  const box = document.getElementById('carry');
  if (box) {
    box.checked = !arrived.portal || !!me.carry;
    if (box.checked) me.carry = me.carry ?? KOI;
    box.onchange = () => { me.carry = box.checked ? KOI : undefined; };
  }

  const keys = new Set(); let target = null, leaving = false; const t0 = performance.now();
  addEventListener('keydown', (e) => { keys.add(e.key.toLowerCase()); target = null; });
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  cv.addEventListener('pointerdown', (e) => { const r = cv.getBoundingClientRect(); target = { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; });

  function step(t) {
    let dx = 0, dy = 0;
    if (keys.has('arrowleft') || keys.has('a')) dx--;
    if (keys.has('arrowright') || keys.has('d')) dx++;
    if (keys.has('arrowup') || keys.has('w')) dy--;
    if (keys.has('arrowdown') || keys.has('s')) dy++;
    if (target) { dx = target.x - me.x; dy = target.y - me.y; if (Math.hypot(dx, dy) < 3) { target = null; dx = dy = 0; } }
    const n = Math.hypot(dx, dy);
    if (n) { const v = 1 + me.speed * 0.6; me.x = Math.max(12, Math.min(W - 12, me.x + dx / n * v)); me.y = Math.max(12, Math.min(H - 12, me.y + dy / n * v)); }
    for (const p of portals) {
      if (leaving || (p.ret && t - t0 < 800)) continue;
      if (Math.hypot(p.x - me.x, p.y - me.y) < 26) { leaving = true; p.url().then((u) => { location.href = u; }); }
    }
  }
  function draw(t) {
    ground(g, W, H, t);
    for (const p of portals) {
      g.save(); g.translate(p.x, p.y);
      g.strokeStyle = p.ret ? '#fde047' : '#c084fc'; g.lineWidth = 5;
      g.beginPath(); g.ellipse(0, 0, 22, 30, 0, 0, Math.PI * 2); g.stroke();
      g.globalAlpha = 0.25 + 0.15 * Math.sin(t / 300); g.fillStyle = g.strokeStyle; g.fill(); g.globalAlpha = 1;
      g.fillStyle = '#fff'; g.font = '600 13px system-ui'; g.textAlign = 'center'; g.fillText(p.label, 0, -40);
      g.restore();
    }
    g.fillStyle = me.color; g.strokeStyle = '#0006'; g.lineWidth = 2;
    g.beginPath(); g.arc(me.x, me.y, 11, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#fff'; g.font = '12px system-ui'; g.textAlign = 'center';
    g.fillText(me.home ? `${me.name}@${me.home}` : me.name, me.x, me.y - 18);
    if (me.carried) g.fillText(me.carried, me.x, me.y + 28);
  }
  function loop(t) { step(t); draw(t); requestAnimationFrame(loop); }
  document.title = title;
  requestAnimationFrame(loop);
  return { me, portals, arrived };
}
