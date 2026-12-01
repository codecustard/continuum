// continuum.roll/0: the deterministic outcome roll. Integers only, so every engine
// (JS, C#, GDScript, Rust, Move) gets the same result from the same seed.
// Spec: docs/world.md "Outcome tables".

import type { Entry, Table, ThingBase, WorldRecord } from './types.ts';
import { worldRef } from './validate.ts';

const enc = new TextEncoder();

/** 32-bit FNV-1a over the UTF-8 bytes of s. Unsigned. */
export function fnv1a32(s: string): number {
  let h = 0x811c9dc5;
  for (const b of enc.encode(s)) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export type Outcome = {
  roll: 'continuum.roll/0';
  world: string;
  table: string;
  seed: string;
  entry: number;
  nothing: boolean;
  thing?: ThingBase;
  variant?: string;
  size?: { value: number; unit: string };
  description?: string;
  /** Set when a relay picked the seed and signed it (see records.ts verifyWitness). */
  witness?: Witness;
};

export type Witness = { by: string; at: string; sig: string; target: string | null; world: string };

export function rollTable(world: string, tableId: string, table: Table, seed: string): Outcome {
  const key = `${world}|${tableId}|${seed}`;
  const h = (i: number) => fnv1a32(`${key}#${i}`);
  const entries: Entry[] = table.entries;
  const total = entries.reduce((s, e) => s + e.weight, 0);
  let r = h(0) % total;
  let idx = 0;
  for (; idx < entries.length; idx++) {
    if (r < entries[idx].weight) break;
    r -= entries[idx].weight;
  }
  const e = entries[idx];
  const out: Outcome = { roll: 'continuum.roll/0', world, table: tableId, seed, entry: idx, nothing: e.nothing === true };
  if (e.description) out.description = e.description;
  if (e.thing) out.thing = e.thing;
  if (e.size) out.size = { value: e.size.min + (h(1) % (e.size.max - e.size.min + 1)), unit: e.size.unit };
  if (e.variants && e.variants.length) out.variant = e.variants[h(2) % e.variants.length];
  return out;
}

/** Roll a table in a world record. Throws if the table doesn't exist. */
export function roll(record: WorldRecord, tableId: string, seed: string): Outcome {
  const t = record.body.tables?.[tableId];
  if (!t) throw new Error(`no table "${tableId}" in ${worldRef(record)}`);
  return rollTable(worldRef(record), tableId, t, seed);
}

/** Re-check a claimed outcome: true if the roll gives the same entry, size and variant. */
export function checkOutcome(record: WorldRecord, claimed: Pick<Outcome, 'table' | 'seed' | 'entry'> & Partial<Outcome>): boolean {
  let o: Outcome;
  try {
    o = roll(record, claimed.table, claimed.seed);
  } catch {
    return false;
  }
  if (o.entry !== claimed.entry) return false;
  if (claimed.size && (!o.size || o.size.value !== claimed.size.value)) return false;
  if (claimed.variant !== undefined && o.variant !== claimed.variant) return false;
  return true;
}

/** Short human line: "Kohaku, 31 cm" or "nothing". */
export function describeOutcome(o: Outcome): string {
  if (o.nothing) return o.description ?? 'nothing';
  const name = o.variant ?? o.thing?.name ?? o.thing?.is ?? 'something';
  return o.size ? `${name}, ${o.size.value} ${o.size.unit}` : name;
}
