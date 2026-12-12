// Pulls every registered feed (catalog/feeds.json) and snapshots its records (network). A scheduled CI job runs
// this daily, then catalog/build.ts; docs/catalog.md#get-listed. Never fails the build: a feed or record that
// can't be fetched or doesn't validate is skipped and reported, and the last good snapshot of that feed stays.
//   node catalog/pull.ts
// Local test: CATALOG_FEEDS=<feeds.json> CATALOG_FEEDS_DIR=<dir> CATALOG_ALLOW_LOCAL=1 (file: and http://localhost feeds).
// Behind a proxy: NODE_USE_ENV_PROXY=1.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { checkFeed, checkRegistration, checkPublisher, FEED_LIMITS, LIMITS, checkAnyRecord, refRequest, suiBlob } from '../packages/world/src/index.ts';

const FEEDS = process.env.CATALOG_FEEDS ?? new URL('feeds.json', import.meta.url).pathname;
const DIR = (process.env.CATALOG_FEEDS_DIR ?? new URL('feeds/', import.meta.url).pathname).replace(/\/?$/, '/');
const ALLOW_LOCAL = process.env.CATALOG_ALLOW_LOCAL === '1';
const AGG = process.env.WALRUS_AGGREGATOR ?? 'https://aggregator.walrus-testnet.walrus.space';

