// Usage: node bin/validate.ts <record.json | continuum.game.json | feed.json | config.json | folder> [...] [--report [--ref walrus:<blobId>] [--epoch <end epoch>]]
//   No clone needed: npx -y github:codecustard/continuum validate <files or folders>
//   A folder: every .json under it that is a record, a feed or a game manifest (other JSON, like model sidecars, is skipped).
//   A config (what a game eats, docs/games.md) is checked against the game's manifest: --manifest <file> [--eats <id>], or the
//   continuum.game.json next to the config or in the current folder. A feed (continuum.feed/0) is checked, with its hashes.
//   --report: after an ok, print the "What just happened" block (AGENTS.md#what-just-happened) for the user.
// Checked by `kind`: world (and chunks), thing and encounter (draft 0007) records in full; any other kind (run, pack, takeout…) has a
// game-defined body, so only its envelope is checked (docs/content.md#limits).
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkRecordText, validateGameManifest, checkConfig, checkFeed, FEED_SCHEMA, whatHappened } from '../src/index.ts';

/** Is this parsed JSON something validate checks when found in a folder? */
const checkable = (r: any) => r && typeof r === 'object' && (r.schema === 'continuum.content/0' || r.feed === FEED_SCHEMA || r.manifest === 'continuum.game/0');

/** Validate files and folders; prints one line per file, returns the number that failed. */
export function validateMain(args: string[]): number {
  const opt = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const given = args.filter((a, i) => !a.startsWith('--') && !['--ref', '--epoch', '--manifest', '--eats'].includes(args[i - 1]));
  const files: string[] = [];
  let other = 0;
  for (const g of given) {
    if (!existsSync(g)) { console.log(`FAIL ${g}: no such file or folder`); files.push(''); continue; }
    if (!statSync(g).isDirectory()) { files.push(g); continue; }
    const walk = (d: string) => {
      for (const name of readdirSync(d).sort()) {
        if (name.startsWith('.') || name === 'node_modules') continue;
        const p = join(d, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (name.endsWith('.json')) {
          let r: any; try { r = JSON.parse(readFileSync(p, 'utf8')); } catch { /* not JSON: not ours */ }
          if (checkable(r)) files.push(p); else other++;
        }
      }
    };
    walk(g);
  }
  let bad = files.filter((f) => !f).length;
  for (const f of files) {
    if (!f) continue;
    const text = readFileSync(f, 'utf8');
    let rec: any;
    try { rec = JSON.parse(text); } catch { /* parseWorld reports bad JSON */ }
    if (rec?.manifest === 'continuum.game/0') { // a game manifest (docs/games.md), not a record
      const m = validateGameManifest(rec);
      console.log(`${m.ok ? 'ok  ' : 'FAIL'} ${f} (game manifest)`);
      for (const e of m.errors) console.log(`  error   ${e.path}: ${e.message}`);
      for (const w of m.warnings) console.log(`  warning ${w.path}: ${w.message}`);
      if (!m.ok) bad++;
      continue;
    }
    if (rec?.feed === FEED_SCHEMA) { // a feed: its shape, then every local entry's bytes against its hash
      const f2 = checkFeed(rec, pathToFileURL(resolve(f)).href, { allowLocal: true });
      const errs = [...f2.errors];
      for (const e of rec.records ?? []) {
        if (typeof e?.url !== 'string' || /^[a-z]+:/.test(e.url)) continue;
        const p = join(dirname(f), e.url);
        if (!existsSync(p)) { errs.push(`${e.url}: missing`); continue; }
        const h = 'sha256-' + createHash('sha256').update(readFileSync(p)).digest('base64url');
        if (e.hash && h !== e.hash) errs.push(`${e.url}: hash differs (file changed after the feed was written: run write-feed again)`);
      }
      console.log(`${errs.length ? 'FAIL' : 'ok  '} ${f} (feed: ${(rec.records ?? []).length} records)`);
      for (const e of errs) console.log(`  error   ${e}`);
      for (const s2 of f2.skipped) console.log(`  warning records[${s2.entry}]: ${s2.why}`);
      if (errs.length) bad++;
      continue;
    }
    if (rec && typeof rec === 'object' && rec.schema === undefined && rec.kind === undefined) { // a config a game eats
      const mPath = opt('--manifest') ?? [join(dirname(f), 'continuum.game.json'), 'continuum.game.json'].find((p) => existsSync(p));
      if (!mPath) { console.log(`FAIL ${f}: not a record (no "schema"). If it's a config for a game, pass --manifest <continuum.game.json>`); bad++; continue; }
      const r = checkConfig(JSON.parse(readFileSync(mPath, 'utf8')), rec, opt('--eats'));
      console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${f} (config${r.eats ? ` for "${r.eats}"` : ''}, shape only, against ${mPath}; the game's own check decides the rest)`);
      for (const e of r.errors) console.log(`  error   ${e.path}: ${e.message}`);
      for (const w of r.warnings) console.log(`  warning ${w.path}: ${w.message}`);
      if (!r.ok) bad++;
      continue;
    }
    const res = checkRecordText(text), note = res.note; // the same check the record page runs
    console.log(`${res.ok ? 'ok  ' : 'FAIL'} ${f}${note}`);
    for (const e of res.errors) console.log(`  error   ${e.path}: ${e.message}`);
    for (const w of res.warnings) console.log(`  warning ${w.path}: ${w.message}`);
    if (!res.ok) bad++;
    else if (args.includes('--report')) {
      const epoch = opt('--epoch');
      console.log('\n' + whatHappened(rec, { ref: opt('--ref'), endEpoch: epoch ? Number(epoch) : null, file: f }) + '\n');
    }
  }
  if (other) console.log(`(${other} other .json file${other === 1 ? '' : 's'} in the folder${given.length > 1 ? 's' : ''} skipped: not a record, feed or game manifest)`);
  if (!files.length && !other) console.log('nothing to check');
  return bad;
}

if (/[\\/]validate\.ts$/.test(process.argv[1] ?? '')) process.exit(validateMain(process.argv.slice(2)) ? 1 : 0);
