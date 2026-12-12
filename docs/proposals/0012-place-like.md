# 0012: What kind of place (`place.like`)

Status: **accepted** (HQ, Dec 12, 2026: reference, Godot, C++ and C# all pass the `place-like` cases; an unknown bare word is an error, the same rule as a thing's `like`, unless the record names a newer vocabulary) · Author: codecustard · Games that need it: Pixel Hop, Cozy Island and the 3D view (backdrops); godot-tiny-mmo (which already draws the cart tunnel as a tunnel)

Merged as a draft (Dec 11, #62). Since then: settings named `outdoor`/`indoor` to match `meaning()` ([meaning.md](../meaning.md)), and nouns added from use: `pond`, `lake`, `sea` (water), `sky`, `stairs` (the lighthouse's spiral stair), `cellar` (its cellar). The Lantern Mine, the haunted lighthouse and the pond use them.

## Problem
A place says what it is only in prose. The Lantern Mine's cart tunnel is "A long low tunnel with rails down the middle and lanterns every few steps", but nothing machine-readable says "tunnel". Pixel Hop drew it under blue sky with clouds and hills, while a Godot MMO drew the same place underground. Things already have meaning in words any game reads (`is`, `like`); places don't. That breaks the design check "meaning is machine-readable, not only prose".

Today's workaround (portals demos, Dec 11): guess from the place's name and description. It works for our worlds, but it's English-only, a different guess in every game, and wrong for names like "Mine entrance" unless tuned.

## Change
One optional field on a place: `like`, a **core place noun** from a new short list in `continuum.vocab/0` (`places`). Each noun has a **setting**:

| Setting | Place nouns |
| --- | --- |
| outdoor | field, forest, garden, street, square, shore, dock, hill |
| indoor | room, hall, shop, stairs |
| underground | cave, tunnel, mine, cellar |
| water | underwater, pond, lake, sea |
| sky | sky |

```json
{ "id": "tunnel", "name": "Cart tunnel", "like": "tunnel", "size": "large", "description": "A long low tunnel with rails down the middle…" }
```

Rules: `like` must be a bare word (`a-z0-9-`); a word not on the list is a **warning** and is ignored (the game falls back to its own reading); a namespaced or non-text value is an error. Places stay prose too: `description` is still required.

Same name and shape as a thing's `like` ("the closest core noun"), so there's nothing new to learn. A game's own word (`lantern-mine/cart-tunnel`) has no slot here yet: if games want one, `is` can come later, mirroring things.

## Compatibility
- Old worlds: unchanged (no `like` = the game decides, as today).
- Readers that don't know it: worlds already allow unknown keys on places, so they ignore it.
- Adds a `places` list to `continuum.vocab/0` (additive).

## Conformance
New section `place-like` (10 cases, whole world records): all 15 nouns map to their settings; no `like`; an unknown word (valid, a warning, setting null); namespaced, non-text, capitals, empty (errors). Expect `validateWorld(record).ok` and each place's setting.
Passing: reference (`packages/world`: `placeSetting`, `isCorePlace`), Godot addon (`ContinuumValidate.place_setting`).

## Design check (what the protocol must keep true for a future game maker)
- **Meaning machine-readable:** closes the gap for places, the one part of a world that was prose-only.
- **Pieces standalone:** a place's kind travels with it; a maker can put a tunnel in any template and it looks like one.
- **Unknown degrades safely:** old readers ignore the field. An unknown word follows the rule for a thing's `like` (Dec 12): an error, unless the record names a newer vocabulary, then a warning and ignored.

## Alternatives
- **A `setting` field** (outdoor/indoor/underground) directly: smaller, but loses the noun (a cave and a mine look different), and invents a second kind of word list.
- **In `hints`:** hints are presentation only and may be ignored; "this is a tunnel" is a fact.
- **Keyword guessing in every game:** what we have; inconsistent across games and languages.

## When accepted
Add `like` to the Lantern Mine (entrance `hill`, tunnel `tunnel`, shaft `mine`, glitter cave `cave`), the haunted lighthouse and the pond, and switch the demos' `setting.js` to read it first (it already does when present).
