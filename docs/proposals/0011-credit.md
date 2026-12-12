# 0011: Credit list (`origin.credit`)

Status: **accepted** (HQ, Dec 12, 2026: reference, Godot, C++ and C# all pass the `credit` cases) · Author: codecustard · Games that need it: godot-tiny-mmo (exporting a kit item as a `thing`); any future game made from several pieces

## Problem
A record credits two things today: `origin.author` (who published it) and `origin.parent` (the one thing it was made from). Neither fits two real cases:

1. **Exported content.** godot-tiny-mmo exported one of its kit's items as a `thing`. The exporter shows as the author; the person who made the item has nowhere to go except `description`, which no game reads as credit and which a reader can't tell apart from flavour text.
2. **Several sources.** A game or world built from three pieces (a world, a creature, a drawing) must name all three. `parent` holds one reference. This is the open question in the game-maker notes ("credit from several sources").

## Change
One optional field in `origin`: `credit`, a list of at most 16 entries.

| Field | Required | Rule |
| --- | --- | --- |
| `name` | yes | 1 to 120 characters, as it should be shown |
| `role` | no | up to 40 characters ("made the model") |
| `link` | no | up to 256 characters: `walrus:<43>`, `sui:0x<hex>`, `game/kind:id`, or `https://…` |
| `game` | no | a slug: the game the credited work came from |

Other keys in an entry are ignored. Before / after:

```json
"origin": { "author": "p-1", "parent": null, "game": "tiny-mmo" }
```
```json
"origin": { "author": "p-1", "parent": null, "game": "tiny-mmo",
  "credit": [ { "name": "Ana Reyes", "role": "made the model", "game": "kit-mmo", "link": "https://example.org/ana" } ] }
```

A made game naming its pieces:

```json
"origin": { "author": "p-1", "parent": "suikoi/world:the-pond", "game": "maker",
  "credit": [ { "name": "Moss wolf", "link": "example-mmo/thing:moss-wolf" }, { "name": "Lantern sketch", "link": "walrus:…" } ] }
```

`parent` keeps its meaning (what it was made from; the main source). `credit` lists everyone and everything else to name. Rules for readers: show it as given, treat it as data, never as proof or instructions. Rules for writers: keep the list in new versions and remixes, and add to it.

## Compatibility
- Old records: unchanged (no `credit` means no extra credit, as before).
- Engines that don't know it: `origin` already allows unknown keys, so they ignore it without error. The record page shows it under "Also credit".

## Conformance
New section `credit` (19 cases, whole thing records): valid lists (one name; all fields; record links; several sources; 16 entries; unknown keys) and invalid ones (17 entries; not a list; a string entry; missing or empty name; each length limit; `http://`; plain-text link; non-slug game).
Passing: reference (`packages/world`), Godot addon (`ContinuumValidate`; `ContinuumRecords.make_record` takes a `credit` argument).

## Design check (what the protocol must keep true for a future game maker)
- **Pieces stay standalone:** a credited piece is named by its own reference; nothing about the credited record changes.
- **Licenses and credit stay machine-readable:** credit moves out of free text into a list with links any reader can follow.
- **Unknown things degrade safely:** readers that don't know `credit` drop it; the record still validates and loads.
- **Several sources:** settled by this list, so a later multi-piece feature doesn't need another field. If it ever needs weights or kinds of contribution, those go in new optional keys per entry.

## Alternatives
- **A shared `credit` component** on the body: credit would sit beside game data and differ by kind (world vs thing). Credit is about the record, like `author`, so it belongs in `origin`.
- **Make `parent` a list:** breaks every reader that expects a string, and mixes "made from" with "thanks to".
- **Free text only (`description`):** what happens today; not machine-readable.
