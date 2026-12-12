# Make your game composable

Other games' creatures, characters and items can do more than reskin yours: they can play differently, with your game's own pieces. For that, your game says what it eats and how it plays, in one file: a **game manifest** (`continuum.game/0`). Put it at `continuum.game.json` in your repo, or at `/.well-known/continuum.game.json` on your site. Tools and agents read it to compose content for your game. The [compose-for-a-game](../.claude/skills/compose-for-a-game/SKILL.md) skill uses it, and the hub uses it for "Play this in …" links (`maker/templates.json` is generated from the manifests in `maker/manifests/`).

The manifest is not part of the record spec. Records stay descriptive: a ghost record says it is a ghost, and your manifest says what a ghost can be in your game. Unknown fields are ignored. Schema: [`packages/world/vocab/game-manifest.schema.json`](../packages/world/vocab/game-manifest.schema.json).

## What goes in it

| Field | What |
| --- | --- |
| `manifest`, `game`, `name`, `about` | `"continuum.game/0"`, your game's slug (as in its records' `game`), a name, a line |
| `play`, `known` | Records your game can open directly, and the link pattern for each (`{blob}`, `{ref}`); fixed links for particular refs |
| `eats` | The configs you accept (a pack, a run, a level, a world): `id`, `does`, `from` (which record kinds, or `like:<noun>`, can feed it), `schema` (JSON Schema) or `schema_url`, `slots` (the parts a record can fill), `save` (where a config goes; private by default) |
| `behaviors` | Your pieces: `id`, `does` (one line), `for` (which config and slot, e.g. `run.foe`), `params` (`[min, max]` or allowed values), `cost`, and `suits`: the **shared behavior words** it fits |
| `budgets` | Limits a config keeps (stats per character, wave sizes) |
| `check` | `command` (with `{file}`) and/or `url`, returning `{ok, problems: [{path, why}], metrics: {…}}`; `targets`: metric → `[min, max]` a good config lands in |
| `credit` | `where`: how your game shows credit |

Validate it: `node packages/world/bin/validate.ts continuum.game.json`.

## Shared behavior words

[`vocab/behaviors.json`](../packages/world/vocab/behaviors.json): 30 words for what things do: `armored`, `aura`, `breath`, `burn`, `burrow`, `charge`, `explode`, `fast`, `fly`, `fragile`, `freeze`, `glow`, `heal`, `leap`, `lucky`, `phase`, `poison`, `ranged`, `revive`, `ride`, `roar`, `shield`, `slow`, `split`, `stomp`, `summon`, `swim`, `taunt`, `thorns`, `wear`.

Each word lists what suggests it: words in a record's name or description (ghost, spirit → `phase`, `fragile`), or `like:`, `size:`, `setting:` and `prop:` from its meaning (a huge thing → `stomp`, `armored`, `slow`). [`meaning()`](meaning.md) returns them as `suggests`, the same in every library (conformance section `meaning`). A suggestion is a hint for a composer, never a rule. Your manifest's `suits` maps your pieces onto these words, so a ghost means "phase" in every game that has a phase-like piece.

## A small example

```json
{
  "manifest": "continuum.game/0", "game": "slime-cellar", "name": "Slime Cellar",
  "eats": [{ "id": "enemy", "does": "One enemy: name, picture, hp, speed, damage, one trait.", "from": ["like:creature"],
             "schema": { "type": "object", "required": ["name", "hp", "speed"], "properties": { "name": { "type": "string" }, "hp": { "type": "integer", "minimum": 1, "maximum": 40 }, "speed": { "type": "number" }, "trait": { "enum": ["ghostly", "armored", "splits", "flies"] } } },
             "save": "res://enemies/<id>.tres" }],
  "behaviors": [
    { "id": "trait:ghostly", "does": "half of hits pass through it", "for": ["enemy"], "suits": ["phase", "fragile"] },
    { "id": "trait:armored", "does": "takes 1 less damage per hit", "for": ["enemy"], "suits": ["armored", "shield"] },
    { "id": "trait:splits", "does": "splits in two when it dies", "for": ["enemy"], "suits": ["split"] },
    { "id": "trait:flies", "does": "ignores floor hazards", "for": ["enemy"], "suits": ["fly"] }
  ],
  "budgets": { "enemy.hp": [1, 40] },
  "check": { "command": "godot --headless --script res://tests/check_enemy.gd -- {file}", "targets": { "win_rate": [0.3, 0.7] } },
  "credit": { "where": "The credits screen lists each enemy's maker." }
}
```

## How a composer uses it

1. `continuum add` brings each record in (license checked, pinned, art, credit). Each comes with `meaning().suggests`.
2. For each record and slot, it takes your pieces whose `suits` share a word with the record's suggestions (`piecesFor(manifest, suggests, slot)` in `packages/world`), best match first, and fills their `params` inside your budgets.
3. It writes a config matching your `schema`, runs your `check`, adjusts until `ok` and the metrics are inside `targets`, and saves where `save` says. The dev sees it before anything is published.

Only the manifest changes between games. Every One Counts and Pixel Hop manifests: [`maker/manifests/`](../maker/manifests/).
