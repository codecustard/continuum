// Run a continuum.source/0 mapping. Reads the game's public data now; writes or serves records. packages/source/README.md
//   node packages/source/bin/source.ts <x.source.json> --check            # check the mapping only, no network
//   node packages/source/bin/source.ts <x.source.json> --out <dir>        # records per feed + feed.json + catalog.json + attachments
//   node packages/source/bin/source.ts <x.source.json> --serve 8790       # live on 127.0.0.1: /catalog.json, /<feed>/<id>.json; nothing stored
//   [--sample 20]  only the first N records per feed    [--hooks <file.ts>]  code for data a mapping can't describe (yours; it runs)
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'node:http';
import { runSource, checkSource, catalogFor, type RunResult } from '../src/runner.ts';
import { writeFeed } from '../../world/bin/write-feed.ts';

const argv = process.argv.slice(2);
const arg = (k: string) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
const file = argv.find((a) => a.endsWith('.json'));
if (!file) { console.error('usage: source.ts <x.source.json> --check | --out <dir> | --serve <port> [--sample N] [--hooks file.ts]'); process.exit(2); }
const source = JSON.parse(readFileSync(file, 'utf8'));
const problems = checkSource(source);
if (problems.length) { for (const p of problems) console.error('bad mapping:', p); process.exit(1); }
if (argv.includes('--check')) { console.log(`ok   ${file} (${(source.things ?? []).length} thing mappings, ${(source.hooks ?? []).length} hooks)`); process.exit(0); }

// hooks are code: only ever loaded when named on the command line, never because a mapping asks
const hooksFile = arg('--hooks');
if (hooksFile && !existsSync(hooksFile)) { console.error(`no such hooks file: ${hooksFile}`); process.exit(2); }
const hooks = hooksFile ? (await import(pathToFileURL(resolve(hooksFile)).href)).hooks ?? {} : {};
const sample = arg('--sample') ? Number(arg('--sample')) : undefined;
const UA = { 'user-agent': 'continuum-source (read-only)' };
const fetchOnce: any = (u: string, init?: any) => fetch(u, { ...init, headers: { ...UA, ...(init?.headers ?? {}) }, signal: AbortSignal.timeout(30_000) });

async function run(): Promise<RunResult> {
  const r = await runSource(source, { fetch: fetchOnce, hooks });
  if (sample) { const seen: Record<string, number> = {}; r.records = r.records.filter(({ feed }) => (seen[feed] = (seen[feed] ?? 0) + 1) <= sample); }
  return r;
}
const summary = (r: RunResult) => `${r.records.length} records (${Object.entries(r.counts).map(([k, v]) => `${k} ${v}`).join(', ')}), ${r.invalid.length} left out${Object.keys(r.attachments).length ? `, attachments: ${Object.keys(r.attachments).join(', ')}` : ''}`;

if (arg('--out')) {
  const out = resolve(arg('--out')!);
  const r = await run();
  if (!r.records.length) { console.error(`${source.name}: 0 records. Left out:`); for (const b of r.invalid.slice(0, 10)) console.error('  ', b); process.exit(1); }
  rmSync(out, { recursive: true, force: true });
  for (const { feed, record } of r.records) { mkdirSync(join(out, feed), { recursive: true }); writeFileSync(join(out, feed, `${record.id}.json`), JSON.stringify(record, null, 2) + '\n'); }
  for (const f of new Set(r.records.map((x) => x.feed))) writeFeed(join(out, f), { publisher: source.author, game: source.game });
  for (const [n, v] of Object.entries(r.attachments)) writeFileSync(join(out, n), JSON.stringify(v, null, 1) + '\n');
  writeFileSync(join(out, 'catalog.json'), JSON.stringify(catalogFor(source, r, (feed, rec) => pathToFileURL(join(out, feed, `${rec.id}.json`)).href), null, 1) + '\n');
  console.log(`${source.name}: ${summary(r)} → ${out}`);
  for (const b of r.invalid.slice(0, 10)) console.log('  left out', b);
} else if (arg('--serve')) {
  const port = Number(arg('--serve')), base = `http://127.0.0.1:${port}`, ttl = Number(source.cache_minutes ?? 10) * 60e3;
  let cur: { at: number; p: Promise<RunResult> } | null = null;
  const view = () => { if (!cur || Date.now() - cur.at > ttl) { const p = run(); cur = { at: Date.now(), p }; p.catch(() => { cur = null; }); } return cur.p; };
  createServer(async (req, res) => {
    const send = (code: number, body: string, type = 'application/json; charset=utf-8') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
    const path = new URL(req.url ?? '/', base).pathname;
    try {
      const r = await view();
      if (path === '/catalog.json') return send(200, JSON.stringify(catalogFor(source, r, (feed, rec) => `${base}/${feed}/${rec.id}.json`), null, 1));
      const m = /^\/([a-z0-9-]+)\/([A-Za-z0-9._-]+)\.json$/.exec(path);
      const hit = m && r.records.find((x) => x.feed === m[1] && x.record.id === m[2]);
      if (hit) return send(200, JSON.stringify(hit.record, null, 1));
      const a = path.slice(1);
      if (Object.hasOwn(r.attachments, a)) return send(200, JSON.stringify(r.attachments[a], null, 1));
      send(404, 'not found\n', 'text/plain');
    } catch (e) { send(502, `source unavailable: ${(e as Error).message}\n`, 'text/plain'); }
  }).listen(port, '127.0.0.1', () => console.log(`${source.name} (live, nothing stored): ${base}/catalog.json`));
} else { console.error('give --check, --out <dir> or --serve <port>'); process.exit(2); }
