// Write a feed (continuum.feed/0) for a folder of records: every continuum.content/0 .json file under it, by
// relative path, with the sha256 of its bytes. Host the folder anywhere (GitHub Pages, any https site), then
// register the feed's URL once in catalog/feeds.json (docs/catalog.md#get-listed).
//   node packages/world/bin/write-feed.ts <folder> --publisher "Your name" --game your-game [--out feed.json]
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';
import { FEED_SCHEMA, FEED_LIMITS } from '../src/feed.ts';
import { LIMITS } from '../src/validate.ts';

export function writeFeed(folder: string, opts: { publisher: string; game: string; out?: string }) {
  const out = opts.out ?? join(folder, 'feed.json');
  const files: string[] = [];
  const walk = (d: string) => {
    for (const name of readdirSync(d).sort()) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (name.endsWith('.json') && p !== out) files.push(p);
    }
  };
  walk(folder);
  const records: { url: string; hash: string }[] = [];
  const skipped: string[] = [];
  for (const f of files) {
    const bytes = readFileSync(f);
    let r: any;
    try { r = JSON.parse(bytes.toString('utf8')); } catch { skipped.push(`${f}: not JSON`); continue; }
    if (r?.schema !== 'continuum.content/0') continue; // not a record (a model's sidecar, another feed…)
    if (bytes.length > LIMITS.bytes) { skipped.push(`${f}: over ${LIMITS.bytes} bytes`); continue; }
    if (r.game !== opts.game) { skipped.push(`${f}: game is ${r.game}, not ${opts.game}`); continue; }
    records.push({ url: relative(folder, f).split(sep).join('/'), hash: 'sha256-' + createHash('sha256').update(bytes).digest('base64url') });
  }
  if (records.length > FEED_LIMITS.records) throw new Error(`${records.length} records; a feed lists at most ${FEED_LIMITS.records} (split it in two)`);
  const feed = { feed: FEED_SCHEMA, publisher: opts.publisher, game: opts.game, records };
  writeFileSync(out, JSON.stringify(feed) + '\n'); // compact: the same bytes as the Godot, C++ and C# writers
  return { out, records: records.length, skipped };
}

if (/[\\/]write-feed\.ts$/.test(process.argv[1] ?? "")) {
  const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
  const folder = process.argv[2];
  const publisher = arg('--publisher'), game = arg('--game');
  if (!folder || !publisher || !game) { console.error('usage: write-feed.ts <folder> --publisher "Name" --game slug [--out feed.json]'); process.exit(2); }
  const r = writeFeed(folder, { publisher, game, out: arg('--out') });
  console.log(`wrote ${r.out}: ${r.records} records`);
  for (const s of r.skipped) console.log(`  skipped ${s}`);
}
