// Usage: node bin/validate.ts <record.json> [...]
// Checked by `kind`: world (and chunks), thing and encounter (draft 0007) records in full; any other kind (run, pack, takeout…) has a
// game-defined body, so only its envelope is checked (docs/content.md#limits).
import { readFileSync } from 'node:fs';
import { parseWorld, validateThingRecord, validateEncounterRecord, validateEnvelope, LIMITS, type ValidationResult } from '../src/index.ts';

let bad = 0;
for (const f of process.argv.slice(2)) {
  const text = readFileSync(f, 'utf8');
  let rec: any;
  try { rec = JSON.parse(text); } catch { /* parseWorld reports bad JSON */ }
  const kind = rec?.kind;
  const other = typeof kind === 'string' && !['world', 'thing', 'encounter'].includes(kind);
  let res: ValidationResult;
  if (kind === 'thing') res = validateThingRecord(rec);
  else if (kind === 'encounter') res = Buffer.byteLength(text) > LIMITS.bytes ? { ok: false, errors: [{ path: '$', message: `record is over ${LIMITS.bytes} bytes` }], warnings: [] } : validateEncounterRecord(rec);
  else if (other && Buffer.byteLength(text) > LIMITS.bytes) res = { ok: false, errors: [{ path: '$', message: `record is over ${LIMITS.bytes} bytes` }], warnings: [] };
  else if (other) res = validateEnvelope(rec);
  else res = parseWorld(text);
  const note = kind === 'thing' || kind === 'encounter' ? ` (${kind})` : other ? ` (${kind}: envelope only, the body is game-defined)` : '';
  console.log(`${res.ok ? 'ok  ' : 'FAIL'} ${f}${note}`);
  for (const e of res.errors) console.log(`  error   ${e.path}: ${e.message}`);
  for (const w of res.warnings) console.log(`  warning ${w.path}: ${w.message}`);
  if (!res.ok) bad++;
}
process.exit(bad ? 1 : 0);
