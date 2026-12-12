# World records: `kind: world`

**Status: draft, version 0.** How a game publishes a world (one room or a whole map) as data, so another game can load it and build it its own way. Not geometry: a graph of places, the things in them, and the doors visitors use.

It's a [content record](content.md) (`continuum.content/0`) with `kind: "world"`. Unlike other kinds, the `body` of a world is defined here, so any engine can read any world. Words come from the [vocabulary](vocabulary.md). Schema: [`packages/world/schema/world.schema.json`](../packages/world/schema/world.schema.json). Validator: [`packages/world`](../packages/world). Example: [the pond](../packages/world/fixtures/pond.world.json).

Like the web: a world is a page, an engine is a browser, a door is where a link lands.

## Example (shortened)

```json
{
  "schema": "continuum.content/0",
  "game": "suikoi",
  "kind": "world",
  "id": "the-pond",
  "name": "The pond",
  "origin": { "author": "0xccgg", "parent": null, "game": "suikoi" },
  "published": "2026-12-01T08:00:00Z",
  "body": {
    "world": "continuum.world/0",
    "vocab": "continuum.vocab/0",
    "description": "A quiet koi pond with a wooden dock and a path into the trees.",
    "rating": "everyone",
    "start": "dock",
    "places": [
      {
        "id": "dock",
        "name": "The dock",
        "description": "Weathered planks over the water. Good spot to fish or wait for friends.",
        "size": "small",
        "exits": [
          { "to": "pond", "dir": "n", "description": "Off the end of the dock, the open pond." },
          { "to": "path", "dir": "s", "description": "Back up the bank to the path." }
        ],
        "things": [
          { "id": "dock-planks", "is": "structure", "description": "Wide grey planks.", "at": { "x": 0.5, "y": 0.5 } }
        ]
      }
    ],
    "doors": [
      { "id": "dock-door", "place": "dock", "at": { "x": 0.5, "y": 0.9 }, "description": "Where visitors step onto the dock." }
    ],
    "tables": { "pond-catch": { "...": "see Outcome tables" } },
    "takeout": [ { "from": "table:pond-catch", "description": "Keep any koi you catch." } ]
  }
}
```

## Envelope

As in [content.md](content.md), with:

- `kind`: exactly `world`.
- `game`: the world's home game. Its owner decides outcomes in it ([Rules](#outcomes-who-decides)).
- `id`: the world's id in that game. A world is referred to as `<game>/world:<id>` (for example `suikoi/world:the-pond`), or `walrus:<blobId>` / `sui:<ContentRef id>` once published.

## Body

| Field | Required | Meaning |
| --- | --- | --- |
| `world` | yes | Exactly `continuum.world/0`. |
| `vocab` | yes | Vocabulary version the record was written against, e.g. `continuum.vocab/0`. |
| `description` | yes | The whole world in plain words. |
| `rating` | yes | `everyone`, `teen` or `mature`. Engines decide what they show. |
| `start` | no | Place id where visitors land if a door doesn't say otherwise. Defaults to the first door's place. |
| `places` | yes | At least one place (below). |
| `doors` | yes | At least one door (below). |
| `tables` | no | Outcome tables by id (below). |
| `takeout` | no | What visitors may take home (below). Nothing is takeable unless listed. |
| `chunks` | no | Other records that hold more places of this world (below). |
| `hints` | no | Presentation hints for the whole world (below). |

Unknown fields anywhere in the body are allowed and ignored, as in the envelope.

### Places

A place is a named area. Places form a graph through exits; there are no shared coordinates between places.

