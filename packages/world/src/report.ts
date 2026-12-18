// "What just happened": the short, plain report every publish or import ends with (AGENTS.md#what-just-happened).
// One block, five lines, so a developer who didn't watch their agent work can see what was made, where it is, and
// how another game would use it.
import { validateWorld, validateThingRecord, validateEncounterRecord, validateEnvelope, parseWorld, LIMITS, type ValidationResult } from './validate.ts';
import { reuseOf } from './license.ts';

export const RECORD_PAGE = 'https://codecustard.github.io/continuum/hub/record.html';

/** The record page for a published ref: draws it, its license, parent chain and a snippet to use it. */
export function recordPageUrl(ref: string): string {
  return `${RECORD_PAGE}?ref=${encodeURIComponent(ref).replace(/%3A/gi, ':')}`;
}

// Walrus testnet epochs are one day. Epoch 606 began on 2026-12-08 (UTC); dates from this are "about".
const EPOCH_ANCHOR = { epoch: 606, day: Date.UTC(2026, 11, 8) };
/** About when a Walrus testnet epoch starts, e.g. "Jan 31, 2027". */
export function epochDate(epoch: number): string {
  const d = new Date(EPOCH_ANCHOR.day + (epoch - EPOCH_ANCHOR.epoch) * 86_400_000);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

/**
 * A record's text, checked exactly as `validate.ts` (and `npx … validate`) checks it: worlds and chunks, things and
 * encounters in full, with the size cap; any other kind (run, pack, takeout…) has a game-defined body, so only its
 * envelope. The record page uses this too, so the browser and the CLI agree.
 */
export function checkRecordText(text: string): ValidationResult & { note: string } {
  let rec: any;
  try { rec = JSON.parse(text); } catch { /* parseWorld reports bad JSON */ }
  const kind = rec?.kind;
  const other = typeof kind === 'string' && !['world', 'thing', 'encounter'].includes(kind);
  const over = new TextEncoder().encode(text).length > LIMITS.bytes;
  const tooBig: ValidationResult = { ok: false, errors: [{ path: '$', message: `record is over ${LIMITS.bytes} bytes` }], warnings: [] };
  const res = kind === 'thing' ? validateThingRecord(rec)
    : kind === 'encounter' ? (over ? tooBig : validateEncounterRecord(rec))
    : other ? (over ? tooBig : validateEnvelope(rec))
    : parseWorld(text);
  const note = kind === 'thing' || kind === 'encounter' ? ` (${kind})` : other ? ` (${kind}: envelope only, the body is game-defined)` : '';
  return { ok: res.ok, errors: res.errors, warnings: res.warnings, note };
}

/** Checks any continuum.content/0 record with the most specific check its kind has. */
export function checkAnyRecord(r: any): { ok: boolean; errors: string[]; warnings: string[] } {
  const v = r?.kind === 'world' ? validateWorld(r)
    : r?.kind === 'thing' ? validateThingRecord(r)
    : r?.kind === 'encounter' ? validateEncounterRecord(r)
    : validateEnvelope(r);
  return { ok: v.ok, errors: v.errors.map((e) => `${e.path}: ${e.message}`), warnings: v.warnings.map((e) => `${e.path}: ${e.message}`) };
}

const REUSE_WORDS: Record<string, string> = {
  free: 'anyone may reuse it',
  credit: 'anyone may reuse it with credit',
  'share-alike': 'reuse keeps the same license',
  ask: 'ask the author before reusing it',
};

/** One line: how another game would use this record. */
export function useLine(r: any, ref: string): string {
  const name = String(r?.name ?? 'it');
  switch (r?.kind) {
    case 'world': return `load ${ref} and build "${name}" with its own pieces (places as areas, things as its closest objects).`;
    case 'thing': {
      const t = r?.body?.thing ?? {};
      const look = t.components?.model ? 'its 3D model' : t.components?.picture ? 'its picture' : null;
      return `load ${ref} and show "${name}": ${look ? `${look}, or ` : ''}its closest piece for "${t.like ?? t.is ?? 'thing'}".`;
    }
    case 'encounter': return `load ${ref} and fight "${name}": spawn each wave's creatures in order with its own, the boss last.`;
    case 'pack': return `load ${ref} and use its characters (with their art) as players, visitors or statues.`;
    case 'run': return `load ${ref} and replay or show it (its body is ${r?.game ?? 'its game'}'s own format; see docs/games/).`;
    case 'takeout': return `accept ${ref} when a player brings it, after re-checking it (docs/takeout.md).`;
    default: return `load ${ref} and use what fits.`;
  }
}

export type HappenedOptions = {
  /** "Made" (default) or "Loaded". */
  verb?: 'Made' | 'Loaded';
  /** walrus:… or sui:… once published; absent = not published. */
  ref?: string;
  /** Walrus end epoch, if known. */
  endEpoch?: number | null;
  /** Where the file is, when not published (or as well). */
  file?: string;
  /** For "Loaded": what the game built from it, and how to see it there. */
  shownAs?: string;
};

/** The "What just happened" block, as plain text (Markdown-friendly). */
export function whatHappened(r: any, o: HappenedOptions = {}): string {
  const verb = o.verb ?? 'Made';
  const kind = String(r?.kind ?? 'record');
  const article = /^[aeiou]/.test(kind) ? 'an' : 'a';
  const id = `${r?.game ?? '?'}/${r?.id ?? '?'}`;
  const ref = o.ref ?? null;
  const lines = [`What just happened`];
  lines.push(`- ${verb}: ${article} ${kind}, "${r?.name ?? '(no name)'}" (${id})${verb === 'Loaded' && r?.game ? `, from ${r.game}` : ''}`);
  lines.push(`- See it: ${ref ? recordPageUrl(ref) : `${RECORD_PAGE} (drop ${o.file ?? 'the file'} on it)`}`);
  if (ref?.startsWith('walrus:') || ref?.startsWith('sui:')) {
    const until = typeof o.endEpoch === 'number' ? `until about ${epochDate(o.endEpoch)} (epoch ${o.endEpoch}; renew before then)` : 'until its storage ends (see the record page)';
    lines.push(`- Stored: Walrus testnet, ${ref}, ${until}`);
  } else {
    lines.push(`- Stored: not published, only in ${o.file ?? 'a local file'}`);
  }
  const reuse = reuseOf(r?.license);
  const parent = r?.origin?.parent ? `made from ${r.origin.parent}` : 'an original';
  lines.push(`- License: ${r?.license ?? 'none'} (${REUSE_WORDS[reuse] ?? reuse}) · Credit: ${r?.origin?.author ?? '?'}${r?.origin?.game && r.origin.game !== r.game ? ` in ${r.origin.game}` : ''}${Array.isArray(r?.origin?.credit) && r.origin.credit.length ? `; also ${r.origin.credit.slice(0, 8).map((c: any) => String(c?.name ?? '?').slice(0, 60) + (c?.role ? ` (${String(c.role).slice(0, 40)})` : '')).join(', ')}` : ''}, ${parent}`);
  if (verb === 'Loaded') lines.push(`- In your game: ${o.shownAs ?? '(say what it became and how to see it)'}`);
  else lines.push(`- Another game uses it: ${useLine(r, ref ?? (o.file ?? 'the file'))}`);
  return lines.join('\n');
}

/**
 * The display name a record gives for whoever made `ref` (draft 0011 `origin.credit`): the credit entry whose `link` is that ref.
 * A remix credits its original this way ("Kevin Ngo" for walrus:WDVK…), so pages can show the person's name rather than the
 * original's author handle. Shown as given: a label, never proof. Null when no entry links to `ref`.
 */
export function creditedName(rec: unknown, ref: string): string | null {
  const list = (rec as { origin?: { credit?: unknown } })?.origin?.credit;
  if (!Array.isArray(list) || !ref) return null;
  for (const e of list.slice(0, 64)) {
    if (e && typeof e === 'object' && (e as { link?: unknown }).link === ref) {
      const n = (e as { name?: unknown }).name;
      if (typeof n === 'string' && n.trim()) return n.trim().slice(0, 120);
    }
  }
  return null;
}
