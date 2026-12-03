// Take-out and translation records: content records a visiting engine makes,
// crediting the world they came from via body.derive (docs/world.md).
// Translation records are demo-only and frozen (docs/content.md#shared-kinds); take-outs are the shared kind.

import type { ContentRecord, ThingBase, WorldRecord } from './types.ts';
import { checkOutcome, describeOutcome, fnv1a32, type Outcome, type Witness } from './roll.ts';
import { validateThing, worldRef } from './validate.ts';

export type Derive = {
  from: string;
  via: 'roll' | 'thing' | 'interpret';
  table?: string;
  seed?: string;
  entry?: number;
  thing?: string;
  /** The relay that picked the seed signed it: the player couldn't choose or re-roll it. */
  witness?: Witness;
};

export type TakeoutBody = {
  takeout: 'continuum.takeout/0';
  derive: Derive;
  thing: ThingBase;
  variant?: string;
  size?: { value: number; unit: string };
};

export type TakeoutRecord = ContentRecord<TakeoutBody> & { kind: 'takeout' };

const hex = (n: number) => n.toString(16).padStart(8, '0');

/** May visitors take this outcome home? Checks the world's takeout list. */
export function canTakeOut(world: WorldRecord, from: string): boolean {
  return (world.body.takeout ?? []).some((t) => t.from === from);
}

export function makeTakeout(
  world: WorldRecord,
  outcome: Outcome,
  opts: { game: string; author: string; now?: Date; from?: string },
): TakeoutRecord {
  if (outcome.nothing || !outcome.thing) throw new Error('nothing to take home');
  if (!canTakeOut(world, `table:${outcome.table}`)) throw new Error(`${worldRef(world)} doesn't let visitors take things from table:${outcome.table}`);
  // derive.from: the world's published reference if known (sui:<ContentRef id>), else <game>/world:<id>.
  const ref = opts.from ?? worldRef(world);
  const body: TakeoutBody = {
    takeout: 'continuum.takeout/0',
    derive: { from: ref, via: 'roll', table: outcome.table, seed: outcome.seed, entry: outcome.entry },
    thing: outcome.thing,
  };
  // The rolled size also travels as the shared "size" component, so engines that only read components get it.
  if (outcome.size) body.thing = { ...outcome.thing, components: { ...(outcome.thing.components ?? {}), size: { value: outcome.size.value, unit: outcome.size.unit } } };
  if (outcome.witness) body.derive.witness = outcome.witness;
  if (outcome.variant) body.variant = outcome.variant;
  if (outcome.size) body.size = outcome.size;
  return {
    schema: 'continuum.content/0',
    game: opts.game,
    kind: 'takeout',
    id: 't-' + hex(fnv1a32(`${ref}|${outcome.table}|${outcome.seed}|${opts.author}`)),
    name: describeOutcome(outcome),
    origin: { author: opts.author, parent: ref, game: opts.game },
    body,
    published: (opts.now ?? new Date()).toISOString(),
  };
}

export type TakeoutCheck = { ok: boolean; checked: boolean; reason: string };

/**
 * Check a take-out record (untrusted) against the world it claims to come from.
 * checked=true means the roll was re-run and matches; credit is then a fact, not a label.
 */
export function checkTakeout(rec: unknown, world: WorldRecord | null, knownRefs: string[] = []): TakeoutCheck {
  const r = rec as TakeoutRecord;
  if (!r || r.schema !== 'continuum.content/0' || r.kind !== 'takeout' || r.body?.takeout !== 'continuum.takeout/0')
    return { ok: false, checked: false, reason: 'not a take-out record' };
  const d = r.body.derive;
  if (!d || typeof d.from !== 'string') return { ok: false, checked: false, reason: 'no derive.from' };
  const tv = validateThing(r.body.thing, '$.body.thing');
  if (!tv.ok) return { ok: false, checked: false, reason: `bad thing: ${tv.errors[0].path} ${tv.errors[0].message}` };
  if (r.origin?.parent !== d.from) return { ok: false, checked: false, reason: 'origin.parent and derive.from differ' };
  if (!world) return { ok: true, checked: false, reason: `says it came from ${d.from} (world not loaded, not checked)` };
  if (worldRef(world) !== d.from && !knownRefs.includes(d.from)) return { ok: false, checked: false, reason: `world is ${worldRef(world)}, record says ${d.from}` };
  if (d.via !== 'roll' || !d.table || d.seed === undefined || d.entry === undefined) return { ok: true, checked: false, reason: 'not a rolled outcome' };
  if (!canTakeOut(world, `table:${d.table}`)) return { ok: false, checked: false, reason: `world doesn't allow taking from table:${d.table}` };
  const same = checkOutcome(world, { table: d.table, seed: d.seed, entry: d.entry, size: r.body.size, variant: r.body.variant });
  return same ? { ok: true, checked: true, reason: `re-rolled ${d.table} with seed "${d.seed}": matches` } : { ok: false, checked: true, reason: 'roll does not match the claimed catch' };
}

