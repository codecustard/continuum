import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roll, fnv1a32, checkOutcome, describeOutcome } from '../src/index.ts';
import { load } from './helpers.ts';

const pond = load('fixtures/pond.world.json');
const golden = load('test/golden/pond-catch.json');

test('fnv1a32 known vectors', () => {
  assert.equal(fnv1a32(''), 0x811c9dc5);
  assert.equal(fnv1a32('a'), 0xe40c292c);
  assert.equal(fnv1a32('foobar'), 0xbf9cf968);
});

test('golden file: same seed, same catch', () => {
  assert.ok(golden.cases.length >= 40);
  for (const c of golden.cases) {
    const o = roll(pond, 'pond-catch', c.seed);
    assert.equal(o.entry, c.entry, c.seed);
    assert.equal(o.size?.value ?? null, c.size, c.seed);
    assert.equal(o.variant ?? null, c.variant, c.seed);
    assert.equal(describeOutcome(o), c.says, c.seed);
  }
});

test('deterministic and seed-sensitive', () => {
  assert.deepEqual(roll(pond, 'pond-catch', 'abc'), roll(pond, 'pond-catch', 'abc'));
  const seen = new Set(Array.from({ length: 50 }, (_, i) => roll(pond, 'pond-catch', `s${i}`).entry));
  assert.ok(seen.size >= 4);
});

test('the world is part of the key: another world, other results', () => {
  const other = { ...pond, id: 'other-pond' };
  const diff = Array.from({ length: 30 }, (_, i) => `s${i}`).filter((s) => roll(pond, 'pond-catch', s).entry !== roll(other, 'pond-catch', s).entry);
  assert.ok(diff.length > 0);
});

test('weights roughly hold over 6000 rolls', () => {
  const n = 6000;
  const counts = new Array(6).fill(0);
  for (let i = 0; i < n; i++) counts[roll(pond, 'pond-catch', `w${i}`).entry]++;
  const weights = pond.body.tables['pond-catch'].entries.map((e: any) => e.weight);
  const total = weights.reduce((a: number, b: number) => a + b, 0);
  weights.forEach((w: number, i: number) => {
    const expected = (n * w) / total;
    assert.ok(Math.abs(counts[i] - expected) < expected * 0.25 + 20, `entry ${i}: ${counts[i]} vs ${expected}`);
  });
});

test('sizes stay in range', () => {
  for (let i = 0; i < 500; i++) {
    const o = roll(pond, 'pond-catch', `r${i}`);
    if (o.size) {
      const e = pond.body.tables['pond-catch'].entries[o.entry].size;
      assert.ok(o.size.value >= e.min && o.size.value <= e.max);
    }
  }
});

test('checkOutcome accepts real results and rejects edits', () => {
  const o = roll(pond, 'pond-catch', 'seed-1');
  assert.equal(checkOutcome(pond, o), true);
  assert.equal(checkOutcome(pond, { ...o, entry: (o.entry + 1) % 6 }), false);
  if (o.size) assert.equal(checkOutcome(pond, { ...o, size: { ...o.size, value: o.size.value + 1 } }), false);
  assert.equal(checkOutcome(pond, { ...o, table: 'nope' }), false);
});

test('missing table throws', () => {
  assert.throws(() => roll(pond, 'nope', 'x'));
});
