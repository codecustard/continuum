# 0003: `continuum.layout/0`, worlds on a grid

Status: accepted (2026-12-02) · Author: codecustard · Games that need it: block, voxel and tile games (first: a C++ voxel MMO)

## Problem
The first outside integration (a C++ voxel MMO, driven by its developer's agent with one prompt) loaded the pond and added a `/continuum pond` command, but built "nothing meaningful in the game". A world says what's there, not where in blocks; nothing told the agent how big a place is, where places sit relative to each other, or which cells hold the water. Every grid game would invent its own answer, and none would match.

## Change
An optional, deterministic layout: places become squares laid out along their exits, things and doors become cells, area nouns (water, ground) get a radius, and paths join connected places. Spec: [layout.md](../layout.md). Engines that draw worlds their own way are unaffected.

## Compatibility
Nothing in records changes. The layout is derived from them.

## Conformance
New section `layout` (5 cases: pond, savanna, Lantern Mine, a minimal world, and an edge-case world with a crowded hub, unreachable places, things without `at`, counts and corners). Passing: reference (`packages/world`), C++ (`ports/cpp`).

## Alternatives
- Leave layout to each engine: what failed in the first run.
- Put coordinates in every record: authors would have to think in blocks, and the meaning-first format would turn into a level format.
- A layout per engine type (2D, voxel, side-scroller): more to specify; start with one grid that 2D tile games can use too.
