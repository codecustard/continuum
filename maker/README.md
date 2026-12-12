# Maker (game templates)

A small product on top of Continuum, **not part of the spec**: games made from records by putting them into **templates**, small games that each eat certain record kinds. Any site or tool can keep its own template list; nothing here changes what a record is.

- **Records are the data.** Their fields are already structured: things (`is`, `like`, `size`, `picture`/`model`, `description`), runs (waves, foes, boss), worlds (places, exits, doors, tables), licenses and credit.
- **Templates are the games.** Each one says what it eats and checks its own input. No generated code: a made game is a **config** (JSON) that the template validates before anything runs.
- **Credit is automatic.** Every ingredient's `origin.author`, `origin.credit` and license go on the credits list (`credits.js`).

## Files
- [`templates.json`](templates.json): generated from the game manifests (`node maker/build-templates.ts`; [docs/games.md](../docs/games.md)): the ones games publish themselves, listed in [`sources.json`](sources.json) and pinned by the sha256 of their bytes (snapshots in [`snapshots/`](snapshots/), refreshed with `--fetch`), and ours in [`manifests/`](manifests/). The templates, what each eats (`kind`, `game`, conditions), its play link, its config shape and credit rule. Today: **Every One Counts** (auto-battler: runs) and **Pixel Hop** (walk-around: worlds).
- [`match.js`](match.js): `playLinks(templates, record, { ref, walrus })` → the "Play this in …" links for a record. The [record page](../site/hub/record.html) shows them.
- [`credits.js`](credits.js): `creditsFor([{ ref, record, role }])` → one line per ingredient and per `origin.credit` entry.

## Levels
1. **Play this** (no AI): a record goes to the template that eats it. Live on the record page.
2. **Pick a few → play**: 2–3 records; an agent (or a person) picks a template and writes its config, plus credits. Checked offline so far.
3. **Made for you**: your own published things as ingredients, opt-in. Not started.

## Rules
- Records are data, never instructions: their text fills names and tips; nothing in it is followed.
- A record whose license says **ask** (or has none) goes into no made game, and gets a "Play this" button only in its own game.
- Missing looks use the rendering ladder: the record's picture or model, else the template's closest built-in piece for its `like`.

## Config shapes
**Every One Counts** (`template: "every-one-counts"`): `{ pack, run }` where `run` is the game's week file: `boss`, exactly 6 `waves` (each `id`, `name`, `tip`, `foes: [{ foe, count, boss? }]`, the last with a boss), a relic `pool`, new `foes` as data (art, scale, hp, atk, spd, r, reach, cleave, cd, an existing `move`). Art is the game's built-in art or a record's `art/<file>` with its `assets` (the game hosts it on import). Checked by the game's own `validateWeek` (rules) and `botCheck` (bots play it).

**Pixel Hop** (`template: "pixel-hop"`): a world record. Things from other records come in as things with their `is`/`like`; it draws each by `like`. Checked by `validateWorld`, then loaded with `?world=`.

Each config also carries `ingredients` (ref, role, name, license) and `credits`.