export type TranslationBody = {
  translation: 'continuum.translation/0';
  derive: Derive;
  of: { is: string; like?: string; description: string };
  piece: string;
  scale?: number;
  tint?: string;
  by: string;
  note?: string;
};

export type TranslationRecord = ContentRecord<TranslationBody> & { kind: 'translation' };

export function makeTranslation(
  world: WorldRecord,
  thingId: string,
  thing: ThingBase,
  mapping: { piece: string; scale?: number; tint?: string; by: string; note?: string },
  opts: { game: string; author: string; now?: Date },
): TranslationRecord {
  const ref = worldRef(world);
  const body: TranslationBody = {
    translation: 'continuum.translation/0',
    derive: { from: ref, via: 'interpret', thing: thingId },
    of: { is: thing.is, ...(thing.like ? { like: thing.like } : {}), description: thing.description },
    piece: mapping.piece,
    by: mapping.by,
  };
  if (mapping.scale !== undefined) body.scale = mapping.scale;
  if (mapping.tint) body.tint = mapping.tint;
  if (mapping.note) body.note = mapping.note;
  return {
    schema: 'continuum.content/0',
    game: opts.game,
    kind: 'translation',
    id: 'x-' + hex(fnv1a32(`${ref}|${thingId}|${thing.is}|${thing.description}`)),
    name: `${opts.game}'s ${thing.name ?? thing.is}`,
    origin: { author: opts.author, parent: ref, game: opts.game },
    body,
    published: (opts.now ?? new Date()).toISOString(),
  };
}

// ---- relay witnesses ---------------------------------------------------------------------------

/** The exact text a relay signs for a relay-picked seed (must match packages/relay witnessMessage). */
export function witnessMessage(w: { world: string; handle: string; verb: string; target: string | null; seed: string; at: string }): string {
  return ['continuum.witness/0', w.world, w.handle, w.verb, w.target ?? '', w.seed, w.at].join('\n');
}

const b64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

/**
 * Verify a relay's Ed25519 signature over a relay-picked seed. Works in Node and browsers with
 * WebCrypto Ed25519. Proves *that relay* picked the seed for *that player*; whether you trust the
 * relay (its public key) is your call, like an allowlist of portals.
 */
export async function verifyWitness(
  w: Witness,
  fact: { world: string; handle: string; verb: string; seed: string },
  trusted?: string[],
): Promise<{ ok: boolean; reason: string }> {
  if (!w || typeof w.sig !== 'string' || typeof w.by !== 'string') return { ok: false, reason: 'no witness' };
  if (trusted && !trusted.includes(w.by)) return { ok: false, reason: 'signed by a relay you do not trust' };
  try {
    const key = await crypto.subtle.importKey('raw', b64url(w.by), { name: 'Ed25519' }, false, ['verify']);
    const msg = new TextEncoder().encode(witnessMessage({ ...fact, target: w.target, at: w.at }));
    const ok = await crypto.subtle.verify({ name: 'Ed25519' }, key, b64url(w.sig), msg);
    return ok ? { ok, reason: `seed picked and signed by relay ${w.by.slice(0, 8)}…` } : { ok, reason: 'bad relay signature' };
  } catch (e) {
    return { ok: false, reason: `can't verify here (${(e as Error).message})` };
  }
}

/** Verify the witness on a take-out (author = the player the relay signed for). */
export function verifyTakeoutWitness(rec: TakeoutRecord, trusted?: string[]) {
  const d = rec?.body?.derive;
  if (!d?.witness || d.seed === undefined) return Promise.resolve({ ok: false, reason: 'player-picked seed (no relay witness)' });
  // the witness names the verb it was given for; older witnesses (no verb) were all for fishing
  const verb = typeof d.witness.verb === 'string' && d.witness.verb ? d.witness.verb : 'fish';
  return verifyWitness(d.witness, { world: d.witness.world, handle: rec.origin.author, verb, seed: d.seed }, trusted);
}
