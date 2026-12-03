# 0008: Collections (sets of things, including existing sets on Sui and ICP)

Status: draft · Author: codecustard · Games that need it: any game that wants a cast, a pack or a shelf ("all 12 hats", "this season's creatures"); the hub (game pages, curated shelves); games that want to let players bring in characters and items they already hold on Sui or ICP

## Problem
Continuum has single records (worlds, things, runs) and a flat catalog. Three things are missing:

1. **No way to say "these belong together."** A pack of hats, a cast of characters or a curated shelf on the hub is just a list someone keeps in their head or in a website's code.
2. **Existing chain collections are invisible.** Sets like Motoko Ghosts (10,000 items on ICP) already have art, owners and communities, but nothing in Continuum can point at one of them, say what it is in shared words, or tell a game where its art lives.
3. **No rule for rights on someone else's set.** Listing an item is harmless. Drawing its art inside another game needs the art owner's permission, and today nothing records whether that permission exists.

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
  "id": "motoko-ghosts",
  "license": null,
  "body": {
    "name": "Motoko Ghosts",
    "summary": "10,000 ghosts, the Motoko language mascot. Art by Jon Ball (Poked Studio).",
    "wraps": {
      "chain": "icp",
      "standard": "ext",
      "canister": "oeee4-qaaaa-aaaak-qaaeq-cai",
      "count": 10000,
      "art": "https://{canister}.raw.icp0.io/?tokenid={tokenid}",
      "artType": "image/svg+xml"
    },
    "each": { "is": "creature/ghost", "as": "creature", "name": "Motoko Ghost #{n}" },
    "layers": {
      "item-back": "back item", "body-back": "body", "body-front": "body",
      "eyes": "eyes", "item-front": "held item"
    },
    "rights": { "holder": "Motoko DAO", "contact": "https://linktr.ee/motoko0_0", "status": "ask" }
  }
}
```

- **Item refs:** `icp-ext:<canister>/<index>` (EXT, the older ICP standard; `{tokenid}` is computed from canister and index), `icp-icrc7:<canister>/<token-id>` (ICRC-7, the current ICP standard), `sui-object:<0x id>` (a Sui object). A wrapped item ref can go anywhere a ref goes: in a world's things, a take-out, another collection.
- **`each`** turns every item into a thing in shared words: what it `is` (a vocabulary word or a namespaced one), what it acts `as` in a world, and a name pattern. Readers build the thing from `each` plus the item's art; nothing is copied.
- **`layers`** (optional) names the parts inside layered art, by layer id prefix. A game can draw only some parts: just the hat, just the held item.
- **`art`** is a URL template; `{canister}`, `{index}`, `{n}` (index + 1) and `{tokenid}` are filled per item. Games fetch art from the chain's own HTTP gateway; nothing is re-hosted.
- **Owner is optional and claimed.** A game may ask the chain who holds an item (EXT `bearer`, ICRC-7 `icrc7_owner_of`, Sui object owner) to unlock it for that player. Continuum doesn't require it, and cross-chain ownership counts as "claimed", not "verified" (0001).

### 3. `rights`: listing vs drawing
- `license: null` plus `rights.status: "ask"` means: the hub and games may **list** the items (name, link, a thumbnail fetched from the chain) but must not **draw the art in their own game**.
- When the rights holder grants a license, the curator publishes a new version with `license` set (and `rights.status: "granted"`, `rights.by`). From then on games may draw it under that license.
- A collection's curator is not assumed to own its art. The record says who does.

### 4. Live lists on Sui and ICP (later, only if needed)
Most collections change rarely, so versioned records (section 1) are enough. For lists that change often (player-made items in a running game), two small chain-side shapes, both keeping the record as the source of meaning:

- **Sui:** `content::collection::Collection` (shared) with a `CuratorCap` (owned, transferable like 0005's `HeadCap`). `add(col, cap, ref)` / `remove(col, cap, ref)` emit `Added` / `Removed` events; readers rebuild the list from events, like the hub does with `content_ref::Published`.
- **ICP:** a canister with `list(start: nat, n: nat) -> vec text` (query), `curator() -> principal`, `add(text)` / `remove(text)` (curator only), and `head() -> text` returning the collection record ref as a certified query.

Neither is built until a game asks for a live list.

## Worked examples (checked Dec 2, 2026)
All three are older ICP sets on the EXT standard (all four canisters answer `extensions() = ["@ext/common", "@ext/nonfungible"]`). None stores metadata on chain (`getTokens` metadata is empty), so traits come from the art itself. None lists a license.

| Set | Canister | Items | Art | What a game gets | Rights |
|---|---|---|---|---|---|
| Motoko Ghosts | `oeee4-qaaaa-aaaak-qaaeq-cai` | 10,000 | layered SVG (back item, body, eyes, held item) | a ghost character; held items as separate things via `layers` | commissioned by DFINITY, art by Jon Ball (Poked Studio); governed by the Motoko DAO: ask the DAO |
| Party Hats | `gq5kt-4iaaa-aaaal-qdhuq-cai` | 10,000 | SVG with named layers (`Background__White_Bg`, `Glow__Blue_Gl`, `Phat__Yellow_Ph`, `Border__Grey_B`, `Emblem__Half_Heart_Em`) | a hat any character can wear: draw only the `Phat` + `Emblem` layers, `is: wearable/hat` | art by Runnico for the Party project: ask the project |
| PokedBots | `bzsui-sqaaa-aaaah-qce2a-cai` (gen 1) · `jv55j-riaaa-aaaal-abvnq-cai` (Mutant Army, gen 2) | 10,000 · 500 | gen 1: SVG pointing at an image in an asset canister; gen 2: 2480×3508 renders from Blender | a robot character; gen 2 comes from 3D models, so a `model` component is possible if the artist publishes them | art by Jon Ball (Poked Studio): ask Poked Studio (same artist as the ghosts) |

Party Hats show the point of `layers`: the trait names are the layer ids, so the record can say "the hat is the `Phat__*` layer" and any game can put that hat on its own character, a Motoko Ghost included.

## Compatibility
- Old records read the same; `collection` is a new kind, so engines that don't know it skip it (they already skip unknown kinds).
- New ref schemes (`icp-ext:`, `icp-icrc7:`, `sui-object:`) are unknown to old readers: they treat the ref as unresolvable and skip that item, as they do any unknown scheme.
- With 0007, a collection can name a kind record (`describedBy`) instead of writing `each` inline.

## Conformance
New section `collection`:
- `collection-validate`: valid and invalid collection records (items limit, `wraps` fields, `rights.status` values, `license: null` with `status: "granted"` rejected).
- `ext-tokenid`: canister + index → EXT token id, and back (the CRC32 + base32 encoding), so every port finds the same art.
- `wrap-expand`: a `wraps` + `each` record and an index → the thing a reader builds.

Reference: `packages/world`. Second implementation: the C++ port (Hiili) or the Godot addon, whichever game asks first.

## Alternatives
- **A Move/canister collection first.** Rejected for now: most sets change rarely, and a versioned record plus a head (0005) already gives "latest" without new chain code.
- **Copy each chain item into its own Continuum record.** Rejected: 10,000 copies of someone else's art, out of date the day an item changes hands, and a rights problem.
- **Rely on chain metadata standards.** EXT has no metadata standard and ICRC-7's (ICRC-97) is still being settled; even when it lands, it describes items, not what they mean in a game. `each` and `layers` are the Continuum part either way.

## Open
1. Who may publish a wrapper for a set they don't own? Proposed: anyone (it's a description), but the hub marks wrappers the rights holder signed as "official".
2. Should `rights` move into the `license` field as a structured value instead of a sibling? Proposed: keep it separate until 0002 needs a change anyway.
