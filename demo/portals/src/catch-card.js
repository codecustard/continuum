// A big "new catch" card that pops up for the player who kept a catch, in their own game (the
// others see them catch it and carry it, not a card: demo/portals/src/actions.js). Each game passes
// its own look (CSS) and its own drawing of the thing (drawArt), so the same take-out record is
// drawn three different ways. What it shows comes from the record: name, size, who, which game,
// and the koi's own component data (suikoi/koi.variety). Animation runs on requestAnimationFrame
// and performance.now, so frame-by-frame recordings capture it.

export const GAME_NAMES = { 'pixel-hop': 'Pixel Hop', 'cozy-island': 'Cozy Island', 'custard-savanna': 'Custard savanna', 'flat-2d': 'Cozy Island', 'custard-3d': '3D view' };
export const gameName = (id) => GAME_NAMES[id] ?? id;

/** Koi colors from the shared component data (the variety travels with the catch). */
export function koiColors(thing) {
  const koi = thing?.components?.['suikoi/koi'];
  const pattern = koi?.variety ?? koi?.pattern ?? (thing?.name ?? '').toLowerCase();
  return {
    kohaku: { body: '#f7f2e6', spots: ['#e0502d', '#e0502d'] },
    sanke: { body: '#f7f2e6', spots: ['#e0502d', '#2a2420'] },
    showa: { body: '#2a2420', spots: ['#e0502d', '#f7f2e6'] },
    ogon: { body: '#f2c14a', spots: ['#ffe08a', '#e0a92a'] },
  }[pattern] ?? { body: '#f7f2e6', spots: ['#e0502d', '#2a2420'] };
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/**
 * mountCatchCard(session, { css, art: { w, h, draw(canvas, thing, t) }, words, hold })
 * words({ self, who, game, name, size }) -> { top, title, sub }
 */
export function mountCatchCard(session, { css, art, words, hold = 6500, place = 'center' }) {
  const root = document.createElement('div');
  root.style.cssText = `position:fixed;left:50%;top:${place === 'top' ? '30%' : '50%'};z-index:50;pointer-events:none;display:none;transform:translate(-50%,-50%)`;
  root.innerHTML = `<div class="cc" style="${css.card}"><div class="cc-top" style="${css.top}"></div><canvas width="${art.w}" height="${art.h}" style="${css.art ?? ''}"></canvas><div class="cc-title" style="${css.title}"></div><div class="cc-sub" style="${css.sub}"></div></div>`;
  document.body.appendChild(root);
  const canvas = root.querySelector('canvas');
  let shown = null; // { t0, thing }

  function show(rec, self) {
    const thing = rec.body?.thing ?? {};
    const size = rec.body?.size ?? thing.components?.size;
    const w = words({ self, who: rec.origin?.author ?? 'someone', game: gameName(rec.game), name: rec.body?.variant ?? thing.name ?? thing.is, size: size ? `${size.value} ${size.unit}` : '' });
    root.querySelector('.cc-top').innerHTML = esc(w.top);
    root.querySelector('.cc-title').innerHTML = esc(w.title);
    root.querySelector('.cc-sub').innerHTML = esc(w.sub);
    shown = { t0: performance.now(), thing };
    root.style.display = 'block';
  }
  session.on('took', ({ record, self }) => { if (self) show(record, self); });

  function frame() {
    if (shown) {
      const t = performance.now() - shown.t0;
      if (t > hold) { root.style.display = 'none'; shown = null; }
      else {
        // pop in with a little overshoot, then float; fade out at the end
        const k = Math.min(1, t / 420);
        const c1 = 1.70158, c3 = c1 + 1; // ease-out-back
        const s = k < 1 ? 1 + c3 * (k - 1) ** 3 + c1 * (k - 1) ** 2 : 1 + Math.sin((t - 420) / 500) * 0.012;
        const out = Math.max(0, (t - (hold - 400)) / 400);
        root.style.transform = `translate(-50%,-50%) scale(${Math.max(0.05, s) * (1 - out * 0.2)})`;
        root.style.opacity = String(1 - out);
        art.draw(canvas, shown.thing, t);
      }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return { show };
}
