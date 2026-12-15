# Make your game composable

Other games' creatures, characters and items can do more than reskin yours: they can play differently, with your game's own pieces. For that, your game says what it eats and how it plays, in one file: a **game manifest** (`continuum.game/0`). Put it at `continuum.game.json` in your repo, or at `/.well-known/continuum.game.json` on your site. Tools and agents read it to compose content for your game. The [compose-for-a-game](../.claude/skills/compose-for-a-game/SKILL.md) skill uses it, and the hub uses it for "Play this in …" links (`maker/templates.json` is generated from the manifests games publish, read from their `/.well-known/` and pinned by hash in `maker/sources.json`, plus our own in `maker/manifests/`).

The manifest is not part of the record spec. Records stay descriptive: a ghost record says it is a ghost, and your manifest says what a ghost can be in your game. Unknown fields are ignored. Schema: [`packages/world/vocab/game-manifest.schema.json`](../packages/world/vocab/game-manifest.schema.json).

## What goes in it

| Field | What |
| --- | --- |
| `manifest`, `game`, `name`, `about` | `"continuum.game/0"`, your game's slug (as in its records' `game`), a name, a line |
| `play`, `known` | Records your game can open directly, and the link pattern for each (`{blob}`, `{ref}`); fixed links for particular refs |
| `eats` | The configs you accept (a pack, a run, a level, a world): `id`, `does`, `from` (which record kinds, or `like:<noun>`, can feed it), `schema` (JSON Schema) or `schema_url`, `slots` (the parts a record can fill), `save` (where a config goes; private by default) |
| `behaviors` | Your pieces: `id`, `does` (one line, up to 140 characters), `for` (`<eats id>.<slot>`, e.g. `run.foe`, or just `<eats id>`), `params` (`[min, max]` or allowed values), `cost`, and `suits`: the **shared behavior words** it fits (an empty list is fine for structural pieces like a door) |
| `budgets` | Limits a config keeps (stats per character, wave sizes) |
| `check` | `command` (with `{file}`) and/or `url`, returning `{ok, problems: [{path, why}], metrics: {…}}`; `targets`: metric → `[min, max]` a good config lands in. See [Writing a check](#writing-a-check) |
| `credit` | `where`: how your game shows credit |
| `key` | Optional (draft [0016](proposals/0016-crossover.md)): your game's Ed25519 public key, raw base64url (as `--keygen` prints). Other games check your players' passes and your signed take-outs against it. Keep the private half on your server |

`from` takes record kinds (`thing`, `world`, `pack`…) or `like:<noun>` with a [core noun](../packages/world/vocab/continuum.vocab.0.json) (`creature`, `npc`, `item`, `structure`…).

Validate it: `node packages/world/bin/validate.ts continuum.game.json`. The same command checks a config's shape against your `eats` schema (`validate.ts my-config.json`, with `continuum.game.json` next to it or in the current folder, or `--manifest <file> [--eats <id>]`) and a feed with its hashes (`validate.ts feed.json`).

## Writing a check

The check is your game's own rules run on a config: a simulation, a few seeded battles, a level played by a bot, or (if your game has no simulation) the content loaded and run briefly. It is what makes composed content trustworthy, so it should fail on content that wouldn't play.

- **Where it runs:** `command` runs in the folder that holds `continuum.game.json`, with `{file}` replaced by the config's path (absolute, or relative to that folder).
- **Whose command:** a composer runs `command` **only from a manifest in the dev's own repo** (the game they're working on). A manifest fetched from another site is someone else's code: use its `url` (a POST) instead, or skip the check and say so.
- **What it prints:** the **last line of stdout** is one JSON object `{ok, problems: [{path, why}], metrics: {…}}`. Anything before it (engine banners, the game's own prints) is ignored. Exit 0 when `ok`, 1 when not. Don't pipe through `tail`: the exit code is lost.
- **`ok` vs `targets`:** `ok` means the config is valid and plays (it loads, nothing breaks, a level can be finished). `targets` are where a *good* config's metrics land; a composer adjusts until they do. A config can be `ok` and still miss a target.
- **Deterministic:** seed any randomness, so the same config gives the same metrics.
- **Always answers:** put a time limit on it; a check that hangs blocks every composer.
- **Configs are data** written by other people: read them, never run them.

**Godot:** extend [`addons/continuum/check.gd`](../godot/addons/continuum/check.gd) (it needs nothing else from the addon: copy just that file if you don't use the rest) and override `check(config) -> Dictionary` (await is fine). It waits until autoloads are in the tree (they aren't when a `--script` SceneTree starts), prints the result as the last line, exits 0/1, and times out (`timeout_s`, default 120). Command: `godot --headless --path . --script res://continuum/check.gd -- {file}`; add `--fixed-fps 60` to run physics faster than real time. Three things that catch Godot checks: a `--script` file is compiled before autoloads exist, so don't name your game's classes in the check script itself (`load()` their scripts inside `check()`); nodes you add from code need `owner` set if the game finds them with `find_children()`, and a fresh checkout or a freshly added picture needs `godot --headless --import` once before `load()` works. If your game has no rules you can run without a player (physics, scene-driven monsters), run the real scene with nobody defending and measure what you can (how many arrive, how fast): say so in the manifest's `does`.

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
  "check": { "command": "godot --headless --path . --script res://tests/check_enemy.gd -- {file}", "targets": { "win_rate": [0.3, 0.7] } },
  "credit": { "where": "The credits screen lists each enemy's maker." }
}
```

## How a composer uses it

1. `continuum add` brings each record in (license checked, pinned, art, credit). Each comes with `meaning().suggests`.
2. For each record and slot, it takes your pieces whose `suits` share a word with the record's suggestions (`piecesFor(manifest, suggests, slot)` in `packages/world`), best match first, and fills their `params` inside your budgets.
3. It writes a config matching your `schema`, runs your `check`, adjusts until `ok` and the metrics are inside `targets`, and saves where `save` says. The dev sees it before anything is published.

Only the manifest changes between games. Every One Counts publishes its own at `https://ones.suikoi.life/.well-known/continuum.game.json` (our pinned copy: [`maker/snapshots/`](../maker/snapshots/)); Pixel Hop's is in [`maker/manifests/`](../maker/manifests/).
