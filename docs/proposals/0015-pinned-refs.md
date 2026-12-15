# 0015: Pinned refs (`#sha256-` on `parent` and `supersedes`)

Status: draft · Author: codecustard · Games that need it: any game that publishes records at https URLs (feeds), where the bytes behind a URL can change

> **In plain words:** A link to another record could include a fingerprint of the exact version it means, so nobody can swap it out later.

## Problem

`parent` and `supersedes` must point at an exact version ([content.md#versions](../content.md#versions)). A `walrus:` ref does: a blob's id comes from its bytes. An https URL doesn't: the record behind `https://ana.example/beasts/wolf.json` can be edited after a remix names it, and nobody can tell. Feeds made this common: every record in a feed can sit behind a URL.

Example: Ana's feed lists `wolf.json`. Ben remixes it into a dire wolf with `parent: "https://ana.example/beasts/wolf.json"`. Ana later edits the wolf into a fox. Ben's record now says it was made from a fox.

## Change

A ref in `origin.parent` or `origin.supersedes` may end with the sha256 of the exact bytes it means:

```
<ref>#sha256-<base64url of SHA-256 of the record's bytes, no padding>
```

The hash is of the bytes as published (no canonical form): the same value a feed's `hash` already carries ([feeds.md](../feeds.md)).

```json
"origin": { "author": "ben", "game": "ben-game", "parent": "https://ana.example/beasts/wolf.json" }
"origin": { "author": "ben", "game": "ben-game", "parent": "https://ana.example/beasts/wolf.json#sha256-9vC2…" }
```

Readers:
- strip the suffix to get the ref, fetch as today, hash what they got;
- if it doesn't match, show the link as "points at a version that changed" and don't follow it as the same record;
- a `supersedes` whose pin doesn't match doesn't supersede.

Writers should pin every https ref. `walrus:` refs may be pinned too, but don't need it.

This is part 2 of [0001](0001-content-hash-and-bindings.md) ("storage bindings"), cut down to two fields and plain bytes; 0001's content-hash identity and credit bindings stay parked.

## Compatibility

- Old records: unchanged; a ref without a suffix reads as today.
- Readers that don't know the suffix see a ref with a `#…` fragment. A `walrus:` or `sui:` reader that doesn't strip it can't resolve it, and shows the link as unknown, which is safe. `#` is already in the safe ref characters ([content.md](../content.md#refs-and-urls-safe-characters)).

## Conformance

None yet. Today only the catalog implements it (`catalog/build.ts`: `parent_pin` / `supersedes_pin` are `ok`, `mismatch` or `not-listed`, and a mismatched `supersedes` doesn't make a record "not latest"; tested in `catalog/feeds.test.ts`). Accepting it needs a `pinned-refs` section and the libraries' fetchers checking pins.

## Alternatives

- **Walrus-only feeds:** no URLs to change, but it shuts out every game that hosts its own files.
- **A separate `parent_hash` field:** two fields to keep in step, and `supersedes` would need its own; a suffix keeps one string per ref.
- **JCS canonical hashing (0001):** names the same JSON across stores, but needs a canonicalizer in every language; the bytes hash needs only sha256.
