// Usage: node bin/validate.ts <world.json> [...]
import { readFileSync } from 'node:fs';
import { parseWorld } from '../src/index.ts';

let bad = 0;
for (const f of process.argv.slice(2)) {
  const res = parseWorld(readFileSync(f, 'utf8'));
  console.log(`${res.ok ? 'ok  ' : 'FAIL'} ${f}`);
  for (const e of res.errors) console.log(`  error   ${e.path}: ${e.message}`);
  for (const w of res.warnings) console.log(`  warning ${w.path}: ${w.message}`);
  if (!res.ok) bad++;
}
process.exit(bad ? 1 : 0);
