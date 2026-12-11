// Builds site/hub/hub.json for the hub page: catalog + layout drawings + lineage + conformance + latest loop run.
//   node catalog/hub.ts   (after catalog/build.ts; the page is site/hub/index.html)
import { readFileSync, writeFileSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { meaning } from '../packages/world/src/index.ts';
const R = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
// CATALOG_OUT / HUB_OUT: build from and to other paths (the draft 0001 demo builds a local-only hub this way)
const cat = JSON.parse(readFileSync(process.env.CATALOG_OUT ?? `${R}/site/catalog.json`, 'utf8'));
const src = JSON.parse(readFileSync(`${R}/catalog/sources.json`, 'utf8')).records;
const blobOf = (ref: string) => ref.startsWith('walrus:') ? ref.slice(7) : src.find((s: any) => `sui:${s.sui}` === ref)?.walrus;
const AGG = 'https://aggregator.walrus-testnet.walrus.space/v1/blobs/';
const tmp = join(mkdtempSync(join(tmpdir(), 'hub-')), 'w.svg');
const records = cat.records.map((r: any) => {
  const blob = blobOf(r.ref);
  // feed records are snapshotted under catalog/feeds/<id>/records/<hash>.json (catalog/pull.ts)
  const FEEDS_DIR = (process.env.CATALOG_FEEDS_DIR ?? `${R}/catalog/feeds/`).replace(/\/?$/, '/');
  const file = r.feed ? `${FEEDS_DIR}${r.feed}/records/${String(r.hash).slice(7)}.json` : blob && `${R}/catalog/records/${blob}.json`;
  const out: any = { ...r, blob };
  if (file && existsSync(file)) {
    const rec = JSON.parse(readFileSync(file, 'utf8'));
    if (r.kind === 'world' && !r.chunk_of) {
      try { execFileSync('node', [`${R}/packages/world/bin/expect.ts`, file, '--svg', tmp]); out.svg = readFileSync(tmp, 'utf8').replace(/<\?xml[^>]*>/, ''); } catch {}
      out.placesList = (rec.body?.places ?? []).slice(0, 20).map((p: any) => ({ id: p.id, name: p.name, things: (p.things ?? []).length }));
      out.doors = (rec.body?.doors ?? []).filter((d: any) => d.link).map((d: any) => d.link.world);
    }
    if (r.kind === 'thing') {
      const t = rec.body.thing;
      // size from meaning() (packages/world), and a colour for a stand-in tile: the thing's first palette colour
      out.thing = { is: t.is, like: t.like, description: t.description, model: t.components?.model, size_class: meaning(t).size_class, color: Array.isArray(t.hints?.palette) ? t.hints.palette[0] : undefined };
    }
    if (r.kind === 'takeout') out.body = JSON.stringify(rec.body).slice(0, 400);
    if (r.kind === 'pack' && Array.isArray(rec.body?.characters)) {
      // character art: the record's assets map each art reference to a Walrus blob id (docs/games/every-one-counts.md)
      const assets = rec.assets ?? {};
      const art = (a: unknown) => { const id = typeof a === 'string' ? assets[a] : undefined; return typeof id === 'string' && /^[A-Za-z0-9_-]{43}$/.test(id) ? AGG + id : null; };
      out.pack = {
        one: String(rec.body.one ?? '').slice(0, 40), ones: String(rec.body.ones ?? '').slice(0, 40), blurb: String(rec.body.blurb ?? '').slice(0, 300),
        characters: rec.body.characters.slice(0, 40).map((c: any) => ({ name: String(c?.name ?? '').slice(0, 60), ability: String(c?.ability ?? '').slice(0, 30), art: art(c?.art) })),
      };
    }
    if (r.kind === 'run' && rec.body?.file) {
      const f = rec.body.file;
      const assets = rec.assets ?? {};
      const art = (a: unknown) => { const id = typeof a === 'string' ? assets[a] : undefined; return typeof id === 'string' && /^[A-Za-z0-9_-]{43}$/.test(id) ? AGG + id : null; };
      out.run = { blurb: String(rec.body.blurb ?? '').slice(0, 300), boss: f.boss?.name ?? '', waves: (f.waves ?? []).slice(0, 8).map((w: any) => String(w.name ?? '').slice(0, 80)),
        foes: (Array.isArray(f.foes) ? f.foes : []).slice(0, 12).map((x: any) => ({ name: String(x?.name ?? '').slice(0, 40), art: art(x?.art) })).filter((x: any) => x.art) };
    }
  }
  return out;
});
const lighthouse = 'img/lighthouse.png';
const museum = 'img/hiili-museum.jpg';
for (const r of records) { if (r.name === 'Little lighthouse') r.img = lighthouse; if (r.game === 'hiili' && r.name === 'Hiili') r.img = museum; }
const md = readFileSync(`${R}/conformance/README.md`, 'utf8');
const rows = md.split('## Who passes what')[1].split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| ---'));
const head = rows[0].split('|').slice(1, -1).map((s) => s.trim());
const conf = rows.slice(1).map((l) => { const c = l.split('|').slice(1, -1).map((s) => s.trim().replace(/`/g, '')); return { name: c[0], cells: c.slice(2) }; });
const loop = JSON.parse(readFileSync(`${R}/evals/loop/runs/latest.json`, 'utf8'));
const commit = execFileSync('git', ['-C', R, 'rev-parse', '--short', 'HEAD']).toString().trim();
const publishers = JSON.parse(readFileSync(`${R}/catalog/publishers.json`, 'utf8')).games;
// game pages are built from what each game published; catalog/games.json only adds an optional name, line and play links
const info = JSON.parse(readFileSync(`${R}/catalog/games.json`, 'utf8'));
const KINDS = ['pack', 'run', 'world', 'thing', 'takeout'];
const games = Object.entries(records.reduce((m: any, r: any) => ((m[r.game] ??= []).push(r), m), {})).map(([g, rs]: [string, any]) => {
  const shown = rs.filter((r: any) => r.latest && !r.chunk_of);
  const counts: Record<string, number> = {};
  for (const r of shown) counts[r.kind] = (counts[r.kind] ?? 0) + 1;
  const i = info.games[g] ?? {};
  return {
    game: g, name: String(i.name ?? g), about: String(i.about ?? ''), play: (i.play ?? []).filter((p: any) => Array.isArray(p) && /^(https:\/\/|\.\.\/)/.test(String(p[1]))),
    outside: !!i.outside, publisher: publishers[g]?.publisher ?? null,
    counts: Object.fromEntries(KINDS.filter((k) => counts[k]).map((k) => [k, counts[k]]).concat(Object.entries(counts).filter(([k]) => !KINDS.includes(k)))),
    last: rs.map((r: any) => r.published).sort().pop(),
  };
}).sort((a, b) => (a.last < b.last ? 1 : -1));
writeFileSync(process.env.HUB_OUT ?? `${R}/site/hub/hub.json`, JSON.stringify({
  updated: cat.updated, commit, records, publishers, games, readers: info.readers ?? [],
  sections: head.slice(2), conf,
  loop: { commit: loop.commit, graded: loop.graded, fixes: loop.fixes_in_review ?? 0, results: loop.results.map((r: any) => ({ task: r.task, passed: r.passed, total: r.total })) },
}));
console.log(records.length, records.filter((r: any) => r.svg).length, 'svgs', conf.length, 'impls');
