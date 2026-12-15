# 0009: the `picture` component

Status: draft (not accepted). Until it is, the libraries report `picture` problems as **warnings**, never errors, and readers ignore a picture that has one; its cases are their own optional `picture` section · Author: codecustard · Games that need it: Every One Counts (pack characters, run foes), Host the Block Party (draws those foes as guests); any game showing art from another game

> **In plain words:** A creature or item could bring its own picture, so other games can show your drawing instead of a stand-in.

## Problem
Two games already share 2D art, and there's no shared place for it:
- Every One Counts' packs carry each character's art in its own data (`pack.characters[].art`, resolved through `assets`). The hub only shows it because `catalog/hub.ts` knows that game's format.
- Host the Block Party turns Every One Counts' foes into party guests and needs their pictures the same way: by reading another game's private fields.
- The encounter draft ([0007](0007-encounters-and-kind-records.md)) puts a creature's art in `eoc/foe.art` for the same reason.

A 3D shape has a shared slot (`model`, [0004](0004-thing-and-model.md)); a 2D picture doesn't. Concept art ("from drawings to a playable game") has nowhere to live either.

## Change
A shared component, `picture`, on any thing, world thing or encounter creature:

```json
"assets": { "art/ant.webp": "walrus:…" },
"components": { "picture": { "image": "art/ant.webp", "alt": "A red cartoon ant holding a sugar cube" } }
```

- `image` (required): a file name in the record's `assets`, or a `walrus:`/`https:` reference. PNG, JPEG or WebP; the 4 MB fetch cap and signature check in [content.md](../content.md#assets) apply.
- `alt` (required, 1–240 characters): what the picture shows, in words. For players who can't see it, for agents and search, and for games that don't show images.
- Games that show images draw it; others draw `like`. Credit and license are the record's (`origin`, `license`), as for everything else.

## Compatibility
- Old records read the same: nothing used `picture`.
- Validators written before this treat `picture` as an unknown shared word under vocab/0 and reject the record, as with `model` on Dec 2. The reference, C++ header and Godot addon are updated together here.
- Readers that don't show images ignore it.

## Conformance
`thing-validate` gains `valid/picture`, `valid/picture-walrus-ref`, `invalid/picture-no-alt`, `invalid/picture-blank-alt`, `invalid/picture-not-in-assets`, `invalid/picture-no-image` (19 cases). The reference, the C++ header and the Godot addon pass all 19.

## Before acceptance
One game publishes a record using `picture` (Every One Counts' next pack) and another shows it (the hub's Characters section or Block Party).

## Next, not in this proposal
A `concept` kind: standalone art saying what it depicts (character, place, item, style), so worlds and games made from a drawing can name it as their source and credit the artist. Waits until someone publishes concept art to use it.

## Alternatives
- Keep art in each game's own component: works for that game only; every reader learns every game's format (what the hub does today).
- Reuse `model` with a `png` field: a model is a 3D shape; a picture is not, and games that draw only 2D would have to read a 3D component.
- Allow several pictures (a list): one is enough for the first two games; a list can be added later without breaking this.
