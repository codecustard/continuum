# 0007: Encounters and kind records (records that explain themselves)

Status: section 1 (`encounter`) **draft**, built for review (reference + Godot, conformance `encounter-validate`; waiting on Every One Counts to publish one and Block Party to read it); section 2 (kind records) **parked: no game needs it yet** (2026-12-03) · Author: codecustard · Games that need it: Every One Counts (runs), Suikoi (koi), Hiili (wants to show other games' content), any wave, arena or tower-defense game

> **In plain words:** A game could share an encounter (a wave of foes, a boss fight) that other games can stage their own way, and records could explain their own kind.

## Problem
Worlds work in every engine because their body is written in shared words. Most other content isn't: an Every One Counts run's `body` is its own private format. To let Hiili use one, we wrote a guide into this repo (`docs/games/every-one-counts.md`). That doesn't scale and isn't a protocol:

- every game needs someone to write a decoder here, so this repo becomes a gatekeeper;
- agents and the hub can only use content someone has documented by hand;
- guides drift from what games actually publish.

## Change
Two pieces. After them, nothing about a specific game lives in this repo.

### 1. A shared `encounter` kind
Many games have "waves of foes, then a boss". `kind: "encounter"` says it in shared words. Spec text: [content.md#encounter](../content.md#encounter). Example, made from the real Every One Counts run *Sugar vs. Ants*: [examples/encounters/sugar-vs-ants.encounter.json](../../examples/encounters/sugar-vs-ants.encounter.json).

```json
"body": {
  "vocab": "continuum.vocab/0",
  "rating": "everyone",
  "description": "A horse-sized duck crashes the block party.",
  "waves": [
    { "name": "20 geese and 6 raccoons", "description": "Raccoons get angry when hurt.",
      "creatures": [ { "is": "eoc/goose", "like": "creature", "count": 20 },
                     { "is": "eoc/raccoon", "like": "creature", "count": 6 } ] },
    { "name": "a horse-sized duck",
      "creatures": [ { "is": "eoc/duck", "like": "creature", "boss": true, "components": { "eoc/foe": { "hp": 400 } } },
                     { "is": "eoc/goose", "like": "creature", "count": 24 } ] }
  ],
  "components": { "eoc/week": { "challenges": ["norecruit"] } }
}
```

- `waves[]` in order (1–64); each has optional `name` and `description` and `creatures[]` (1–32) with `is` (the game's word), `like` (a core noun, required when `is` isn't one), optional `name`, `count` (1–1000) and `boss: true`.
- Everything only the publishing game understands goes in namespaced `components`, on the body or on a creature, exactly like world things. Each component is capped at 4 KB, so a game's full run file doesn't fit in one: keep the game's own record and point the encounter at it with `origin.parent` (the example does this).
- A reader's minimum: spawn each wave's creatures (`like`, `count`, scaled to taste) in order; the wave with a boss is the last fight. To pick one of your own creatures, match on `name` first ("Sugar ant"), then `is`; `like` is only a core noun (usually `creature`), the last fallback.
- Caps (`waves` 64, `creaturesPerWave` 32) stay out of the shared `caps` section while this is a draft.

**Trimmed from the first draft (2026-12-07), until a game reads them:** top-level `boss` (the `boss` flag says it), `size` and `traits` on creatures (the vocabulary rule wants several games using a word first), `rewards`, `goals`. `blurb`/`tip` became `description`, the word every other kind uses. Each can come back as an addition.

**Built:** reference `validateEncounterRecord` and the Godot addon's `encounter_record` agree on the new conformance section `encounter-validate` (18 cases); so does the C++ header (`validate_encounter_record`, `encounter_waves`). The validate CLI checks encounters in full.

**Before acceptance:** a game publishes one and another game plays it. Every One Counts publishes its runs as encounters (or alongside them), and Block Party reads them (it already reads Every One Counts runs as guest lists).

**A game plays one (2026-12-08):** an outside C++ voxel MMO fights encounters with an admin command. Its reader, built from the first draft, takes `examples/encounters/sugar-vs-ants.encounter.json` as is: all six waves in order, every count, the boss flag on the last wave. That is the "another game plays it" half; acceptance still needs a game that publishes one. What it showed:
- It still reads the first draft's `blurb` (body) and `tip` (wave), so our `description` lines come through empty. Readers should take `description`; a reader built from the first draft can take both.
- `like` must be a core noun, so every creature is `like: creature` and its own animals can't be matched from it. It falls back on the namespaced `is` (`eoc/sva-raider`), which it can't match either, and draws stand-ins. The creature's `name` ("Raider", "Sugar ant") is the best hint for matching; the docs should say so. No new rule.

### 2. Kind records: games describe their own content (parked)
For content no shared kind fits, a game publishes one **kind record** and points its content at it with `describedBy`:

```json
{
  "schema": "continuum.content/0",
  "game": "every-one-counts",
  "kind": "kind",
  "id": "encounter-extras",
  "name": "Every One Counts runs",
  "origin": { "author": "0xccgg", "parent": null, "game": "every-one-counts" },
  "license": "CC0-1.0",
  "published": "2026-12-03T00:00:00Z",
  "body": {
    "describes": { "game": "every-one-counts", "kinds": ["encounter", "pack"] },
    "summary": "Wave battles: each week is six waves of silly foes, then a boss.",
    "words": {
      "eoc/goose": { "like": "creature", "says": "the common foe; comes in crowds" },
      "eoc/raccoon": { "like": "creature", "says": "gets angry when hurt", "traits": ["enrages"] },
      "eoc/pinata": { "like": "creature", "says": "bursts into smaller ones", "traits": ["splits"] }
    },
    "fields": {
      "components.eoc/week.challenges": "ids of optional goals; texts are in body.goals"
    },
    "play": "https://ones.suikoi.life/?walrus={blob}",
    "example": "walrus:<a published encounter>"
  }
}
```

A second example: **Suikoi**, whose koi show up in other games through the pond's catch table and take-outs. Its kind record says what a koi is and how to draw one, so no game hard-codes Suikoi:

```json
{
  "schema": "continuum.content/0",
  "game": "suikoi",
  "kind": "kind",
  "id": "koi",
  "name": "Suikoi koi",
  "origin": { "author": "0xccgg", "parent": null, "game": "suikoi" },
  "license": "CC0-1.0",
  "published": "2026-12-03T00:00:00Z",
  "body": {
    "describes": { "game": "suikoi", "kinds": ["world", "takeout"] },
    "summary": "A koi pond game. Koi are caught, kept and bred; each has a pattern.",
    "words": {
      "suikoi/koi": { "like": "creature", "says": "an ornamental carp, 15–60 cm", "traits": ["swims"] },
      "suikoi/lantern": { "like": "light", "says": "a stone pond lantern" },
      "suikoi/lily": { "like": "plant", "says": "a lily pad on water" }
    },
    "components": {
      "suikoi/koi": {
        "pattern": { "says": "the koi's colouring", "values": {
          "kohaku": "white with red patches", "sanke": "white with red and black patches",
          "showa": "black with red and white patches", "ogon": "solid metallic gold" } },
        "generation": "how many times it was bred (1 = wild)",
        "school": "true when the thing is a group of koi, not one"
      }
    },
    "play": "https://codecustard.github.io/continuum/portals/",
    "example": "walrus:UaMCwp4_ETf5siIOkwxbv-0rhDx9M5uapUXyrhrAX3M"
  }
}
```

`components` describes a game's namespaced components the way `words` describes its nouns: field by field, with plain values (`values` lists the allowed ones and what each looks like). A game that doesn't know Suikoi can still draw a Showa koi correctly from this alone.

- `words`: every namespaced word the game uses, with a plain `like`, a one-line `says` and shared `traits`. This replaces the hand-written foes table.
- `fields`: plain-language meaning of any other game-only field a reader might care about.
- `components`: each namespaced component the game uses, field by field (`says`, and `values` for fixed choices).
- `play`: a link template the hub can show ("Play in Every One Counts").
- It's data, versioned like any record (proposal 0005), and the game owns it. The hub renders it as the game's "how to use our stuff" panel; agents read it instead of a doc page.

## What changes in this repo
- `docs/content.md`: the `encounter` kind and `describedBy`; `docs/vocabulary.md`: the trait verbs (as proposed words) and `size` values.
- `packages/world`: `validateEncounterRecord`, `validateKindRecord`; the MCP `get_record` returns the kind record alongside.
- Hub: game pages read kind records (summary, words, play link); "Use in my game" uses them.
- `docs/games/every-one-counts.md` is removed once Every One Counts publishes its kind record. Until then it stays, marked as a stopgap.
- AGENTS.md: one generic rule replaces per-game rows: "read the shared part; for words you don't know, read the record's `describedBy`."

## What Every One Counts would do (ask for its session)
1. Publish runs as `kind: encounter` (the run file goes in `components["eoc/week"]`, so nothing is lost and it still loads its own runs).
2. Publish one kind record and set `describedBy` on its records.
3. Record each Workshop publish on Sui (ContentRef), so the hub lists them live.
Old `kind: run` records keep working; the hub shows them with a "described by hand" note.

## Compatibility
- Existing records are unaffected. `describedBy` is optional; unknown kinds are skipped as today.
- Readers that ignore `encounter` lose nothing they had.

## Conformance
Section 1: `encounter-validate` (18 cases, from `packages/world/fixtures/encounter/`), passed by the reference, the Godot addon and the C++ header. Section 2 (parked): `kind-record`.

## Alternatives
- **Per-game guides in this repo** (today): don't scale; rejected.
- **JSON Schema per game**: says field types, not meaning; a kind record can link one in `fields` if a game wants.
- **Only kind records, no shared kinds**: every reader would still need per-game code. Shared kinds cover the common case; kind records the long tail.

## Open questions
1. ~~First trait verbs~~: none yet (2026-12-07); a trait becomes a shared word when several games use it. Games put their own in components.
2. Should `rewards` (when a game needs them) reuse take-out tables (`continuum.roll/0`) so encounter loot rolls the same everywhere? Open.
3. Art: a creature's picture today goes in the game's component (Every One Counts: `eoc/foe.art`, resolved through `assets`). A shared 2D picture component would let any game show it; add when a second game needs it.
