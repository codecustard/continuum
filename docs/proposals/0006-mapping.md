# 0006: Mapping records (publishable integrators)

Status: **parked: no game needs it yet** (2026-12-03; Hiili's import isn't pushed, so there's no real block table to map) · Author: codecustard · Games that need it: Hiili (C++ voxel MMO), any block/voxel/tile game built on a common block set

## Problem
Every game that connects to Continuum writes its own translator from scratch: Continuum words to its own blocks and entities, and its own objects back to words. Hiili's agent did this twice (run 1: the pond import, run 2: `/continuum share`). The table it built lives only in Hiili's code, so:

- a second game on similar blocks can't reuse it;
- nobody can check it without running Hiili;
- a different look for the same world ("draw the pond in Hiili's winter blocks") means editing code.

## Change
A new record kind, `mapping`: a two-way dictionary between Continuum's vocabulary and one game's (or one block set's) own ids. Data only, never code.

```json
{
  "schema": "continuum.content/0",
  "game": "hiili",
  "kind": "mapping",
  "id": "mapping:blocks",
  "name": "Hiili blocks",
  "origin": { "author": "tonto", "parent": null, "game": "hiili" },
  "license": "CC0-1.0",
  "published": "2026-12-03T00:00:00Z",
  "body": {
    "vocab": "continuum.vocab/0",
    "target": { "game": "hiili", "version": ">=1.7" },
    "to": {
      "water": { "id": "hiili:water" },
      "plant": { "id": "hiili:oak_sapling", "or": ["hiili:fern", "hiili:reeds"] },
      "structure": { "id": "hiili:oak_planks" },
      "light": { "id": "hiili:lantern" },
      "suikoi/koi": { "id": "hiili:koi", "kind": "entity" }
    },
    "from": {
      "hiili:lantern": "light",
      "hiili:statue": { "is": "hiili/statue", "like": "structure" },
      "hiili:koi": "suikoi/koi"
    }
  }
}
```

- `to`: a word (core noun, namespaced noun, or `like`) to the game's id. `or` lists alternatives the game may pick from (variety, or whatever it has). Words with no entry fall back to `as` from [layout](../layout.md) and then a marker, as today.
- `from`: the game's id to a word (and optional `like`), for publishing. Ids with no entry aren't published or are published as `marker` with a `like`.
- `target`: which game and versions it's for. A mapping for a shared block set uses that set's name (`"game": "magicavoxel"`).
- A game may load **any** mapping, not only its own: that's a style pack (the same pond in winter blocks is a second mapping for the same game).
- No code, no URLs to run. Code adapters (save-file readers, share commands) stay in the game's repo; the catalog may link them.

## Check
`expect.ts --check` already grades a build. With a mapping it also reports which words the mapping covers for a given world:

```
node packages/world/bin/expect.ts pond.world.json --mapping hiili-blocks.json
pond: 14/16 parts mapped (2 fall back: dock-sign→marker, path-keeper→marker)
```

A mapping is "good for" a world when every part maps or falls back on purpose.

## Compatibility
- Old records and games: unaffected. Mappings are optional; a game without one works from the vocabulary as today.
- Engines that don't know `kind: mapping` skip it, as with any unknown kind.
- Lossy by nature: `from` keeps meaning, not exact shape (that's the `model` component, proposal 0004).

## Conformance
New section `mapping` (cases generated from the reference): resolve a word through `to` with fallbacks; resolve an id through `from`; reject a mapping whose words aren't in the vocabulary or aren't namespaced; coverage of the pond with a sample mapping. Reference + C++ header to pass before acceptance.

## Alternatives
- **Code plugins** (publish a translator program): reusable but unsafe to run from a catalog and tied to one language. Rejected; code stays in the game's repo.
- **One global block table in the spec**: what layout's `as` table already is; too coarse for real games and no room for style.
- **Mappings inside each world record**: ties the look to the world; the point is the same world drawn many ways.

## Settled questions
1. **One id per word.** A mapping is a dictionary, not a builder: `water` → one block id (plus `or` alternatives). How a dock is made of planks and posts is the game's code, as today. Keeps mappings small and checkable.
2. ~~A world may suggest mappings via `hints.mappings`~~ Removed (2026-12-03): a world doesn't point at how others draw it. Games find mappings in the catalog.