async function get(url: string, cap: number): Promise<Buffer> {
  if (url.startsWith('file:')) {
    if (!ALLOW_LOCAL) throw new Error('file: feeds only in local tests');
    const b = readFileSync(new URL(url));
    if (b.length > cap) throw new Error(`${b.length} bytes, cap ${cap}`);
    return b;
  }
  const r = await fetch(url, { signal: AbortSignal.timeout(20_000), redirect: 'follow' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const len = Number(r.headers.get('content-length') ?? 0);
  if (len > cap) throw new Error(`${len} bytes, cap ${cap}`);
  const b = Buffer.from(await r.arrayBuffer());
  if (b.length > cap) throw new Error(`${b.length} bytes, cap ${cap}`);
  return b;
}
async function getRef(ref: string): Promise<Buffer> {
  const q = refRequest(ref);
  if (!q.ok) throw new Error(q.error);
  if (q.step === 'record') return get(q.url, LIMITS.bytes);
  const answer = await fetch(q.url, { method: q.method, headers: q.headers, body: q.body, signal: AbortSignal.timeout(20_000) });
  const blob = suiBlob(await answer.text());
  if (!blob.ok) throw new Error(blob.error);
  return getRef(blob.ref);
}
const sha = (b: Buffer) => 'sha256-' + createHash('sha256').update(b).digest('base64url');

type Reg = { id: string; url: string; publisher: string; game: string };
// One publisher list: a feed's game and publisher must be in publishers.json (CATALOG_PUBLISHERS: another list, local tests).
const PUBLISHERS = JSON.parse(readFileSync(process.env.CATALOG_PUBLISHERS ?? new URL('./publishers.json', import.meta.url), 'utf8'));
const regs: Reg[] = existsSync(FEEDS) ? JSON.parse(readFileSync(FEEDS, 'utf8')).feeds : [];
let total = 0, kept = 0;
for (const reg of regs) {
  const t0 = Date.now();
  const dir = `${DIR}${reg.id}/`;
  const statePath = `${dir}state.json`;
  const prev = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : { entries: {} };
  const report: { listed: number; kept: number; skipped: { source: string; why: string }[]; changed: string[]; error?: string } = { listed: 0, kept: 0, skipped: [], changed: [] };
  try {
    const regErrors = ALLOW_LOCAL ? checkPublisher(reg, PUBLISHERS) : checkRegistration(reg, PUBLISHERS);
    if (regErrors.length) throw new Error(`registration: ${regErrors.join('; ')}`);
    const feedUrl = reg.url.startsWith('walrus:') ? `${AGG}/v1/blobs/${reg.url.slice(7)}` : reg.url;
    if (!/^https:\/\//.test(feedUrl) && !(ALLOW_LOCAL && /^(file:|http:\/\/(localhost|127\.0\.0\.1)[:/])/.test(feedUrl))) throw new Error('feed URL must be https or walrus:');
    let feed: any;
    try { feed = JSON.parse((await get(feedUrl, FEED_LIMITS.feedBytes)).toString('utf8')); } catch (e) { throw new Error(`feed: ${(e as Error).message}`); }
    const c = checkFeed(feed, feedUrl, { allowLocal: ALLOW_LOCAL });
    if (!c.ok) throw new Error(`feed: ${c.errors.join('; ')}`);
    if (feed.game !== reg.game) throw new Error(`feed says game "${feed.game}"; it is registered for "${reg.game}"`);
    if (feed.publisher !== reg.publisher) throw new Error(`feed says publisher "${feed.publisher}"; it is registered for "${reg.publisher}"`);
    for (const s of c.skipped) report.skipped.push({ source: `records[${s.entry}]`, why: s.why });
    report.listed = c.sources.length;
    const entries: Record<string, any> = {};
    const queue = [...c.sources];
    const work = async () => {
      for (let s = queue.shift(); s; s = queue.shift()) {
        try {
          const bytes = s.url ? await get(s.url, LIMITS.bytes) : await getRef(s.ref!);
          const hash = sha(bytes);
          if (s.hash && s.hash !== hash) throw new Error('bytes differ from the hash in the feed');
          let r: any;
          try { r = JSON.parse(bytes.toString('utf8')); } catch { throw new Error('not JSON'); }
          if (r?.game !== reg.game) throw new Error(`game is "${r?.game}", not "${reg.game}"`);
          if (r?.kind === 'world' && r.body?.chunk) throw new Error('a chunk: list its main world instead');
          const v = checkAnyRecord(r);
          if (!v.ok) throw new Error(`invalid ${r?.kind}: ${v.errors[0]}`);
          mkdirSync(`${dir}records`, { recursive: true });
          writeFileSync(`${dir}records/${hash.slice(7)}.json`, bytes);
          const old = prev.entries[s.source];
          const changed = old && old.hash !== hash;
          if (changed) report.changed.push(s.source);
          entries[s.source] = changed ? { hash, previous: [old.hash, ...(old.previous ?? [])].slice(0, 8) } : old ?? { hash };
        } catch (e) {
          report.skipped.push({ source: s.source, why: (e as Error).message });
          // a record that was fine before keeps its last good snapshot until the feed's copy is good again
          if (prev.entries[s.source]) entries[s.source] = prev.entries[s.source];
        }
      }
    };
    await Promise.all(Array.from({ length: 8 }, work));
    const sorted = Object.fromEntries(Object.keys(entries).sort().map((k) => [k, entries[k]]));
    report.kept = Object.keys(sorted).length;
    // snapshots nothing points at any more are removed (history keeps only hashes)
    const live = new Set(Object.values(sorted).map((e: any) => `${e.hash.slice(7)}.json`));
    if (existsSync(`${dir}records`)) for (const f of readdirSync(`${dir}records`)) if (!live.has(f)) rmSync(`${dir}records/${f}`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(statePath, JSON.stringify({ feed: reg.url, publisher: reg.publisher, game: reg.game, entries: sorted }, null, 1) + '\n');
  } catch (e) {
    report.error = (e as Error).message; // the last good state stays as it was
  }
  total += report.listed; kept += report.kept;
  console.log(`${report.error ? 'FAIL' : 'ok  '} ${reg.id}: ${report.kept}/${report.listed} records kept, ${report.skipped.length} skipped, ${report.changed.length} changed in place (${((Date.now() - t0) / 1000).toFixed(1)} s)${report.error ? ` - ${report.error}` : ''}`);
  for (const s of report.skipped.slice(0, 20)) console.log(`       skipped ${s.source}: ${s.why}`);
  if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, `- ${reg.id}: ${report.kept}/${report.listed} kept, ${report.skipped.length} skipped${report.error ? `, error: ${report.error}` : ''}\n`, { flag: 'a' });
}
console.log(`feeds: ${regs.length} pulled, ${kept}/${total} records kept`);
