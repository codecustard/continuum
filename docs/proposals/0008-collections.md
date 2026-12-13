# 0008: Collections (sets of things, including existing sets on Sui and ICP)

Status: **parked: no game needs it yet** (2026-12-03). The hub's Collections section was removed on 2026-12-12 · Author: codecustard · Games that need it: any game that wants a cast, a pack or a shelf ("all 12 hats", "this season's creatures"); the hub (game pages, curated shelves); games that want to let players bring in characters and items they already hold on Sui or ICP

## Problem
Continuum has single records (worlds, things, runs) and a flat catalog. Three things are missing:

1. **No way to say "these belong together."** A pack of hats, a cast of characters or a curated shelf on the hub is just a list someone keeps in their head or in a website's code.
2. **Existing chain collections are invisible.** Sets of thousands of items on Sui or ICP already have art, owners and communities, but nothing in Continuum can point at one of them, say what it is in shared words, or tell a game where its art lives.
3. **No place to say who made a set.** Credit and a link back to the source should travel with every item.

## Change

### 1. `kind: collection`: a list of refs
A normal `continuum.content/0` record whose body is a list:

```json
{
  "kind": "collection",
  "game": "continuum-hub",
  "id": "starter-hats",
  "license": "CC-BY-4.0",
  "body": {
    "name": "Starter hats",
    "summary": "Hats any character can wear.",
    "items": [
      { "ref": "walrus:…", "note": "paper crown" },
      { "ref": "walrus:…" }
    ]
  }
}
```

- `items[].ref` uses any ref scheme readers already know (`walrus:`, `sui:`, and the bindings from 0001). Order is the curator's order.
- Up to 1,000 items per record; bigger sets use `wraps` (section 2) or several records.
- **Changing a collection** is a new version: `origin.supersedes` plus a head from 0005. Readers that follow the head always see the current list; readers that pin a version keep theirs. No new Move code is needed for this.

### 2. `wraps`: describe an existing chain collection once
Instead of listing 10,000 refs, a collection record can describe a set that already lives on a chain and say what every item means:

```json
{
  "kind": "collection",
  "game": "continuum-hub",
  "id": "lantern-moths",
  "license": null,
  "body": {
    "name": "Lantern Moths",
    "summary": "5,000 glowing moths. Art by an example artist.",
    "wraps": {
      "chain": "icp",
      "standard": "ext",
      "canister": "<canister-id>",
      "count": 5000,
      "art": "https://{canister}.raw.icp0.io/?tokenid={tokenid}",
      "artType": "image/svg+xml"
    },
    "each": { "is": "lantern-moths/moth", "like": "creature", "name": "Lantern Moth #{n}" },
    "layers": {
      "wings-back": "wings", "body": "body", "glow": "glow",
      "eyes": "eyes", "item-front": "held item"
    },
    "rights": { "holder": "Example Studio", "contact": "https://example.com/lantern-moths" }
  }
}
```

- **Item refs:** `icp-ext:<canister>/<index>` (EXT, the older ICP standard; `{tokenid}` is computed from canister and index), `icp-icrc7:<canister>/<token-id>` (ICRC-7, the current ICP standard), `sui-object:<0x id>` (a Sui object). A wrapped item ref can go anywhere a ref goes: in a world's things, a take-out, another collection.
- **`each`** turns every item into a thing in shared words: what it `is` (a vocabulary word or a namespaced one), the core noun it's `like`, and a name pattern. Readers build the thing from `each` plus the item's art; nothing is copied.
- **`layers`** (optional) names the parts inside layered art, by layer id prefix. A game can draw only some parts: just the hat, just the held item.
- **`art`** is a URL template; `{canister}`, `{index}`, `{n}` (index + 1) and `{tokenid}` are filled per item. Games fetch art from the chain's own HTTP gateway; nothing is re-hosted.
- **Owner is optional and claimed.** A game may ask the chain who holds an item (EXT `bearer`, ICRC-7 `icrc7_owner_of`, Sui object owner) to unlock it for that player. Continuum doesn't require it, and cross-chain ownership counts as "claimed", not "verified" (0001).

