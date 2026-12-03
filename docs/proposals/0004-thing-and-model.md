# 0004: `kind: thing` records and the `model` component

Status: accepted (2026-12-02); second implementation done 2026-12-03 (C++ header and Godot addon pass `thing-validate`) · Author: codecustard · Games that need it: Hiili (voxel MMO, sharing player sculptures); any game sharing single objects

## Problem
The first outside game to publish (Hiili, via its developer's agent) shares players' sculptures. Its friction report named two gaps:
1. **No shared kind for a single object.** It had to wrap each sculpture in a one-place world.
2. **No agreed way for a thing to point at its own 3D model.** It invented `hiili/sculpture` with file names, so no other engine can find the model.

## Change
- **`kind: thing`** ([content.md](../content.md#thing)): the envelope plus `body: { vocab, rating, thing }`, where `thing` is a world's thing without `at`, `table` or `count`. Checked by `validateThingRecord`.
- **`model` component** ([vocabulary.md](../vocabulary.md#components-4)): `{ glb?, vox?, cell_m?, up? }`, each file an `assets` name or a `walrus:`/`https:` reference; `cell_m` required with `vox`. Engines that can load the file draw it; others draw `like`.
- Additive within `/0`. `assets` names referenced by `model` must exist.

```json
"components": { "model": { "glb": "sculpture.glb", "vox": "sculpture.vox", "cell_m": 0.03125, "up": "y" } }
```

## Compatibility
- Old readers skip an unknown kind (`thing`) and an unknown component (`model`): both already documented behavior.
- Hiili's existing one-place-world records stay valid; new ones can add `model` and/or switch to `kind: thing`.

## Conformance
`world-validate` gains `valid/model` and `invalid/bad-model` (missing asset, `vox` without `cell_m`). Thing records: reference tests now; a `thing-validate` section comes with the second implementation (Hiili's C++ validator, or `ports/cpp`), which this proposal still owes.

## Alternatives
- Keep wrapping objects in one-place worlds: works, but every reader has to guess which thing is "the" object.
- A top-level `model` field on the envelope: models belong to things (a world can hold many), so a component fits.
- Require glTF only: voxel games want exact cells, not a mesh; allow both.
