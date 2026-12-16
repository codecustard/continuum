# Layout on a grid (`continuum.layout/0`)

A world says *what* is there: places, what's in them, how they connect ([world.md](world.md)). A block, voxel or tile game also needs *where*: which cells to fill. `continuum.layout/0` is one deterministic answer, so every grid game builds the same world in the same spots, and an agent doesn't have to invent a layout.

It's optional. Engines that draw worlds their own way ignore it ([world.md](world.md#facts-vs-presentation)).

**Use it:** `layoutWorld(record)` in `packages/world`, `continuum::layout(world)` in [`ports/cpp`](../ports/cpp), `Layout.Of(world)` in [`ports/csharp`](../ports/csharp), `ContinuumLayout.of(world)` in the [Godot addon](godot.md#lay-a-world-out-on-a-grid), or the MCP server. All pass the `layout` conformance cases. Preview any world as an ASCII map: `node packages/world/bin/layout.ts my.world.json`.

## Output

Cells, seen from above: `x` grows right, `y` grows down. 1 cell = 1 block is a fine start; scale it if your blocks are small.

```json
{ "layout": "continuum.layout/0",
  "places": [{ "place": "dock", "x": 0, "y": 0, "w": 12, "h": 12 }, …],
  "paths":  [{ "from": "dock", "to": "pond", "points": [{ "x": 6, "y": 6 }, { "x": 6, "y": -16 }] }, …],
  "things": [{ "place": "pond", "id": "pond-water", "kind": "thing", "as": "water", "is": "water", "cells": [{ "x": 6, "y": -16 }], "radius": 6 },
             { "place": "dock", "id": "dock-door", "kind": "door", "as": "door", "cells": [{ "x": 6, "y": 10 }] }, …],
  "bounds": { "x": -4, "y": -26, "w": 20, "h": 64 } }
```

- `places`: one square per place, in the order they were laid out.
- `paths`: one per pair of places joined by an exit, from center to center (a straight line or one bend). Build a walkway along it.
- `things`: one entry per thing (`count` gives several cells) and per door. `as` is layout's **output only** (never a field in a record): what to build, a core noun, `door`, or `marker` (anything the vocabulary can't name: draw a sign or a placeholder block). `radius` is set for **area nouns** (`water`, `ground`): fill a disc of that radius around the cell, clipped to the place's square. That's what makes a pond a pond.

## Building it in a block game

| `as` | Suggested |
| --- | --- |
| `water` | Water blocks in the disc, one or two deep |
| `ground` | Grass, sand, dirt or floor in the disc |
| `path` | A walkway block at the cell, and along `paths` |
| `structure` | A small build: planks for a dock, a wall, a hut |
| `plant` | A tree, bush or flower |
| `rock` | A stone block or boulder |
| `item`, `container` | A chest, crate or pickup |
| `seat` | A bench or stool |
| `light` | A lantern, torch or glowing block |
| `sign` | A sign showing the thing's `name` (escaped, capped) |
| `creature`, `npc` | A mob or NPC of your own, or a marker |
| `door` | A gate or doorway; a door with a `link` leads to another world |
| `marker` | A placeholder block with the thing's `name` |

Read `like` and `components` too: a `suikoi/koi` your game doesn't know is still a `creature`. One `as` covers many things (lily pads, reeds and maples are all `plant`): pick by `name`/`description` if you like, or by the cell's surroundings (in water: a lily pad; near water: reeds; else: a tree).

**Walled tile games** (rooms with walls, like a dungeon or a top-down MMO zone): make each place's square floor with a ring of wall tiles around it, and carve each path as a corridor 3 cells wide (the path cell and one on each side), cutting through the walls where it meets a room. Doors go on the floor, not in the wall ring.

**Build order:** areas (water, ground) first, then paths, then structures (a dock's planks go over its water), then everything else, then doors. If your water flows, place still or source water for imported areas so a pool stays a pool. Put the world on flat ground or carve a flat area first; heights are yours to choose.

**Check it:** `node packages/world/bin/expect.ts <world> --check build.json` grades what you built, cell by cell ([expect.md](expect.md)); `--svg ref.svg` draws this reference to hold a screenshot against (each thing as a small shape for its family with its name, so things the vocabulary can't name still read as what they are; the hub and the record page use the same drawing). By eye: after building the pond you should see a round pool of water with lily pads, a few koi and lanterns, a plank dock to the south with a bench and a sign, and a path south to a clearing with trees, a rock and a keeper. If you only logged it, it isn't done.

## The algorithm

Integers throughout; the one float step is `round(at × (side − 1))`, rounded half up.

1. **Sizes:** small 12, medium 20, large 32 cells square (missing or unknown: medium). Gap between places: 6.
2. **Place by exits:** the `start` place's square at (0, 0). Then breadth-first, each place's exits in the order written: an exit to a place not yet laid out puts it beside this one, `gap` cells away, in the exit's direction (`n`/`up` above, `s`/`down` below, `e`/`in` right, `w`/`out` left, none: right), centered on the cross axis (`center − ⌊side/2⌋`; a square's center is `x + ⌊w/2⌋`). If that spot overlaps a square already laid out (within `gap`), slide it another `side + gap` in the same direction, up to 64 times. Exits to places not in `places` (chunks, links) are skipped.
3. **Unreached places:** in a row below everything (`max bottom + gap`), starting at the leftmost `x`, in the order written, `gap` apart.
4. **Paths:** for each exit between two laid-out places, once per pair (first seen wins), center to center; if neither coordinate matches, bend at (`to.x`, `from.y`).
5. **Things:** with `at`, the cell is `x + round(clamp(at.x) × (w − 1))`, likewise `y`. Without `at`, the k-th such thing in its place goes at `x + 2 + (3k mod (w − 4))`, `y + 2 + ⌊3k / (w − 4)⌋ × 3`. `count` (1 to 64) gives cells at `+2·(i mod 4)` across and `+2·⌊i/4⌋` down from there, clamped to the square. `as` is `is` if it's a core noun, else `like` if that is, else `marker`. Area nouns get `radius = ⌊min(w, h) / 3⌋`.
6. **Doors:** after all things, in order; the cell from `at`, or the square's center.
7. **Bounds:** the box around all squares.

Conformance section `layout` pins this down, including edge cases. Change it only through a [proposal](proposals/README.md).