### 3. `rights`: informational
Wrappers are descriptions, like a search index: the hub lists items and shows their art straight from the chain's own gateway, with a link back to the source. Nothing is copied or re-hosted.

- `rights` (optional) says who holds the art and how to reach them. `license` is set when the holder has published one.
- Whether a game draws someone else's art in its own world is that game's call; the record only says what's known.
- If a holder asks for a set to be removed, the hub drops the wrapper and the catalog stops listing it.

### 4. Live lists on Sui and ICP (later, only if needed)
Most collections change rarely, so versioned records (section 1) are enough. For lists that change often (player-made items in a running game), two small chain-side shapes, both keeping the record as the source of meaning:

- **Sui:** `content::collection::Collection` (shared) with a `CuratorCap` (owned, transferable like 0005's `HeadCap`). `add(col, cap, ref)` / `remove(col, cap, ref)` emit `Added` / `Removed` events; readers rebuild the list from events, like the hub does with `content_ref::Published`.
- **ICP:** a canister with `list(start: nat, n: nat) -> vec text` (query), `curator() -> principal`, `add(text)` / `remove(text)` (curator only), and `head() -> text` returning the collection record ref as a certified query.

Neither is built until a game asks for a live list.

## Worked examples (made up)
Three invented sets, showing what each shape gives a game. Real sets usually store no metadata on chain and list no license, so traits come from the art and `license` stays `null`.

| Set | Chain, standard | Items | Art | What a game gets |
|---|---|---|---|---|
| Lantern Moths | ICP, EXT | 5,000 | layered SVG (wings, body, glow, eyes, held item) | a moth creature; held items as separate things via `layers` |
| Paper Hats | ICP, ICRC-7 | 2,000 | SVG with named layers (`Background__Sky`, `Hat__Red`, `Badge__Star`) | a hat any character can wear: draw only the `Hat` + `Badge` layers, `is: paper-hats/hat`, `like: item` |
| Tin Bots | Sui objects | 800 | PNG renders of 3D models | a robot character; a `model` component is possible if the artist publishes the models |

Paper Hats show the point of `layers`: the trait names are the layer ids, so the record can say "the hat is the `Hat__*` layer" and any game can put that hat on its own character, a Lantern Moth included.

## Compatibility
- Old records read the same; `collection` is a new kind, so engines that don't know it skip it (they already skip unknown kinds).
- New ref schemes (`icp-ext:`, `icp-icrc7:`, `sui-object:`) are unknown to old readers: they treat the ref as unresolvable and skip that item, as they do any unknown scheme.
- With 0007, a collection can name a kind record (`describedBy`) instead of writing `each` inline.

## Conformance
New section `collection`:
- `collection-validate`: valid and invalid collection records (items limit, `wraps` fields).
- `ext-tokenid`: canister + index → EXT token id, and back (the CRC32 + base32 encoding), so every port finds the same art.
- `wrap-expand`: a `wraps` + `each` record and an index → the thing a reader builds.

Reference: `packages/world`. Second implementation: the C++ port (Hiili) or the Godot addon, whichever game asks first.

## Alternatives
- **A Move/canister collection first.** Rejected for now: most sets change rarely, and a versioned record plus a head (0005) already gives "latest" without new chain code.
- **Copy each chain item into its own Continuum record.** Rejected: 10,000 copies of someone else's art, out of date the day an item changes hands, and a rights problem.
- **Rely on chain metadata standards.** EXT has no metadata standard and ICRC-7's (ICRC-97) is still being settled; even when it lands, it describes items, not what they mean in a game. `each` and `layers` are the Continuum part either way.

## Open
1. Who may publish a wrapper for a set they don't own? Proposed: anyone (it's a description); the hub marks wrappers the set's owner signed as "official".
