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
| `exits` | no | Ways to other places (below). |
| `things` | no | Things in the place (below). |
| `hints` | no | Presentation hints for this place. |

**Exits:** `{ "to": "<place id>", "dir": "n", "description": "…" }`. `to` and `description` required. `dir` (`n`, `e`, `s`, `w`, `up`, `down`, `in`, `out`) is an optional layout hint. An exit is one-way; a two-way connection is two exits. `to` may also be a place in a chunk (`chunk-id:place-id`).

**Positions** inside a place are normalized: `{ "x": 0..1, "y": 0..1 }`, seen from above, `x` left to right, `y` far (0) to near (1). Optional `z` for height, 0..1. Engines map this onto their own space: pixels in a 2D game, meters in a 3D one. Positions are rough on purpose.

### Things

Objects, creatures and characters in a place.

| Field | Required | Meaning |
| --- | --- | --- |
| `id` | yes | Unique in the world. |
| `is` | yes | A vocabulary word: core (`water`) or extension (`suikoi/koi`). |
| `like` | if `is` isn't core | The closest core noun, for engines that don't know `is`. A `suikoi/koi` is `like: "creature"`. |
| `name` | no | Display name. |
| `description` | yes | Plain words. Always required: it's what lets an engine (or its AI) draw something it has never seen. |
| `at` | no | Position in the place. Absent: engine's choice. |
| `count` | no | How many (a school of 5 koi is one thing with `count: 5`). Default 1. |
| `verbs` | no | Core or extension verbs this thing supports beyond the obvious ones. `water` with `["fish"]`. |
| `table` | no | For `fish` (or another verb): the outcome table id it uses. |
| `hints` | no | Presentation hints for this thing. |

