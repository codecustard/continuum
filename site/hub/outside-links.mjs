// Builds site/hub/outside/links.json, the hub's cross-links for outside collections, from the saved
// lists and our game manifests. No network. Run daily after outside-snapshot.mjs (feeds workflow).
//   related: "<source>:<id>" -> up to 3 [source, id] from OTHER sources whose names match (src/outside-item.js)
//   takes:   Continuum noun (npc, creature, item, world) -> our games that take that kind of thing in
//   node site/hub/outside-links.mjs           # write it
//   node site/hub/outside-links.mjs --check   # fail if the committed file is stale (CI)
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { cleanItem, related, closeness, kindOf, likeOf } from './src/outside-item.js';

const here = (p) => new URL(p, import.meta.url).pathname;
const root = (p) => new URL(`../../${p}`, import.meta.url).pathname;
const cfg = JSON.parse(readFileSync(here('outside.json'), 'utf8'));
const MAX = 3;

const items = [];
for (const src of cfg.sources.filter((s) => !s.hidden)) {
  let snap; try { snap = JSON.parse(readFileSync(here(src.snapshot), 'utf8')); } catch { continue; }
  for (const [id, name, what, file] of snap.items) {
    if ((src.exclude ?? []).includes(id)) continue;
    const it = cleanItem({ id, name, what, image: /^https:/.test(file) ? file : (snap.image_base ?? '') + file }, src);
    if (it) items.push({ ...it, kind: kindOf(it, src) });
  }
}

// related, across sources only. Index by word so 3,400 × 32 stays small.
const byWord = new Map();
const { words } = await import('./src/outside-item.js');
for (const it of items) for (const w of new Set(words(it.name))) { if (!byWord.has(w)) byWord.set(w, []); byWord.get(w).push(it); }
const links = {};
for (const it of items) {
  const ws = words(it.name);
  const cand = new Set(ws.flatMap((w) => byWord.get(w) ?? []));
  const hits = [...cand].filter((o) => o.source !== it.source && related(it.name, o.name))
    .sort((x, y) => closeness(it.name, x.name) - closeness(it.name, y.name) || x.name.localeCompare(y.name))
    .slice(0, MAX);
  if (hits.length) links[`${it.source}:${it.id}`] = hits.map((o) => [o.source, o.id]);
}

// which of our games take each kind in, from their manifests' eats (`like:<noun>` only; a plain
// "thing" slot takes anything and says nothing useful here)
const AS = { pack: 'in a crew', run: 'as a foe', relic: 'as a relic', world: 'in a world' };
const takes = {};
const hubGames = new Set((JSON.parse(readFileSync(here('hub.json'), 'utf8')).games ?? []).map((g) => g.game));
for (const dir of ['maker/manifests', 'maker/snapshots']) {
  for (const f of readdirSync(root(dir)).filter((f) => f.endsWith('.game.json'))) {
    const m = JSON.parse(readFileSync(root(`${dir}/${f}`), 'utf8'));
    if (!hubGames.has(m.game)) continue; // link only to games that have a page on the hub
    for (const e of m.eats ?? []) for (const from of e.from ?? []) {
      const noun = /^like:(.+)$/.exec(from)?.[1];
      if (!noun) continue;
      takes[noun] ??= [];
      if (!takes[noun].some((t) => t.game === m.game && t.as === (AS[e.id] ?? e.id))) takes[noun].push({ game: m.game, name: m.name, as: AS[e.id] ?? e.id });
    }
  }
}
// kinds the hub can expect to see, so the page doesn't need the mapping
const kinds = [...new Set(items.map((i) => i.kind))].sort();
const out = JSON.stringify({ kinds: Object.fromEntries(kinds.map((k) => [k, likeOf(k)])), takes, related: links }) + '\n';
const file = here('outside/links.json');
if (process.argv.includes('--check')) {
  let cur = ''; try { cur = readFileSync(file, 'utf8'); } catch {}
  if (cur !== out) { console.error('site/hub/outside/links.json is stale: run node site/hub/outside-links.mjs'); process.exit(1); }
  console.log('site/hub/outside/links.json is up to date');
} else {
  writeFileSync(file, out);
  console.log(`links.json: ${Object.keys(links).length} items with related things, ${Object.keys(takes).length} kinds taken by our games (${out.length} bytes)`);
}
