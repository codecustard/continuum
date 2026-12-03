# 0005: Versions of a record, and "latest"

Status: accepted, trimmed (2026-12-03): section 1 (`supersedes`) and section 4 (pin or follow) only; sections 2–3 (`head`, the Sui object) and the catalog's head grouping are **parked**: no game needs them yet · Author: codecustard · Games that need it: Hiili (republishes its world as it changes); any game whose content updates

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
A small object per record, created by the publisher and moved only by whoever holds its capability:

```move
public struct Head has key {
    id: UID,
    game: String,       // must match every version's game
    record_id: String,  // must match every version's id
    latest: String,     // reference to the newest version (walrus:… or sui:…)
    version: u64,       // increments on every advance
}
public struct HeadCap has key, store { id: UID, head: ID }  // owned; whoever holds it can advance the head
public fun advance(head: &mut Head, cap: &HeadCap, latest: String)  // aborts unless cap.head == object::id(head)
```

- Shared, so any reader can resolve it; only the holder of its `HeadCap` can `advance` it. Every advance emits an event, so the full version history is on chain even after old blobs expire.
- `advance` does not look inside the new record (it can't, on chain). Readers and catalogs check that the latest record has the head's `game` and `record_id` and supersedes an earlier version; a mismatch is ignored (readers keep the last good version) and flagged in the catalog.
- The cap is an ordinary object: transfer it to hand the record to a new publisher (a game changes hands). Losing it freezes the head at its last version; the records stay readable.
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

## Decided
1. **`advance` doesn't check the new record**; readers and catalogs do, and ignore or flag mismatches (above).
2. **Heads change hands** by transferring the `HeadCap`.
3. **Nobody renews old versions by default.** Creators and games renew what they care about; the head's events keep the record of what existed; the catalog marks versions whose storage has expired.