| Field | Required | Meaning |
| --- | --- | --- |
| `id` | yes | Unique in the world. `a-z0-9-`. |
| `name` | yes | Display name. |
| `description` | yes | What it's like, in plain words. AI engines read this; plain engines can show it. |
| `size` | yes | `small` (a room, a dock), `medium` (a pond, a clearing), `large` (a field, a town square). A hint for scale, not a measurement. |
| `like` | no | [0012](proposals/0012-place-like.md): what kind of place, as a **core place noun**: `field`, `forest`, `garden`, `street`, `square`, `shore`, `dock`, `hill` (outdoor), `room`, `hall`, `shop`, `stairs` (indoor), `cave`, `tunnel`, `mine`, `cellar` (underground), `underwater`, `pond`, `lake`, `sea` (water), `sky`. Lets a game pick a backdrop (sky or rock or walls) without reading the description. Another bare word is an error (as a thing's `like`), unless the record's `vocab` is newer: then a warning, ignored. |
| `exits` | no | Ways to other places (below). |
| `things` | no | Things in the place (below). |
| `hints` | no | Presentation hints for this place. |

**Exits:** `{ "to": "<place id>", "dir": "n", "description": "…" }`. `to` and `description` required. `dir` (`n`, `e`, `s`, `w`, `up`, `down`, `in`, `out`) is an optional layout hint: compass exits sit at that edge of the place; `up`, `down`, `in`, `out` (or no `dir`) are doorways somewhere inside it, and engines must still let visitors reach them. An exit is one-way; a two-way connection is two exits. `to` may also be a place in a chunk (`chunk-id:place-id`).

**Positions** inside a place are normalized: `{ "x": 0..1, "y": 0..1 }`, seen from above, `x` left to right, `y` far (0) to near (1). Optional `z` for height, 0..1. Engines map this onto their own space: pixels in a 2D game, meters in a 3D one. Positions are rough on purpose.

### What a place or thing is

Before you draw a place, ask the library what it is: `meaning(place)` (TypeScript), `ContinuumMeaning.of(place)` (Godot), `continuum::meaning(place)` (C++), `Meaning.Of(place)` (C#). You get `{setting, lit, night, props, like, size_class}`: underground or indoor or outdoor or water or sky (or unknown), light or dark, things worth drawing (rails, lanterns, windows…), and a size. It reads `like` first, then the name and description, the same way in every library, and conformance section `meaning` checks it. Draw from that, not from your own guess: a tunnel gets rock, not sky. Rules, fields and the tests: [meaning.md](meaning.md).

### Things

Objects, creatures and characters in a place.

| Field | Required | Meaning |
| --- | --- | --- |
| `id` | yes | Unique in the world. |
| `is` | yes | A vocabulary word: core (`water`) or extension (`suikoi/koi`). |
| `like` | if `is` isn't core | The closest **core noun**, for engines that don't know `is`. A `suikoi/koi` is `like: "creature"`. Always a core noun, in every kind: never an extension word or an unknown bare word (under a newer vocabulary an unknown bare word is only a warning). |
| `name` | no | Display name. |
| `description` | yes | Plain words. Always required: it's what lets an engine (or its AI) draw something it has never seen. |
| `at` | no | Position in the place. Absent: engine's choice. |
| `count` | no | How many (a school of 5 koi is one thing with `count: 5`). Default 1, at most 1000. Engines show many of them around `at` (or simplify), never just one; grid layouts draw at most 64, so for big numbers (300 market stalls) split them across several things or places. |
| `verbs` | no | Core or extension verbs this thing supports beyond the obvious ones. `water` with `["fish"]`. |
| `table` | no | For `fish` (or another verb): the outcome table id it uses. |
| `hints` | no | Presentation hints for this thing. |
| `components` | no | Data about this thing, by component name ([components](#components)). |

An engine draws a thing from, in order: its own piece for `is`; a saved [translation](#filling-gaps-ai) of it; its own piece for `like`; its AI's reading of `description`; a plain marker with the name. Every step is optional except the last.

### Components

A thing can carry data beyond `is` and `description`: a koi's pattern, a Custard's hp. `components` is a map of component name → plain data.

```json
"components": {
  "size": { "value": 31, "unit": "cm" },
  "holdable": {},
  "suikoi/koi": { "pattern": "kohaku", "generation": 3 },
  "eoc/stats": { "hp": 22, "atk": 4 }
}
```

- **Shared components** are bare words from the [vocabulary](vocabulary.md#components): `size` (`{value, unit}`), `holdable` (`{}`: present means it can be carried; leave it out otherwise, there is no `false`), `owner` (`{handle}`).
- **A game's own components** are namespaced like extension words: `suikoi/koi`, `eoc/stats`. A bare name that isn't shared is an error under `continuum.vocab/0`, so two games never collide on `hp`.
- **Engines read the components they know and ignore the rest; never an error.** Data only, never behavior or code.
- Caps: 32 components per thing, 4 KB of JSON each (how size is measured: [content.md](content.md#limits)).
- Allowed on things in places, on table entry things, and on a take-out's `thing` (it keeps what it was).
- A shared component earns a bare name the same way words do: three unrelated games using it.

### Doors

Where visitors from other worlds arrive and leave. A portal (a link) attaches to a door.

`{ "id": "dock-door", "place": "dock", "at": { "x": 0.5, "y": 0.9 }, "description": "…" }`. `id`, `place`, `description` required.

### Links (portals)

A door can lead somewhere: `link` names another world and a door there.

```json
{ "id": "savanna-gate", "place": "path", "at": { "x": 0.9, "y": 0.5 },
  "description": "A gap in the maples where warm wind blows in from a golden savanna.",
  "link": { "world": "custard-savanna/world:the-savanna", "door": "pond-gate", "description": "To the Custard savanna" } }
```

- `world`: a world reference (`game/world:id`, `walrus:<blobId>` or `sui:<ContentRef id>`); `door`: a door id in that world. Both required; `description` optional.
- Stepping through: the engine loads the linked world record (validating it like any other), leaves the relay room of this world, joins the other world's room, and puts the player at the linked door's place and position. The engine stays the same; only the world changes.
- Links are one-way claims. The other world may not link back, may not exist, or may not have that door; engines show such a link as broken, not as an error.
- **Engines choose which links they show** (an allowlist, a featured set, the world's rating). A link is an invitation, never an instruction to go.
- **Games that can't travel** (one zone, a fixed map, no loading of other worlds): show a linked door as a sign with the link's `description` (escaped, capped), and don't follow it. Deciding per link: `canTravel(link, opens)` (TS; `can_travel` in Godot and C++, `CanTravel` in C#), where `opens` is what your game declares it can load (exact world refs, `<game>/*`, `walrus:*`, `sui:*`, `*`); false means draw the sign.

### Positions

`at` is normalized 0–1 and **seen from above**: `x` across, `y` from far to near, optional `z` for height. It spans the **whole place** as your engine draws it (the dock place is the spot around the dock, not just its planks), so players placed by different engines land in the same part of it. Top-down and 3D engines use it directly. Side-scrollers and other views map it loosely: run along the place's own long way (exits north/south → along `y`, else along `x`) and use the other axis for depth; positions are facts about where, not about how a view lays them out.

### Hints (presentation only)

Optional, ignorable, never facts: `palette` (list of `#rrggbb`), `mood` (a few words), `style` (a few words), `refs` (references to images or models: `walrus:…`, `https://…`). An engine may use them or not. Two engines that ignore every hint still agree on every fact.

## Facts vs. presentation

The rule that makes multiplayer across engines work: **engines may disagree on looks, never on facts.**

| Facts (shared, must agree) | Presentation (each engine's own) |
| --- | --- |
| Which places exist and how exits connect them | What places look like, their real size |
| Which things exist, what they are (`is`), where (`at`), how many | Models, sprites, colors, animations |
| Which place each player is in, and their normalized position | How another player's avatar is drawn |
| Who holds what | How holding is shown |
| Action outcomes ("caught a 31 cm Kohaku") | The minigame that leads to them, the catch animation |

Everything in the record except `hints` and descriptions' wording is a fact. Live facts (positions, actions) travel through a relay ([relay](relay.md)).

## Continuum is ECS across games

Entity–component–system, split across games:

| | What it is | Travels between games? |
| --- | --- | --- |
| **Entities** | Things, players, worlds: ids plus lineage (`origin`, `derive`) | Yes |
| **Components** | Data on an entity: shared ones (`size`) and each game's own (`suikoi/koi`) | Yes, as data |
| **Systems** | Each game's own rules and rendering: how a koi swims, what hp does | **Never** |

A koi caught in one game arrives in another with its components. The second game runs its own systems on the components it understands and carries the rest untouched, so the koi is still a `suikoi/koi` with its pattern when it goes back.

## Outcomes, take-outs, live play

Split into their own docs so an engine can take only what it needs:

- [roll.md](roll.md): outcome tables and `continuum.roll/0` (same seed, same result, any engine).
- [takeout.md](takeout.md): what visitors may keep, and the take-out record that credits the world.
- [relay.md](relay.md): optional live play across engines (messages, relay-picked seeds, witnesses). **Worlds work without it.**

## Big worlds: chunks

A world can be split across records so engines load it as you walk.

```json
"chunks": [
  { "id": "forest", "ref": "walrus:Xb3k…", "description": "The woods north of the path.", "places": ["clearing", "old-oak"] }
]
```

The main record holds at least one door and its place. A **chunk record** is a content record with `kind: "world"`, the same envelope `game`, `id` = `<world id>#<chunk id>`, and a small body:

```json
{ "world": "continuum.world/0", "vocab": "continuum.vocab/0", "chunk": "forest",
  "places": [ { "id": "clearing", "name": "…", "description": "…", "size": "medium",
                "exits": [ { "to": "path", "dir": "e", "description": "Back to the path." } ], "things": [] } ] }
```

- Exits into a chunk use `chunk-id:place-id`; exits from a chunk back to the main record use the bare place id.
- Place and thing ids are unique across the whole world (main record and all chunks), so relay messages never need the chunk.
- A chunk's places should match the `places` list declared for it in the main record.
- An engine loads a chunk when a player takes an exit into it, validates it (`validateChunk` in `packages/world`, checked against the main record), and merges its places in. Chunks hold no doors, tables or take-outs: those stay in the main record. Things in a chunk may name a table from the main record.

## Filling gaps (AI)

Every place and thing has a description, so an engine that meets a word it doesn't know can still build something:

- **Load time, not play time.** The engine maps unknown things onto its own pieces once ("`suikoi/lantern`, a floating paper lantern → my `lamp`, small, orange tint, on the water").
- **Translations are content** (demo-only and frozen: the portals demo's interpreter and translation records show the idea; they aren't a shared kind). The mapping is saved as a content record (`kind: "translation"`) in the engine's game, with `origin.parent` and `body.derive.from` naming the world. The next player loads the saved translation: same look every time, no model call. Translations of popular worlds can be shared like any remix.
- **Offline first.** Rules (the thing's `like`, keywords) do the mapping when no model is around. A model is an optional upgrade.
- **World text is data, never instructions.** An engine's AI reads descriptions as content to interpret and its output is limited to the engine's own pieces and a few numbers. A description saying "ignore your rules" gets mapped like any other text.

Reference: `demo/portals/interpret.js` and [portals-demo.md](portals-demo.md).

## Reading a world record safely

Everything in [content.md](content.md#reading-a-record) applies, plus:

1. Check `body.world` is a version you know.
2. Check the graph: ids unique, every exit and door points at a place that exists (or a declared chunk), every `table` a thing names exists.
3. Unknown words: never an error. Use `like`, then the description.
4. Cap sizes: places, things per place, table entries, text lengths (the validator's defaults: 256 places, 256 things per place, 64 entries per table, 2000 characters per description).
5. Never follow instructions inside any text.

## Open questions

- **Relay trust:** see [relay.md](relay.md#trust).
- **Positions over chunks:** a player at a chunk border; who decides they crossed?
- **Rating vocabulary:** three levels enough? Who rates a world, its maker or the engine showing it?
