# 0001: Content hash identity, storage and credit bindings

Status: draft · Author: codecustard · Games that need it: games on other chains or storage (none yet; this is groundwork, built only when one asks)

Demo: [`demo/icp`](../../demo/icp/) serves the Lantern Mine record from a canister on a local replica; the MCP reader loads `icp:` references and checks `#sha256-` suffixes when started with `CONTINUUM_DRAFTS=0001`. Still a draft: no game asked for it yet.

## Problem

Continuum is meant to work from any engine, language or chain. The format already does: worlds, records, rolls and take-outs are plain JSON and integer math. Two things are still tied to specific systems:

1. **Identity is an address.** A record is known by where it's stored: `walrus:<blobId>`, or `sui:<ContentRef id>` for its credit object. The same record stored on Walrus, on a game's own server and in an Internet Computer canister gets three unrelated IDs. A reader can't tell they're the same thing, and a game that doesn't use Walrus has no way to name a record at all.
2. **Credit is Sui-only.** Verified lineage (`provenance::derive`, `ContentRef::remix`) exists only on Sui, and the docs don't say what another chain would need to provide to play the same role.

Example: a game on the Internet Computer publishes a sword as a `continuum.content/0` record held in its canister. Today it can't reference that sword in a way other games recognize, and a Sui game remixing it can't point back at it except by free text.

## Change

Three parts. All additive within `/0`.

### 1. A record's identity is its content hash

```
id = "sha256-" + base64url(SHA-256(JCS(record)))
```

- `JCS` is the JSON Canonicalization Scheme ([RFC 8785](https://www.rfc-editor.org/rfc/rfc8785)): sorted keys, no whitespace, fixed number formatting. Any language can implement it, and it gives the same bytes for the same JSON everywhere.
- The hash covers the whole record, envelope included. The same body published twice with a different `published` time is two records; that's intended.
- New reference form: `hash:sha256-<b64url>`. It names a record without saying where it is.

### 2. Storage bindings: where to fetch it

A reference can say where a record is **and** what it must hash to:

```
<location>#sha256-<b64url>
```

| Location | Meaning |
| --- | --- |
| `walrus:<blobId>` | Walrus (as today) |
| `https://…` | Any web server |
| `icp:<canister-id>/<path>` | An Internet Computer canister's HTTP interface |
| `ipfs:<cid>` | IPFS |
| `sui:<ContentRef id>` | Follow the ContentRef to its blob (as today) |

Readers fetch from the location, hash what they got, and reject it if the hash doesn't match. Without the `#sha256-…` suffix a reference reads exactly as today. A `hash:` reference with no location is resolved however the reader likes (a cache, an index, any store it trusts); if it can't, the link shows as broken.

New storage kinds can be added to this table without a proposal: they're just places to fetch bytes, checked by the hash.

Before and after (a parent pinned to its content):

```json
"origin": { "author": "p-3f9a1c2b7d10", "game": "custard-savanna", "parent": "walrus:Xb3kq0vR…" }
"origin": { "author": "p-3f9a1c2b7d10", "game": "custard-savanna", "parent": "walrus:Xb3kq0vR…#sha256-9vC2…" }
```

### 3. Credit bindings: who made what from what

A **credit binding** is any system that records lineage for Continuum records. To count as one, it must:

1. Name the record by its content hash (or a storage reference with the hash suffix).
2. Name the parent (a Continuum reference) or say it's an original.
3. Name the author as that system sees it (an address, a principal, a handle).
4. Be unchangeable once made.
5. Say whether the parent link is **verified** (the system itself checked the parent exists and was used) or **claimed** (it just recorded what it was told).

| Binding | Status | Verified when |
| --- | --- | --- |
| Sui `ContentRef` (`move/content`) | Reference binding, built | The parent is an object on Sui (`remix`, via `provenance::derive`) |
| Internet Computer canister | Sketch only; built when a game asks | The parent is in the same canister (or one it calls and trusts) |
| Others | Open | Defined by whoever builds them, via a proposal |

**Across bindings, credit is claimed, never verified.** A remix on one chain of a parent credited on another records the parent's reference (with its hash) and is shown as "says it's a remix of …". This is how `provenance::claim` and CAIP-19 sources already work on Sui; this proposal just names the rule for every binding. A bridge that proves the other chain's credit could upgrade a claim later; that's out of scope.

The Sui binding would later record the content hash next to `blob_id` (a package upgrade, signed by the maintainer). Until then it's identified by blob ID as today.

## Compatibility

- **Old records** read exactly the same: no existing form changes meaning, and nothing becomes required.
- **Old readers and parents:** `origin.parent` is a free string, so an old reader shows a `#sha256-…` or `hash:` parent as an unknown reference: a claim it can't follow. That's already the documented behavior.
- **Old readers and links:** today's validator rejects a door `link.world` that isn't `game/world:id`, `walrus:` or `sui:`. With this change, unknown reference forms in links become a **warning** (the link shows as broken), not an error, so worlds using new forms still load in older engines that adopt the fix. Engines that never update will reject such worlds; worlds that want the widest reach keep using today's forms until most engines have updated.
- **Engines that ignore all of this** keep working: identity by hash is something a reader *may* check, never something it must.

## Conformance

New sections, generated from `packages/world`:

- `content-hash`: records → expected `sha256-…` IDs, including JCS edge cases (key order, Unicode, number formatting, nested objects).
- `ref-parse`: reference strings → `{ location, kind, hash }` or invalid, covering every form above plus malformed suffixes.

Second implementation: the Python port (it has SHA-256 and JSON in its standard library), then Godot (SHA-256 is built in).

## Alternatives

- **Do nothing; use Walrus blob IDs as identity.** They're content-derived, but only for Walrus: the same record elsewhere gets no comparable ID. Fine while every game uses Walrus; that's the assumption this removes.
- **IPFS CIDs / multihash.** Self-describing and widely used, but they pull in IPLD encoding choices and libraries most game engines don't have. `sha256-` + base64url is the same idea with less to implement, and can map to a CID later.
- **A registry of record IDs.** Needs someone to run it, and becomes the single point the standard exists to avoid.
- **One credit chain for everyone.** Simpler to verify, but it's the silo again. Bindings keep Sui as the built reference without making it a requirement.

## Not solved here

- **Two worlds linking to each other by content.** Each one's hash depends on the other's, so neither can name the other by hash. Mutual links still use names (`game/world:id`) resolved through an index ([world.md](../world.md#links-portals)).
- **Who the author really is** across bindings. Each binding names authors its own way; joining them is a separate problem.
