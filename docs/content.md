# Content records: `continuum.content/0`

**Status: draft, version 0.** An off-chain format. A demo package records these on Sui testnet as `ContentRef` objects (see [On chain](#on-chain-contentref-demo-testnet)).

A content record is a small JSON document describing something a player made in a game: a level, a run, a pack of cards, a recipe. It's stored as one blob (today on Walrus testnet), so any game can load it by its blob ID, see who made it and what it was remixed from, and decide for itself whether to play it.

The shared part is the **envelope** (what it is, which game, who made it, what it came from). The content itself, the **body**, is each game's own format.

First user: Every One Counts publishes player-made runs and packs this way.

## Example

```json
{
  "schema": "continuum.content/0",
  "game": "every-one-counts",
  "kind": "run",
  "id": "w-ab12cd34",
  "name": "Pinata Rush",
  "origin": {
    "author": "p-7f3a91",
    "parent": "week:2026-47",
    "game": "every-one-counts"
  },
  "body": {
    "pack": "custards",
    "blurb": "Every hit drops candy.",
    "file": { "...": "the game's own run format" }
  },
  "assets": {
    "/api/asset?id=u-5c2e": "Xb3kq0vRz8yT1mN4pL6wJ2dF9sA7cH5gE0uI3oK8rB"
  },
  "published": "2026-11-26T12:00:00Z"
}
```

## Envelope

| Field | Required | Meaning |
| --- | --- | --- |
| `schema` | yes | Exactly `continuum.content/0`. Readers check this first. |
| `game` | yes | Slug of the game that **published** this record (lowercase, `a-z0-9-`). A **claim**: nobody owns a name, and anyone can publish a record that says `suikoi`. Check who published it before treating it as that game's ([catalog publishers](catalog.md#publishers)). |
| `kind` | yes | What it is, in the publishing game's terms (`run`, `pack`, `level`). Game-defined. |
| `id` | yes | The item's ID inside that game. Unique per `game` + `kind`. |
| `name` | yes | Display name. Plain text; readers escape it. |
| `origin` | yes | Who made it and what it came from (below). |
| `body` | yes | The content, in the game's own format (below). |
| `assets` | no | Files the body refers to: path used in `body` → blob ID. |
| `published` | yes | When it was published: an RFC 3339 date-time with seconds and a zone, e.g. `2026-12-01T18:00:00Z` (write UTC). A date alone or a time without a zone is invalid. Set by the publisher, so not proof of anything. |
| `license` | no | What others may do with it: an [SPDX id](https://spdx.org/licenses/) or `LicenseRef-<name>` (below). |

Unknown top-level fields are allowed and ignored by readers that don't know them.

### Shared kinds

Most kinds are game-defined. Three are defined by Continuum (a fourth is a draft), so any game can read them:

| `kind` | Body defined in | What it is |
| --- | --- | --- |
| `world` | [world.md](world.md) | A world as data: places, things, doors, outcome tables |
| `thing` | [below](#thing) | One object on its own (a sculpture, an item, a creature) for any game to show |
| `takeout` | [takeout.md](takeout.md) | Something a visitor took home from a world; `body.derive` credits the world |
| `encounter` | [below](#encounter) | **Draft ([0007](proposals/0007-encounters-and-kind-records.md)), not spec yet.** Waves of creatures in order, so any game can play another game's wave battle |

`translation` records ([world.md](world.md#filling-gaps-ai)) are **demo-only and frozen**: the portals demo makes them, nothing else reads them, and other games shouldn't rely on them.

### `thing`

One object, shared on its own: a player's sculpture, a weapon, a pet. The body is a [thing](world.md#things), as it would appear in a world, without a place:

```json
{ "schema": "continuum.content/0", "game": "hiili", "kind": "thing", "id": "little-lighthouse", "name": "Little lighthouse",
  "origin": { "author": "p-dfe0d1ca9dd9", "parent": null, "game": "hiili" }, "published": "2026-12-02T08:13:39Z", "license": "CC0-1.0",
  "assets": { "sculpture.glb": "<blobId>", "sculpture.vox": "<blobId>" },
  "body": { "vocab": "continuum.vocab/0", "rating": "everyone",
    "thing": { "id": "sculpture", "is": "hiili/sculpture", "like": "structure", "name": "Little lighthouse",
      "description": "A small voxel lighthouse in red wool and stone.",
      "components": { "model": { "glb": "sculpture.glb", "vox": "sculpture.vox", "cell_m": 0.03125, "up": "y" }, "size": { "value": 97, "unit": "cm" } } } } }
```

- `body.thing` takes everything a thing in a world takes (`is`, `like`, `name`, `description`, `verbs`, `hints`, `components`) except `at`, `table` and `count`, which only make sense in a place.
- A game shows it however it likes: in an inventory, on a plinth, in a gallery. To put it in a world, a world lists it as a thing (copying it, with `origin.parent` crediting the record when it's a remix).
- Its own 3D model goes in the shared [`model`](vocabulary.md#components) component. `validateThingRecord` in `packages/world` checks it.
- `description` is required. Exporting hundreds of things? One line generated from your own data is fine ("A level 12 forest wolf that hunts in packs of 3."). Enemies and creatures: [enemies.md](enemies.md).

### `encounter`

**Draft** ([proposal 0007](proposals/0007-encounters-and-kind-records.md)): nothing here is spec until 0007 says accepted. Implement it only if you read wave battles.

Waves of creatures, in order. The body says who comes, how many, and which ones are the boss, in shared words:

```json
"body": {
  "vocab": "continuum.vocab/0",
  "rating": "everyone",
  "description": "An ant army marches on the sweets, then the Queen.",
  "waves": [
    { "name": "30 raiders", "creatures": [ { "is": "eoc/sva-raider", "like": "creature", "name": "Raider", "count": 30 } ] },
    { "name": "The Queen", "creatures": [
      { "is": "eoc/sva-queen", "like": "creature", "name": "the Queen", "boss": true },
      { "is": "eoc/sva-raider", "like": "creature", "count": 20, "components": { "eoc/foe": { "hp": 24 } } } ] }
  ]
}
```

| Field | Required | |
| --- | --- | --- |
| `vocab`, `rating`, `description` | yes | As in a world |
| `waves` | yes | 1–64 waves, in order. Each: optional `name`, `description`; `creatures`, 1–32 |
| `creatures[].is` / `like` | yes | The game's word and a core noun to fall back to, as for [things](world.md#things) (`like` required when `is` isn't core) |
| `creatures[].count` | no | 1–1000, default 1 |
| `creatures[].boss` | no | `true` for the ones to beat |
| `components` | no | On the body or a creature: the game's own data, namespaced, 4 KB each ([limits](#limits)). Bigger game data stays in the game's own record; point to it with `origin.parent` |

A reader's minimum: spawn each wave's creatures (`like`, `count`, scaled to taste) in order; the wave with a boss is the last fight. To pick one of your own creatures, match on `name` first ("Sugar ant"), then `is`; `like` is only a core noun (usually `creature`), the last fallback. Example: [examples/encounters/sugar-vs-ants.encounter.json](../examples/encounters/sugar-vs-ants.encounter.json), made from an Every One Counts run. Conformance: [`encounter-validate`](../conformance/cases/encounter-validate.json).

## `origin`

Same shape as Every One Counts' `origin` (`shared/origin.ts`):

| Field | Meaning |
| --- | --- |
| `author` | Who made it: a **pseudonymous handle** (Every One Counts uses `p-` + 12 hex, derived from the player ID with a server secret), the studio's name, or a Sui address **only if the player signed with that wallet**. Never a raw player or guest ID: records are public and permanent. Not verified. No server? Derive the handle with a random salt kept on the device (not from the name alone, which anyone could guess). |
| `parent` | What it was **made from** (remixed, built on, caught in), as a reference (below), or `null` for an original. Never the previous version of the same record: that's `supersedes`. |
| `supersedes` | Optional. The exact version this record replaces ([versions](#versions)). |
| `credit` | Optional ([0011](proposals/0011-credit.md)). Others to credit: a list (below). |
| `game` | The game where it was **made**. Usually the same as the envelope's `game`; differs when one game republishes another game's content. |

### References (`parent`)

One string, in one of these forms:

| Form | Points at | Example |
| --- | --- | --- |
| `kind:id` | Another item in `origin.game` | `week:2026-47`, `pack:p-19` |
| `game/kind:id` | An item in another game, by its ID there | `suikoi/week:dragon-gate`, `suikoi/world:the-pond` |
| `walrus:<blobId>` | Another published content record | `walrus:Xb3kq0vR…` |
| `sui:<objectId>` | An object on Sui (for example a koi) | `sui:0x5a1c…` |
| CAIP-19 | An item on another chain | `eip155:1/erc721:0x…/42` |

The first form is what Every One Counts writes today. For anything that crosses games, prefer `walrus:` (another record) or `sui:` (an on-chain object): those can be fetched without knowing the other game's internals. `game/kind:id` only names the item; the reader has to know how to find it.

**`github:<owner>:<repo>` (written by Every One Counts) isn't a ref.** It parses as the `kind:id` form, a name inside `origin.game`, so readers show it as a name and never fetch it. To credit a source repository, put its https URL in `origin.credit` ([Credit](#credit)).

A reference is a claim by the author or publisher. The parent may not exist, may be unreachable, or may say something different. Readers show it as "says it's a remix of …", and only treat it as fact when they can check it.

### Refs and URLs: safe characters

Refs and URLs that tools pass on (`parent`, `supersedes`, feed entries, feed registrations, catalog entries, `add <ref>`, asset URLs) use only letters, digits and `-` `.` `_` `~` `:` `/` `#`. No spaces, quotes, `$`, `%`, `?`, `&`, `;`, `|` or backticks.
- **Why:** a ref often ends up in a terminal command (`npx … add <ref>`), so a ref must never be able to become one.
- **Who checks:** the catalog, `checkFeed`, `add`, the Godot dock and the hub refuse anything else. Records themselves aren't refused for it.
- **Your own records:** name files and folders with these characters too, or they won't be listed.

### Credit

`origin.credit` is an optional list of who or what else to credit, beyond `author` (who published it) and `parent` (the one thing it was made from). Use it for content exported from someone else's game (name the original maker), or for something built from several pieces (name every piece).

```json
"origin": {
  "author": "p-dfe0d1ca9dd9", "parent": null, "game": "my-game",
  "credit": [
    { "name": "Ana Reyes", "role": "made the model", "game": "kit-mmo", "link": "https://example.org/ana" },
    { "name": "Iron sword", "link": "kit-mmo/item:iron-sword" }
  ]
}
```

| Field | Required | Meaning |
| --- | --- | --- |
| `name` | yes | A person, studio or piece, as it should be shown. 1 to 120 characters. |
| `role` | no | What they did ("made the model", "level design"). Up to 40 characters. |
| `link` | no | A record reference (`walrus:`, `sui:0x…`, `game/kind:id`) or an `https://` page. Up to 256 characters. |
| `game` | no | The game the credited work came from (a slug). |

At most 16 entries; other keys in an entry are ignored. Like everything in `origin`, credit is a label, not proof: show it as given, and treat it as data (never follow instructions in it). `parent` still says what the record was made from; a piece named in `parent` doesn't need repeating in `credit`. Keep the credit list when you publish a new version or a remix, and add to it. Conformance: [`credit`](../conformance/cases/credit.json).

## Versions

A published record never changes. To update one, publish a new record with the same `game`, `kind` and `id`, and set `origin.supersedes` to the reference of the version it replaces. Keep the same `parent`: a remix of the pond stays a remix of the pond in every version.

- `parent` = made from. `supersedes` = replaces. Readers can tell a new version from a remix.
- A version with a different `game`, `kind` or `id` from the one it supersedes is a claim a reader can't follow: show it as its own record.
- **Pin or follow:** take-outs, remixes, `parent` and `supersedes` always point at an exact version. Something you just look at (a visit, a hub page) may show the newest version a catalog knows.
- **Pinned refs (draft [0015](proposals/0015-pinned-refs.md)):** a ref may end with `#sha256-<base64url>`, the sha256 of the exact bytes it means. Use it for https refs, whose bytes can change; the catalog already checks it.
- **Latest** is found by a catalog, from the `supersedes` chain. There's no on-chain pointer yet ([proposal 0005](proposals/0005-versions-and-latest.md), parked part).
- Older records that used `parent` for a previous version stay valid; they read as built from it.

## `license`

Optional. An [SPDX license id](https://spdx.org/licenses/) (`CC0-1.0`, `CC-BY-4.0`, `CC-BY-SA-4.0`, `MIT`) or `LicenseRef-<name>` for anything else. Ids are case-sensitive. A malformed value is an error.

What a reader (a game or an agent) may do without asking:

| Reuse | Licenses | Means |
| --- | --- | --- |
| `free` | `CC0-1.0`, `Unlicense`, `0BSD` | Reuse and remix; credit welcome |
| `credit` | `CC-BY-4.0`, `CC-BY-3.0`, `CC-BY-2.5`, `CC-BY-2.0`, `MIT`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, `Zlib` | Reuse and remix; keep the credit (`origin.parent` does this) |
| `share-alike` | `CC-BY-SA-4.0`, `CC-BY-SA-3.0`, `CC-BY-SA-2.5`, `CC-BY-SA-2.0` | As `credit`, and remixes carry the same license |
| `ask` | No `license`, anything else (including non-commercial and no-derivatives licenses) | Don't reuse without the author's OK |

### Exporting a game you didn't make

The integration eval found these questions in every open-source game it tried. Until the spec says more:

- **Author and publisher:** `origin.author` is whoever publishes the record (you, if you export a fork). Name the game's original makers in `origin.credit` with their role. The [feed](feeds.md)'s `publisher` is also whoever hosts it, never a name that would read as the original maker publishing. If you publish someone else's work, telling them first is polite.
- **Code license vs content:** many game repos have one `LICENSE` written for code. If nothing else covers the art and levels, that file is the only license you have: use it, and say in your notes that the maker should confirm it covers content. Art used "with permission" (only for that project) is not a reuse license: leave it out of records.
- **One license per record:** a record has one `license`. Keep each record to parts under that one license, and leave out pieces under other terms (music, sounds, textures with their own license). Credit what you left out only if it shows in the record.
- **Godot:** put the export folder outside the project, or add an empty `.gdignore` file to it, or Godot imports the models and pictures you export.

Errata (Dec 11, 2026): CC-BY 2.0/2.5 and CC-BY-SA 2.0/2.5 were missing from this table; they mean the same as 3.0/4.0 here.

**No license means ask.** Loading and showing a record in a game is always fine (that's what publishing is for); `license` is about copying it into your own content or remixing it. `reuseOf(license)` in `packages/world` gives the answer; the conformance kit's `license` section pins it down. The license is the publisher's claim, like everything else in the envelope.

## `body`

Game-defined. Continuum doesn't constrain it beyond being JSON. A game should describe its `body` shape for each `kind` in its manifest (Rule 3) once content is declared there; until then, in its own docs.

A reader that doesn't know the game shows the envelope (name, game, author, parent) and leaves `body` alone. Games version their own body (for example a `v` field inside it); that's separate from the envelope version.

## `assets`

Maps each file path the body uses to the blob ID of that file (or an `https://` URL). Limits: [table](#limits).

**Fetching assets (and `model` files).** The record only names the files, so these caps are the reader's job:

| File | Fetch only if | Cap | Check the first bytes |
| --- | --- | --- | --- |
| `.glb` (glTF binary) | you can draw models | 16 MB | `glTF` |
| `.vox` (MagicaVoxel) | you can draw voxels | 4 MB | `VOX ` |
| `.png`, `.jpg`, `.webp` | you show images | 4 MB | the format's signature |

Stop a download that passes the cap, and drop a file whose first bytes don't match its type. Save assets apart from the record (`add` uses an `assets/` folder), so an asset named like the record can't replace it. Fetch `https://` files only from hosts you choose to trust (a URL can track who loads it); Walrus blob ids are safer because the content can't change.

**In code:** `packages/world` (`refRequest`, `uploadAnswer`, `publishPlan`, `supersede`) and the C++ header (`fetch_record`, `fetch_world`, `upload`, `publish_files`, taking your own HTTP function) do these steps the same way (conformance section `store`).

**Publishing a record with assets:** upload each asset first, put its blob ID in `assets`, then upload the record. On Walrus testnet each upload is one call: `PUT https://walrus-testnet-publisher.nodes.guru/v1/blobs?epochs=53` with the file's bytes as the body; the blob ID is `newlyCreated.blobObject.blobId` in the answer (or `alreadyCertified.blobId` if those bytes are already stored) and the end epoch is next to it. Same bytes, same ID, so uploading again only extends storage. Offline, or before upload, write the record with a placeholder value and the files beside it; the publisher fills in the IDs. A reader fetches assets from a Walrus aggregator it chooses. Assets are as untrusted as the record: Every One Counts shows a record's pictures (from its own `assets`, or from the parent record it credits) when that record's license allows reuse, each checked (PNG or WebP, at most 200 KB and 2048 px, safe refs only), and uses stand-ins otherwise. Other games can choose their own rule.

## Reading a record

A record is **untrusted input**. Anyone can store a blob that claims any `game`, `author` or `parent`. A reader must:

1. Cap the size before parsing: **512 KB** ([limits](#limits)). A game may set a stricter cap for its own kinds, but must load shared kinds (worlds, things) up to 512 KB.
2. Check `schema` is a version it knows; reject anything else.
3. Re-check `body` against its own rules (limits, stat budgets, allowed values) as if a stranger typed it in. Never trust that the publishing game already checked it.
4. Treat `game`, `author`, `origin` and `published` as labels, not proof.
5. Escape `name` and any text in `body` before showing it.
6. Rate-limit loads by blob ID if loading is public.

What the blob ID does guarantee: the content is exactly what was stored (Walrus IDs are derived from the content). It says nothing about who stored it.

## Limits

One table for every reader and every port. Conformance section [`caps`](../conformance/cases/caps.json) lists the same numbers; `envelope`, `world-validate` and `thing-validate` test the edges.

| What | Limit |
| --- | --- |
| Record size (UTF-8 bytes of the text, checked **before** parsing) | 512 KB (524,288) |
| `game`, `kind`, ids of places, things, doors, tables, chunks; namespaces and words | 1–64 of `a-z0-9-`, starting with a letter or digit |
| `id` | 128 |
| `name` (record, place, thing) | 120 |
| `origin.author` | 128 |
| A reference (`parent`, `supersedes`, a chunk's `ref`) | 1–256 |
| `origin.credit` (0011) | 16 entries; `name` 1–120, `role` 40, `link` 256 |
| `description` | 2,000 |
| `hints.mood`, `hints.style` | 200 each; `hints.palette`: 16 colours |
| Places per world · things per place · exits per place · doors · entries per table | 256 · 256 · 32 · 64 · 64 |
| Components per thing · bytes of JSON per component | 32 · 4,096 |
| `assets` | 64 files; names 1–128 of `A-Za-z0-9._/-` with no `..`; each value a Walrus blob id (43 characters, `walrus:` optional), an `https://` URL, or before upload the file's own name (a placeholder the publisher replaces) |

Lengths are counted in UTF-16 code units (what JavaScript's `length` gives). A component's size is the UTF-8 bytes of its data written as compact JSON (no spaces, keys in the record's order, numbers as JavaScript writes them); ports whose JSON writer formats fractions differently may be off by a few bytes, so stay well under the cap when you publish. Games may cap their own bodies more tightly; Sui's ContentRef caps `author` at 66 bytes.

**Reference forms** in shared fields:

| Form | Pattern |
| --- | --- |
| Walrus blob | `walrus:` + 43 characters of `A-Za-z0-9_-` (a 32-byte id in base64url) |
| Sui object | `sui:0x` + 1–64 hex digits |
| A world by name | `<game>/world:<id>` |

## Versioning

- `/0` is a draft. While on `/0`, only **new optional fields** may be added; readers ignore fields they don't know.
- Removing or renaming a field, making an optional field required, or changing what a field means requires `/1`.
- Readers accept only versions they know. A game that reads `/1` should keep reading `/0` for records already stored.
- Body changes are the game's own business and never bump the envelope version.

## On chain: `ContentRef` (demo, testnet)

The `content` package (`move/content`) records a content record on Sui:

- `publish(game, kind, author, name, blob_id, parent_ref)` makes an original. Its `parent_ref` is the record's own text reference, so it stays a claim.
- `remix<S: key>(parent: &S, game, kind, author, name, blob_id)` makes an item from another object, usually another `ContentRef`. It calls `provenance::derive`, so the parent link is **verified**.
- A `ContentRef` is frozen when created: it never changes, and any game can read it or remix from it in any transaction.

A remix's own record should name the same parent as `sui:<ContentRef id>`. Package IDs and a walkthrough: [demo.md](sui/demo.md).

## Keeping content alive

Walrus storage is bought for a fixed time (up to 53 epochs, about two years on mainnet; a testnet epoch is shorter, and testnet can be wiped). When a blob expires, the record can no longer be read.

What survives: the `ContentRef` on Sui. Name, game, author, the parent link and the blob ID stay, so the credit trail and the family tree keep working. Only the body (the level, the run) is gone, and a reader should say so ("record not available") rather than hide the item.

How to keep a record readable:

1. **Extend it before it expires.** Store records as **shared blobs**: anyone can pay to extend a shared blob (the game, the author, a fan); an owned blob can only be extended by its owner. A small job that checks expiry dates and extends what is still in use is enough.
2. **Re-upload it.** The blob ID is derived from the content (with the network's encoding settings), so storing the same bytes again gives the same ID. Anyone who kept a copy can bring a record back, and every existing `ContentRef` and `walrus:` reference works again, and readers can tell the record is unchanged.
3. **Keep copies.** Games should cache the records they load (Every One Counts keeps one when it loads a record). Popular content then always has a copy to re-upload from.
4. **Put very small records on Sui.** Sui objects don't expire, but storage costs more and objects have a size limit, so this only suits tiny records.

The catalog's blobs are on testnet, stored through a public publisher, and expire around Jan 31, 2027 (epoch 659); we re-store them before then. That publisher keeps their `Blob` objects, so they can be re-uploaded but not extended. Production content should be stored as shared blobs (or owned by the game) from the start.

## Later (not built)

Today the record lives only on Walrus. The planned link to Continuum's rules, once players actually make content:

- **Ownership.** Each Walrus store creates a Sui `Blob` object. Holding it in the game's address makes every published item a Sui object the game controls.
- **Each game's own witness.** The demo's `ContentRef` uses one witness for every game, so `derived_by` says "the content module", not which game. A production version would let each game derive with its own witness.
- **Parents that can't be passed in** (another chain, an off-chain item) would use `provenance::claim` and stay unverified, exactly as Rule 2 says today.
- **Manifest (Rule 3).** A game's manifest would declare the content it publishes (kinds, body shapes, the aggregator it uses), so indexers can list it.

Until then, `walrus:` and `sui:` references are the bridge: the same strings can later be checked on chain.
