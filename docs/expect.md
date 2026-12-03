# Did it import right? (`continuum.expect/0`)

After a game loads a world, "does it look right?" has no answer unless someone says what right is. This gives a pass/fail.

There are two levels, and a game claims only the ones it does:

| Level | Who | Correct means |
|---|---|---|
| **Meaning** | every game | every place is there, every thing is there in its place with its count, every door, and the places are joined the way the exits say. How it looks is up to the game. |
| **Layout** | games that use [continuum.layout/0](layout.md) | also: every thing on the cell the layout gives it. One constant offset is allowed (where the game puts the world's corner is its own business). Height, slopes, art and decoration between cells are free. |

## Before building: what to expect

```
node packages/world/bin/expect.ts conformance/worlds/pond.world.json              # checklist
node packages/world/bin/expect.ts conformance/worlds/pond.world.json --json       # same, as data
node packages/world/bin/expect.ts conformance/worlds/pond.world.json --svg ref.svg  # reference top-down
```

The SVG is the layout drawn from above (north up, one square per cell). Put a top-down screenshot of your build next to it. It's for people; the check below is the exact version.

## After building: report and check

The game (or its agent) writes what it built as a `continuum.build/0` report:

```json
{
  "report": "continuum.build/0",
  "places": ["pond", "dock", "path"],
  "parts": [
    { "id": "pond-koi", "place": "pond", "count": 5 },
    { "id": "pond-water", "place": "pond", "cells": [{ "x": 110, "y": 40 }] }
  ],
  "exits": [["pond", "dock"], ["dock", "path"]]
}
```

- `parts`: one entry per thing or door it built, by the record's id. `count` defaults to the number of `cells`, else 1.
- `cells` only if the game claims layout: the grid cell of each copy, in the game's own block coordinates. `y` is the layout's row: **z** in a y-up 3D game. For water and ground areas give the center.
- **Report what's in the world, not what you meant to build.** Read the blocks back (or record each placement as it happens). A report copied from `layout()` always passes and proves nothing.
- Any file name works; the report is known by its `"report"` field.
- `exits`: pairs of place ids it connected. Leave it out if the game has no notion of connected places.

```
node packages/world/bin/expect.ts pond.world.json --check build.json
21/21 parts present; layout matches (16/16)
```

Exit code 0 means it passed. A failure names each problem: `dock-bench (seat) missing`, `pond-koi: 2 built, 5 expected`, `pond-water: at (17, 9), layout says (10, 9)`. In code: `expectWorld(record)` and `checkBuild(record, report)` from `packages/world`.

A game that doesn't use layout reports no cells and gets `layout not claimed`. That's a pass, not a failure.
