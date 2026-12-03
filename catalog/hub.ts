// Builds site/hub/hub.json for the hub page: catalog + layout drawings + lineage + conformance + latest loop run.
//   node catalog/hub.ts   (after catalog/build.ts; the page is site/hub/index.html)
import { readFileSync, writeFileSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
const R = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const cat = JSON.parse(readFileSync(`${R}/site/catalog.json`, 'utf8'));
const src = JSON.parse(readFileSync(`${R}/catalog/sources.json`, 'utf8')).records;
const blobOf = (ref: string) => ref.startsWith('walrus:') ? ref.slice(7) : src.find((s: any) => `sui:${s.sui}` === ref)?.walrus;
const tmp = join(mkdtempSync(join(tmpdir(), 'hub-')), 'w.svg');
const records = cat.records.map((r: any) => {
  const blob = blobOf(r.ref);
  const file = blob && `${R}/catalog/records/${blob}.json`;
  const out: any = { ...r, blob };
  if (file && existsSync(file)) {
    const rec = JSON.parse(readFileSync(file, 'utf8'));
    if (r.kind === 'world' && !r.chunk_of) {
      try { execFileSync('node', [`${R}/packages/world/bin/expect.ts`, file, '--svg', tmp]); out.svg = readFileSync(tmp, 'utf8').replace(/<\?xml[^>]*>/, ''); } catch {}
      out.placesList = (rec.body?.places ?? []).slice(0, 20).map((p: any) => ({ id: p.id, name: p.name, things: (p.things ?? []).length }));
      out.doors = (rec.body?.doors ?? []).filter((d: any) => d.link).map((d: any) => d.link.world);
    }
    if (r.kind === 'thing') out.thing = { is: rec.body.thing.is, like: rec.body.thing.like, description: rec.body.thing.description, model: rec.body.thing.components?.model };
    if (r.kind === 'takeout') out.body = JSON.stringify(rec.body).slice(0, 400);
    if (r.kind === 'run' && rec.body?.file) {
      const f = rec.body.file;
      out.run = { blurb: String(rec.body.blurb ?? '').slice(0, 300), boss: f.boss?.name ?? '', waves: (f.waves ?? []).slice(0, 8).map((w: any) => String(w.name ?? '').slice(0, 80)) };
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
writeFileSync(`${R}/site/hub/hub.json`, JSON.stringify({
  updated: cat.updated, commit, records, publishers,
  sections: head.slice(2), conf,
  loop: { commit: loop.commit, graded: loop.graded, fixes: loop.fixes_in_review ?? 0, results: loop.results.map((r: any) => ({ task: r.task, passed: r.passed, total: r.total })) },
}));
console.log(records.length, records.filter((r: any) => r.svg).length, 'svgs', conf.length, 'impls');
