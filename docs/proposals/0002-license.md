# 0002: `license` on records

Status: accepted (2026-12-01) · Author: codecustard · Games that need it: any game or agent reusing records from the catalog

## Problem
Records are meant to be reused: loaded, remixed, copied into other games. Nothing says whether that's allowed. An agent browsing published worlds can't tell a world meant for remixing from one the author wants kept as is, so the safe default is to reuse nothing, and the library stays empty in practice.

## Change
An optional envelope field, `license`: an SPDX license id or `LicenseRef-<name>`. A malformed value is an error. `reuseOf(license)` maps it to `free | credit | share-alike | ask`; no license, an unknown id or a non-commercial/no-derivatives license is `ask`. Spec: [content.md](../content.md#license).

```json
{ "schema": "continuum.content/0", "game": "suikoi", "kind": "world", "id": "the-pond", "...": "...",
  "license": "CC-BY-4.0" }
```

## Compatibility
- Old records have no `license`: they read as `ask`, which is what readers had to assume anyway.
- Engines that don't know the field ignore it (unknown top-level fields are allowed).

## Conformance
New section `license` (16 cases): `valid` and `reuse` for well-formed, malformed and non-string values. `world-validate` gains `valid/licensed` and `invalid/bad-license`. Passing `license`: reference, Python port, Godot addon.

## Alternatives
- Free text ("credit me please"): readable by people, not by agents or games.
- A fixed Continuum-only list of licenses: reinvents SPDX, which tools already understand.
- Make CC-BY the default: changes the meaning of every record already published without asking their authors.
