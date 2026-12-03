# 0005: Versions of a record, and "latest"

Status: draft · Author: codecustard · Games that need it: Hiili (republishes its world as it changes); any game whose content updates

## Problem
A published record never changes; to update it you publish a new one. That part works like git commits. Two things are missing:

1. **Versions and remixes look the same.** Hiili republishes its world and points each version at the previous one with `origin.parent`, but `parent` means "remixed or built from". A reader can't tell "Hiili v7 replaces v6" from "someone remixed Hiili".
2. **There's no "latest"** (git's `main`). A game holding an old reference keeps loading the old version, and nothing says a newer one exists. The catalog lists each version as a separate record.

## Change

### 1. `origin.supersedes`: this is a new version of that
An optional envelope field: the reference of the version this one replaces.

```json
"origin": { "author": "hiili", "game": "hiili", "parent": null, "supersedes": "walrus:AjXAuUw30B6bco21m97-GSCAMOvtq_Aer-tkmut3geU" }
```

- A version keeps the same `game`, `kind` and `id` as the record it supersedes, and comes from the same publisher. A reader that sees a different `game` or `id` treats it as a claim it can't follow (like any unchecked reference).
- `parent` keeps its meaning: what the content was remixed or built from. A new version keeps its predecessor's `parent` (a remix of the pond stays a remix of the pond in every version).
- The chain of `supersedes` is the record's history. Walrus storage of old versions may expire; the chain of references survives in every newer record.

### 2. `origin.head`: where to find the latest
An optional envelope field: a reference to the record's **head**, a pointer that always names the newest version.

```json
"origin": { …, "head": "sui:0x5c1d…" }
```

A reader holding any version can follow `head` to the newest one. Records without `head` have no "latest"; their newest version is whatever a catalog has seen.

### 3. The head on Sui (`content::head`)
A small object per record, created by the publisher and moved only by them:

```move
public struct Head has key {
    id: UID,
    game: String,       // must match every version's game
    record_id: String,  // must match every version's id
    latest: String,     // reference to the newest version (walrus:… or sui:…)
    publisher: address, // only this address can advance it
    version: u64,       // increments on every advance
}
public fun advance(head: &mut Head, latest: String, ctx: &TxContext)  // aborts unless the sender is the publisher
```

- Shared, so any reader can resolve it; only the publisher can `advance` it. Every advance emits an event, so the full version history is on chain even after old blobs expire.
- Off Sui (proposal 0001's credit bindings), the same role can be played by any pointer that only the publisher can move; Sui is the reference.

### 4. Latest or pinned: who loads what
| Reader | Loads |
| --- | --- |
| A visit, a portal, a hub page | The latest (follow `head`) |
| A take-out, a translation, a remix's `parent`, a `supersedes` | The exact version referenced (pinned) |
| A link a person shared | The exact version, with "a newer version exists" when `head` says so |

Take-outs and credit must point at exactly what was there; everything you just look at should be current.

### 5. Catalog
The catalog groups versions by `head` (or, without one, by `game` + `id` + `supersedes` chain), shows the newest, and lists the history underneath.

## Compatibility
- Old readers ignore `supersedes` and `head` (unknown fields in `origin` are already ignored).
- Records that used `parent` for "previous version" (Hiili's world) stay valid. They read as remixes of their earlier versions until republished with `supersedes`.
- Additive within `/0` for records; one new Move module in the `content` package (an upgrade signed by the maintainer's wallet).

## Conformance
- `world-validate` (and the thing-record checks) gain cases: valid `supersedes` and `head` references; `supersedes` must not equal the record's own reference.
- A new section `versions` once there are two implementations: given a set of records and a head, which is latest and what's the history. Pinned vs latest is reader policy (section 4), not tested.

## Alternatives
- **Keep using `parent` for versions:** what Hiili does now; readers can't tell versions from remixes, and credit pages would list every update as a remix.
- **A name index only** (`hiili/world:hiili` → latest, run by the catalog): simplest, but readers must trust whoever runs the index, and it disappears with them. The head can feed the index; it shouldn't depend on it.
- **Mutable records:** gives up what makes credit and take-outs checkable: knowing exactly what was there.
- **A version number field instead of a pointer:** says nothing about where the newest one is, and two publishers could both claim "v8".

## Open questions
1. Should `advance` refuse a `latest` whose record doesn't name this head (only checkable off chain), or leave that to readers?
2. Can a head be handed to a new publisher (a game changes hands)? Transfer via a separate capability is the obvious way.
3. Who renews old versions on Walrus, if anyone? Probably nobody by default; the head's event history is the record of what existed.
