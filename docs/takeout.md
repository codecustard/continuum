# Taking things home: `kind: takeout`

**Status: draft, version 0.** What a visitor may keep from a world, and the record that keeps it with credit. Part of the [world record](world.md) spec; the roll it re-checks: [roll.md](roll.md); relay witnesses on fair seeds: [relay.md](relay.md#relay-witness).

Reference: `makeTakeout`, `checkTakeout`, `verifyTakeoutWitness` in [`packages/world/src/records.ts`](../packages/world/src/records.ts).

## Signed by the world's game

Draft [0016](proposals/0016-crossover.md): the world's game may sign a take-out with its game key, `body.derive.signed = { "game": "pond", "sig": "…" }`, next to any relay witness. A home game checks it with `verifyTakeoutSigner` against that game's manifest `key` and decides what the thing means in its own game. Don't trust an unsigned bring-back; older take-outs stay valid records without it. Reference: `signTakeout`, `verifyTakeoutSigner` in [`packages/world/src/crossover.ts`](../packages/world/src/crossover.ts).

## What a world allows

A world lists what visitors may take out. Nothing else leaves.

```json
"takeout": [
  { "from": "table:pond-catch", "description": "Keep any koi you catch." },
  { "from": "thing:lantern", "description": "Take a lantern as a souvenir." }
]
```

Taking something makes a **take-out record**: a content record in the visitor's home game, crediting the world.

```json
{
  "schema": "continuum.content/0",
  "game": "custard-3d",
  "kind": "takeout",
  "id": "t-9c1e…",
  "name": "Kohaku, 31 cm",
  "origin": { "author": "p-1a2b3c4d5e6f", "parent": "suikoi/world:the-pond", "game": "custard-3d" },
  "body": {
    "takeout": "continuum.takeout/0",
    "derive": { "from": "suikoi/world:the-pond", "via": "roll", "table": "pond-catch", "seed": "p-1a2b3c4d5e6f:3" },
    "thing": { "is": "suikoi/koi", "like": "creature", "name": "Kohaku", "description": "White koi with red patches." },
    "size": { "value": 31, "unit": "cm" }
  },
  "published": "2026-12-01T08:10:00Z"
}
```

- `derive.from` names the world; `origin.parent` repeats it so existing readers see the credit.
- `via: "roll"` means anyone holding the world record can re-run the roll and check the result. Readers should, and label it "checked" only if it matches.
- On Sui (later): the take-out becomes a `ContentRef` remix of the world's `ContentRef`, made with `provenance::derive`, so the credit is verified on chain (Rule 2). Then `derive.from` is `sui:<ContentRef id>`.
- The home game decides what the thing does there, as with any Continuum item (the amiibo model).
- The caught thing keeps its [components](world.md#components). The rolled size also travels as the shared `size` component (`body.size` stays for older readers), so an engine that only reads components still gets it.
