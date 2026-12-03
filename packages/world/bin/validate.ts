// Usage: node bin/validate.ts <record.json> [...]
// Checked by `kind`: world (and chunks) and thing records in full; any other kind (run, pack, takeout…) has a
// game-defined body, so only its envelope is checked (docs/content.md#limits).
import { readFileSync } from 'node:fs';
import { parseWorld, validateThingRecord, validateEnvelope, LIMITS, type ValidationResult } from '../src/index.ts';

let bad = 0;
for (const f of process.argv.slice(2)) {
  const text = readFileSync(f, 'utf8');
  let rec: any;
  try { rec = JSON.parse(text); } catch { /* parseWorld reports bad JSON */ }
  const kind = rec?.kind;
  const other = typeof kind === 'string' && kind !== 'world' && kind !== 'thing';
  let res: ValidationResult;
  if (kind === 'thing') res = validateThingRecord(rec);
  else if (other && Buffer.byteLength(text) > LIMITS.bytes) res = { ok: false, errors: [{ path: '$', message: `record is over ${LIMITS.bytes} bytes` }], warnings: [] };
  else if (other) res = validateEnvelope(rec);
  else res = parseWorld(text);
  const note = kind === 'thing' ? ' (thing)' : other ? ` (${kind}: envelope only, the body is game-defined)` : '';
  console.log(`${res.ok ? 'ok  ' : 'FAIL'} ${f}${note}`);
  for (const e of res.errors) console.log(`  error   ${e.path}: ${e.message}`);
  for (const w of res.warnings) console.log(`  warning ${w.path}: ${w.message}`);
  if (!res.ok) bad++;
}
process.exit(bad ? 1 : 0);
