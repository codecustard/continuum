// Scores a game's "what I understood" notes against the meaning fixtures (conformance/cases/meaning.json).
// Any game can do this, with or without our libraries: for each case, read input.item (and input.world),
// write down what your code decided, as { name, note: { setting?, lit?, night?, props?, like?, size_class? } }.
// Only fields your note has are scored; a field the case expects but your note lacks counts as a miss.
//   node evals/meaning/check.ts notes.json          # notes: { "notes": [ { "name": "...", "note": {...} } ] }
import { readFileSync } from 'node:fs';

export interface Score { cases: number; passed: number; fields: number; fieldMisses: number; failed: { name: string; field: string; got: unknown; want: unknown }[] }

/** `only`: score just these fields; `noted`: score just the cases the notes cover. */
export function score(notes: { name: string; note: Record<string, unknown> }[], only?: string[], noted = false): Score {
  const kit = JSON.parse(readFileSync(new URL('../../conformance/cases/meaning.json', import.meta.url), 'utf8'));
  const byName = new Map(notes.map((n) => [n.name, n.note]));
  const s: Score = { cases: 0, passed: 0, fields: 0, fieldMisses: 0, failed: [] };
  for (const c of kit.cases) {
    if (noted && !byName.has(c.name)) continue;
    const note = byName.get(c.name) ?? {};
    let ok = true;
    for (const [k, want] of Object.entries(c.expect)) {
      if (only && !only.includes(k)) continue;
      s.fields++;
      const got = (note as any)[k];
      if (JSON.stringify(got) !== JSON.stringify(want)) { ok = false; s.fieldMisses++; s.failed.push({ name: c.name, field: k, got, want }); }
    }
    s.cases++; if (ok) s.passed++;
  }
  return s;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const notes = JSON.parse(readFileSync(process.argv[2], 'utf8')).notes;
  const s = score(notes);
  console.log(`meaning: ${s.passed}/${s.cases} cases, ${s.fields - s.fieldMisses}/${s.fields} fields`);
  for (const f of s.failed.slice(0, 20)) console.log(`  ${f.name}: ${f.field} is ${JSON.stringify(f.got)}, want ${JSON.stringify(f.want)}`);
  process.exit(s.failed.length ? 1 : 0);
}
