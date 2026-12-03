# 0007: Encounters and kind records (records that explain themselves)

Status: section 1 (`encounter`) **draft**, queued (two games already share wave runs: Every One Counts and Block Party); section 2 (kind records) **parked: no game needs it yet** (2026-12-03) · Author: codecustard · Games that need it: Every One Counts (runs), Suikoi (koi), Hiili (wants to show other games' content), any wave, arena or tower-defense game

## Problem
Worlds work in every engine because their body is written in shared words. Most other content isn't: an Every One Counts run's `body` is its own private format. To let Hiili use one, we wrote a guide into this repo (`docs/games/every-one-counts.md`). That doesn't scale and isn't a protocol:

- every game needs someone to write a decoder here, so this repo becomes a gatekeeper;
- agents and the hub can only use content someone has documented by hand;
- guides drift from what games actually publish.

## Change
Two pieces. After them, nothing about a specific game lives in this repo.

### 1. A shared `encounter` kind
Many games have "waves of foes, then a boss". `kind: "encounter"` says it in shared words:

```json
{
  "schema": "continuum.content/0",
  "game": "every-one-counts",
  "kind": "encounter",
  "id": "block-party",
  "name": "Block Party",
  "origin": { "author": "0xccgg", "parent": null, "game": "every-one-counts" },
  "license": "CC-BY-4.0",
  "published": "2026-12-03T00:00:00Z",
  "describedBy": "walrus:<every-one-counts kind record>",
  "body": {
    "vocab": "continuum.vocab/0",
    "blurb": "A horse-sized duck crashes the block party. Six waves, then the duck.",
    "waves": [
      { "name": "20 geese and 6 raccoons", "tip": "Raccoons get angry when hurt.",
        "creatures": [ { "is": "eoc/goose", "like": "creature", "count": 20 },
                       { "is": "eoc/raccoon", "like": "creature", "count": 6, "traits": ["enrages"] } ] },
      { "name": "a horse-sized duck",
        "creatures": [ { "is": "eoc/duck", "like": "creature", "count": 1, "boss": true, "size": "huge" },
                       { "is": "eoc/goose", "like": "creature", "count": 24 } ] }
    ],
    "boss": { "is": "eoc/duck", "like": "creature", "name": "a horse-sized duck" },
    "rewards": [ { "is": "eoc/relic-pizza", "like": "item" } ],
    "goals": [ { "text": "Beat the boss without recruiting" } ],
    "components": { "eoc/week": { "v": 1, "challenges": ["norecruit"], "synergies": true } }
  }
}
```

- `waves[]` in order; each has `creatures[]` with `is` (the game's own word, namespaced), `like` (a plain noun anyone can draw), `count`, optional `boss`, `size` (`tiny`…`huge`) and `traits` (shared verbs: `enrages`, `splits`, `charges`, `summons`, `explodes`, `breathes-fire`; added through the vocabulary rule).
- `boss`, `rewards[]` (things a player can win, as `is`/`like`), `goals[]` (text) are optional.
- Everything only the publishing game understands goes in `components` under its namespace, exactly like world things. The game re-reads its own components; others ignore them.
- A reader's minimum: spawn each wave's creatures (`like`, `count`, scaled to taste) in order, boss last. That's enough to play any game's encounter.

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
New sections `encounter` (valid/invalid cases: wave order, counts, boss, namespaced `is` with `like`) and `kind-record` (word entries, `describes`), generated from the reference. Reference + one more implementation before acceptance.

## Alternatives
- **Per-game guides in this repo** (today): don't scale; rejected.
- **JSON Schema per game**: says field types, not meaning; a kind record can link one in `fields` if a game wants.
- **Only kind records, no shared kinds**: every reader would still need per-game code. Shared kinds cover the common case; kind records the long tail.

## Open questions
1. First trait verbs: start with the six above, or only those two unrelated games use (the vocabulary rule says three)?
2. Should `rewards` reuse take-out tables (`continuum.roll/0`) so encounter loot rolls the same everywhere?