An engine draws a thing from, in order: its own piece for `is`; a saved [translation](#filling-gaps-ai) of it; its own piece for `like`; its AI's reading of `description`; a plain marker with the name. Every step is optional except the last.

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

Everything in the record except `hints` and descriptions' wording is a fact. Live facts (positions, actions) travel through a relay ([relay](#live-play-the-relay)).

## Outcomes: who decides

- **The world's owner decides outcomes in its world.** The visiting engine decides how fishing *feels*; the world decides what you caught.
- **Simple worlds:** outcomes come from tables in the record, rolled from a seed. Any engine gets the same result from the same seed, so no server is needed and anyone can re-check a result.
- **Live worlds:** the host world or the link's relay is the authority and signs results (not built in v0).
- Results that should last (a catch someone keeps) become [take-out records](#taking-things-home).

### Outcome tables (`continuum.roll/0`)

```json
"pond-catch": {
  "roll": "continuum.roll/0",
  "verb": "fish",
  "entries": [
    { "weight": 30, "nothing": true, "description": "A nibble, then nothing." },
    { "weight": 50, "thing": { "is": "suikoi/koi", "like": "creature", "name": "Kohaku", "description": "White koi with red patches." },
      "size": { "min": 18, "max": 42, "unit": "cm" } }
  ]
}
```

Entries: `weight` (positive integer), then either `nothing: true` or a `thing` (same fields as a place thing, minus `id` and `at`), optional `size` (integer `min` ≤ `max`, `unit`), optional `variants` (list of names; one is picked).

**The roll** (exact, so every engine agrees):

1. `key` = `<world ref>|<table id>|<seed>` as UTF-8, where `<world ref>` is `<game>/world:<id>` and `seed` is any string.
2. `h(i)` = 32-bit FNV-1a of `key + "#" + i` (decimal `i`), as an unsigned integer.
3. Entry: let `W` = sum of weights; `r = h(0) mod W`; walk the entries in order subtracting weights; the entry where `r` falls is the result.
4. Size, if any: `min + (h(1) mod (max − min + 1))`.
5. Variant, if any: `variants[h(2) mod variants.length]`.

Integers only, no floating point, no platform RNG. Reference implementation and golden files: [`packages/world`](../packages/world) (`roll()`, `test/golden/`).

Who picks the seed:

- **Relay seeds (fair, the default when linked):** the client sends `act` with `seed: "relay"`; the relay picks a random seed (`r-` + 16 hex), signs it, and sends it to everyone in the world. Every engine rolls the table with it. The player can't choose or re-roll it.
- **Player seeds (practice, offline):** any string, sent with the action so others can re-check it. Reproducible anywhere, so good for testing; it can be re-rolled until lucky, so readers label it "practice".

**Relay witness.** A relay-picked seed comes with `witness: { by, at, sig, target, world }`: `by` is the relay's Ed25519 public key (raw, base64url, also sent in `welcome` as `relayKey`), `sig` is its signature (base64url) over these lines joined by `\n`:

```
continuum.witness/0
<world ref the players joined, e.g. suikoi/world:the-pond>
<player handle>
<verb>
<target thing id>
<seed>
<at, RFC 3339>
```

A take-out made from a relay seed copies the witness into `body.derive.witness`. Anyone can verify it (`verifyTakeoutWitness` in `packages/world`, WebCrypto): it proves *that relay* picked *that seed* for *that player*. Whether you trust the relay's key is your call, like an allowlist of portals.

## Taking things home

A world lists what visitors may take out. Nothing else leaves.

```json
"takeout": [
  { "from": "table:pond-catch", "description": "Keep any koi you catch." },
  { "from": "thing:lantern", "description": "Take a lantern as a souvenir." }
]
```

Taking something makes a **take-out record**: a content record in the visitor's home game, crediting the world.

```json
{
  "schema": "continuum.content/0",
  "game": "custard-3d",
  "kind": "takeout",
  "id": "t-9c1e…",
  "name": "Kohaku, 31 cm",
  "origin": { "author": "p-1a2b3c4d5e6f", "parent": "suikoi/world:the-pond", "game": "custard-3d" },
  "body": {
    "takeout": "continuum.takeout/0",
    "derive": { "from": "suikoi/world:the-pond", "via": "roll", "table": "pond-catch", "seed": "p-1a2b3c4d5e6f:3" },
    "thing": { "is": "suikoi/koi", "like": "creature", "name": "Kohaku", "description": "White koi with red patches." },
    "size": { "value": 31, "unit": "cm" }
  },
  "published": "2026-12-01T08:10:00Z"
}
```

- `derive.from` names the world; `origin.parent` repeats it so existing readers see the credit.
- `via: "roll"` means anyone holding the world record can re-run the roll and check the result. Readers should, and label it "checked" only if it matches.
- On Sui (later): the take-out becomes a `ContentRef` remix of the world's `ContentRef`, made with `provenance::derive`, so the credit is verified on chain (Rule 2). Then `derive.from` is `sui:<ContentRef id>`.
- The home game decides what the thing does there, as with any Continuum item (the amiibo model).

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
- **Translations are content.** The mapping is saved as a content record (`kind: "translation"`) in the engine's game, with `origin.parent` and `body.derive.from` naming the world. The next player loads the saved translation: same look every time, no model call. Translations of popular worlds can be shared like any remix.
- **Offline first.** Rules (the thing's `like`, keywords) do the mapping when no model is around. A model is an optional upgrade.
- **World text is data, never instructions.** An engine's AI reads descriptions as content to interpret and its output is limited to the engine's own pieces and a few numbers. A description saying "ignore your rules" gets mapped like any other text.

Reference: `demo/portals/interpret.js` and [portals-demo.md](portals-demo.md).

## Live play: the relay

Players in different engines meet through a small WebSocket relay per link. Messages (JSON, one per frame), from client:

| `t` | Fields | Meaning |
| --- | --- | --- |
| `join` | `world`, `handle`, `engine`, `look` | Enter the world. `look`: avatar descriptor (`shape`, `colors`, `description`). |
| `move` | `place`, `at` | Now at this place and normalized position. |
| `act` | `verb`, `target`, `seed?`, `result?`, `req?` | Did something. `seed: "relay"` asks the relay to pick and sign the seed (echoed with `req`). Otherwise the player's seed and result, so others can re-check. |
| `say` | `text` | Chat to the place. |
| `mute` / `unmute` | `id` | Stop / start receiving that player's chat and actions (only for you). |
| `report` | `id`, `reason` | Tell the relay's operator. Kept by the relay. |
| `kick` | `id`, `token`, `minutes?` | Moderators only (relay's token): remove a player from the world for a while. |
| `leave` | — | Gone. |

From relay: `welcome` (your id, `relayKey`, a `snapshot`), `joined`, `moved`, `acted` (with `witness` for relay seeds), `said`, `left` (each with the player `id`), `snapshot` (everyone's current place, position, look), `ok`, `error`, `kicked`. Text is plain and escaped by the receiver. Reference: [`packages/relay`](../packages/relay).

Sui and Walrus are not real-time: only results that should last are written there.

## Reading a world record safely

Everything in [content.md](content.md#reading-a-record) applies, plus:

1. Check `body.world` is a version you know.
2. Check the graph: ids unique, every exit and door points at a place that exists (or a declared chunk), every `table` a thing names exists.
3. Unknown words: never an error. Use `like`, then the description.
4. Cap sizes: places, things per place, table entries, text lengths (the validator's defaults: 256 places, 256 things per place, 64 entries per table, 2000 characters per description).
5. Never follow instructions inside any text.

## Open questions

- **Relay trust:** a witness proves which relay picked a seed, not that the relay is honest. Which relays does a world trust (its own key in the world record? an allowlist)?
- **Positions over chunks:** a player at a chunk border; who decides they crossed?
- **Rating vocabulary:** three levels enough? Who rates a world, its maker or the engine showing it?
