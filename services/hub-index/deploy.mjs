// Deploy the hub index (Cloudflare Workers Builds runs this as its deploy command; works locally too):
//   1. apply D1 migrations (idempotent)
//   2. load the starting index only if the database is empty (re-deploys never duplicate or wipe)
//   3. wrangler deploy
// Needs Cloudflare credentials in the environment (Workers Builds provides them; locally: wrangler login).
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { seedRows, seedSql } from './seed.mjs';

const here = (p) => new URL(p, import.meta.url).pathname;
const wrangler = (...args) => execFileSync(here('node_modules/.bin/wrangler'), args, { cwd: here('.'), stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, CI: '1' } }).toString();
const DB = 'hub-index';
const WHERE = process.env.DEPLOY_LOCAL === '1' ? '--local' : '--remote'; // --local: rehearse against a local D1

console.log('· migrations'); console.log(wrangler('d1', 'migrations', 'apply', DB, WHERE));
const out = wrangler('d1', 'execute', DB, WHERE, '--json', '--command', 'SELECT count(*) AS c FROM sources');
const count = JSON.parse(out)[0]?.results?.[0]?.c ?? 0;
if (count === 0) {
  console.log('· empty index: loading the starting lists');
  writeFileSync(here('seed.sql'), seedSql(seedRows(here('../../site/hub/'))));
  wrangler('d1', 'execute', DB, WHERE, '--file', 'seed.sql');
} else console.log(`· index has ${count} collections; not seeding`);
console.log('· deploy'); console.log(wrangler('deploy', ...(WHERE === '--local' ? ['--dry-run'] : [])));
