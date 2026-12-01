# Outcomes: `continuum.roll/0`

**Status: draft, version 0.** How a world decides what happens (what you caught), so every engine gets the same result from the same seed with no server. Part of the [world record](world.md) spec; take-outs that keep a result: [takeout.md](takeout.md); fair seeds picked by a relay: [relay.md](relay.md).

Reference: `roll` in [`packages/world/src/roll.ts`](../packages/world/src/roll.ts); ports in [Python, Go, Rust](../ports); golden cases every implementation must match: [`packages/world/test/golden/pond-catch.json`](../packages/world/test/golden/pond-catch.json).

## Who decides

- **The world's owner decides outcomes in its world.** The visiting engine decides how fishing *feels*; the world decides what you caught.
- **Simple worlds:** outcomes come from tables in the record, rolled from a seed. Any engine gets the same result from the same seed, so no server is needed and anyone can re-check a result.
- **Live worlds:** the host world or the link's relay is the authority and signs results (not built in v0).
- Results that should last (a catch someone keeps) become [take-out records](takeout.md).

## Outcome tables

```json
"pond-catch": {
  "roll": "continuum.roll/0",
  "verb": "fish",
  "entries": [
    { "weight": 30, "nothing": true, "description": "A nibble, then nothing." },
    { "weight": 50, "thing": { "is": "suikoi/koi", "like": "creature", "name": "Kohaku", "description": "White koi with red patches." },
      "size": { "min": 18, "max": 42, "unit": "cm" } }
  ]
}
```

Entries: `weight` (positive integer), then either `nothing: true` or a `thing` (same fields as a place thing, minus `id` and `at`), optional `size` (integer `min` ≤ `max`, `unit`), optional `variants` (list of names; one is picked).

**The roll** (exact, so every engine agrees):

1. `key` = `<world ref>|<table id>|<seed>` as UTF-8, where `<world ref>` is `<game>/world:<id>` and `seed` is any string.
2. `h(i)` = 32-bit FNV-1a of `key + "#" + i` (decimal `i`), as an unsigned integer.
3. Entry: let `W` = sum of weights; `r = h(0) mod W`; walk the entries in order subtracting weights; the entry where `r` falls is the result.
4. Size, if any: `min + (h(1) mod (max − min + 1))`.
5. Variant, if any: `variants[h(2) mod variants.length]`.

Integers only, no floating point, no platform RNG. Reference implementation and golden files: [`packages/world`](../packages/world) (`roll()`, `test/golden/`).

Who picks the seed:

- **Relay seeds (fair, the default when linked):** the client sends `act` with `seed: "relay"`; the relay picks a random seed (`r-` + 16 hex), signs it, and sends it to everyone in the world. Every engine rolls the table with it. The player can't choose or re-roll it.
- **Player seeds (practice, offline):** any string, sent with the action so others can re-check it. Reproducible anywhere, so good for testing; it can be re-rolled until lucky, so readers label it "practice".

A relay-picked seed comes with a signed witness; see [relay.md](relay.md#relay-witness).
