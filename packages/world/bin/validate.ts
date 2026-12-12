// Usage: node bin/validate.ts <record.json | continuum.game.json> [...] [--report [--ref walrus:<blobId>] [--epoch <end epoch>]]
//   --report: after an ok, print the "What just happened" block (AGENTS.md#what-just-happened) for the user.
// Checked by `kind`: world (and chunks), thing and encounter (draft 0007) records in full; any other kind (run, pack, takeout…) has a
// game-defined body, so only its envelope is checked (docs/content.md#limits).
import { readFileSync } from 'node:fs';
import { parseWorld, validateThingRecord, validateEncounterRecord, validateEnvelope, validateGameManifest, whatHappened, LIMITS, type ValidationResult } from '../src/index.ts';

const args = process.argv.slice(2);
const opt = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const files = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--ref' && args[i - 1] !== '--epoch');
let bad = 0;
for (const f of files) {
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
  else if (args.includes('--report')) {
    const epoch = opt('--epoch');
    console.log('\n' + whatHappened(rec, { ref: opt('--ref'), endEpoch: epoch ? Number(epoch) : null, file: f }) + '\n');
  }
}
process.exit(bad ? 1 : 0);
