// Credits for a made game: one line per ingredient, from its own origin, license and origin.credit
// (draft 0011). Text in records is data: names are trimmed, never followed.
//   creditsFor([{ ref, record, role? }]) -> [{ name, for, game?, license, link? }]

const clip = (s, n) => String(s ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, n);

export function creditsFor(ingredients) {
  const out = [];
  const seen = new Set();
  const add = (c) => {
    const key = `${c.name}|${c.for}|${c.link ?? ''}`;
    if (!c.name || seen.has(key)) return;
    seen.add(key);
    out.push(c);
  };
  for (const { ref, record: r, role } of ingredients) {
    if (!r || r.schema !== 'continuum.content/0') continue;
    const what = `${role ?? r.kind}: ${clip(r.name, 80)}`;
    const origin = r.origin ?? {};
    // the author; an outside source named by the parent (github:owner:repo) is the author's home
    add({ name: clip(origin.author, 120), for: what, game: clip(origin.game ?? r.game, 64), license: r.license ?? 'none (ask)', ...(ref ? { link: ref } : {}) });
    for (const c of Array.isArray(origin.credit) ? origin.credit.slice(0, 16) : []) {
      if (c && typeof c.name === 'string') add({ name: clip(c.name, 120), for: `${what}${c.role ? ` (${clip(c.role, 40)})` : ''}`, ...(c.game ? { game: clip(c.game, 64) } : {}), license: r.license ?? 'none (ask)', ...(typeof c.link === 'string' ? { link: clip(c.link, 256) } : {}) });
    }
    const gh = /^github:([a-z0-9-]{1,39}):([a-z0-9._-]{1,100})$/i.exec(origin.parent ?? '');
    if (gh) add({ name: clip(gh[1], 40), for: 'the original source', license: r.license ?? 'none (ask)', link: `https://github.com/${gh[1]}/${gh[2]}` });
  }
  return out;
}

/** Which ingredients may be used at all: "ask" (or no license) can't go into a made game. */
export function usable(ingredients, reuseOf) {
  return ingredients.map((i) => ({ ...i, reuse: reuseOf(i.record?.license) })).map((i) => ({ ...i, ok: i.reuse !== 'ask' }));
}
