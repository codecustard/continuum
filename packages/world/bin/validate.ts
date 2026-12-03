// Usage: node bin/validate.ts <record.json> [...]   (world or thing records; checked by their `kind`)
import { readFileSync } from 'node:fs';
import { parseWorld, validateThingRecord, type ValidationResult } from '../src/index.ts';

let bad = 0;
for (const f of process.argv.slice(2)) {
  const text = readFileSync(f, 'utf8');
  let kind: unknown;
  try { kind = JSON.parse(text)?.kind; } catch { /* parseWorld reports bad JSON */ }
  const res: ValidationResult = kind === 'thing' ? validateThingRecord(JSON.parse(text)) : parseWorld(text);
  console.log(`${res.ok ? 'ok  ' : 'FAIL'} ${f}${kind === 'thing' ? ' (thing)' : ''}`);
  for (const e of res.errors) console.log(`  error   ${e.path}: ${e.message}`);
  for (const w of res.warnings) console.log(`  warning ${w.path}: ${w.message}`);
  if (!res.ok) bad++;
}
process.exit(bad ? 1 : 0);
