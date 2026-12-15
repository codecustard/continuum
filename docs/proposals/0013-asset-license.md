# 0013: A license per asset (`assets` entries may say their own license)

Status: parked (Dec 12): asked for by eval runs, not by a game that publishes; back to draft when one does · Author: codecustard · Games that need it: Goblins vs. Fishfolk, the GDQuest Open RPG, the SelinaDev roguelike, the 2D Platformer Starter Kit (integration eval, Dec 11)

> **In plain words:** Each picture, sound or model inside a record could have its own license, for things made from pieces with different licenses.

## Problem
A record has one `license`. Real game content mixes them: the code and levels are MIT, the sprites are Kenney's CC0, a texture is a CC-BY 2.0 photo, the music is CC-BY. In the integration eval four of six agents hit this. They either left pieces out (the giant turtle went out untextured because its shell photo is CC-BY 2.0 and the record was MIT) or put the other licenses in free text in `origin.credit[].role` (40 characters), where no reader can act on them.

## Change
An `assets` entry may be an object with its own `license` (SPDX id or `LicenseRef-…`, same rules as the record's) and optional `credit` (the `origin.credit` entry shape, one). A plain string entry stays as today and is under the record's `license`.

```json
"license": "MIT",
"assets": {
  "turtle.glb": "Xk3…blob",
  "shell.png": { "ref": "Pq9…blob", "license": "CC-BY-2.0", "credit": { "name": "James St. John", "role": "shell photo", "link": "https://commons.wikimedia.org/…" } }
}
```

Reading it:
- **What a reader may do with the whole record** is the strictest reuse among the record's `license` and every asset's `license` (`ask` > `share-alike` > `credit` > `free`). One `reuseOf(record)` answer, the same in every library.
- **Per asset:** a game that uses only some files may go by those files' own licenses (`reuseOfAsset(record, name)`).
- **Credit:** a game shows `origin.credit` plus each asset's `credit` it uses.

## Compatibility
- Old records: every entry is a string, so they read the same (the record's `license` covers all).
- Readers that don't know the object form: an object where they expect a string is not a blob id they can fetch, so they skip that asset (as for any unreadable asset) and the record still loads. They don't learn the stricter license. That's why the record's own `license` should be the one most of it is under, and a publisher who needs every reader to see the strictest one can set it on the record.

## Conformance
New section cases in `license`: a record's reuse with mixed asset licenses (MIT + CC0 → credit; MIT + CC-BY-SA-2.0 → share-alike; CC0 + `LicenseRef-x` → ask; an invalid asset license → ask), `reuseOfAsset` per file, and validation (object entry needs `ref`; `license` well-formed). Reference first, then Godot, C++, C#.

## Alternatives
- A list of licenses on the record (`licenses: [...]`): says what but not which file, so a game using only the model can't tell it's allowed.
- SPDX expressions (`MIT AND CC-BY-4.0`): readers would need an expression parser, and it still doesn't say which file.
- Split into one record per license: works today, but a creature's model and its texture belong together; splitting breaks `parent` and credit.
