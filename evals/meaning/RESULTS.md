# Meaning results

How to run them: [docs/meaning.md](../../docs/meaning.md). Layer 1 runs in CI. Layers 2 and 3 are run by hand for each release.

## 2026-12-11 (PR #63)

### Layer 1: notes vs. fixtures (CI)

| Library | `meaning` section |
| --- | --- |
| TypeScript (`packages/world`) | 37/37 |
| Godot addon | 37/37 |
| C++ (`continuum_meaning.hpp`) | 37/37 |
| C# | 37/37 |

Pixel Hop's place settings (`node evals/meaning/pixel-hop.ts`, 30 place cases):

| Version | Settings right | Tunnel |
| --- | --- | --- |
| before #61 (drew everything outdoors) | 7/30 | fail |
| #61 (its own guess, in the demo) | 21/30 | pass |
| now (calls the shared `meaning()`) | 30/30 | pass |

The fixtures were written together with the helper, so 30/30 shows the demo uses it. It doesn't show the rules are right. Layers 2 and 3 are the check on that.

### Layer 2: pixels (by hand)

The judge was Claude (a vision model) reading each screenshot. For each one it was given the place's name and description as data and asked "does this image match?". Pixel Hop, 20 places in 6 demo worlds (4 of the 8 night market places), 3 views each: 60 images. Two scores:
- **Kind of place:** underground, indoor, outdoor or water, and night where the record says so.
- **Full match:** the place's main named features are shown, and nothing in the image contradicts the record.

| View | Kind of place | Full match |
| --- | --- | --- |
| Side (`side.html`) | 20/20 | 11/20 |
| Top-down (`flat.html`) | 20/20* | 7/20 |
| 3D (`3d.html`) | 20/20 | 10/20 |
| **All** | **60/60** | **28/60 (47%)** |

\* Counted for setting, but the night market at night reads as daytime in the top-down view: its night tint is too faint.

Two example failures:
1. **Top-down night market** (gate, grill alley, drinks corner). The record: a night market lit by paper lanterns. Drawn as a sunny meadow with flowering trees around the stalls. Two reasons: the view decorates every outdoor place with trees and flowers, and its night tint is weak. The gate itself isn't drawn in any view.
2. **Lighthouse spiral stair** (all 3 views). The record: stone steps winding up inside a tower, past small salt-crusted windows. Drawn as a flat wooden room. The setting (indoor) is right, but nothing in the note says "stairs" or "stone", so each view draws its one generic room. The keeper's rooms ("a round stone room") and the lamp room (glass, fog, a huge dark lens) fail the same way.

Other misses:
- The savanna's golden grass and acacias are drawn as green grass with round or pine trees.
- The tortoise hill's giant stone tortoise is a small icon or nothing.
- The glitter cave's top-down view gets green pads (the view's water and plant look) in a dry cave.

What's left once the setting is right: **material** (stone, wood, glass), **the place's main feature** (a stair, a gate, a plinth, a tortoise) and **ground colour** (golden grass). These are candidates for the next `props`/fields if games want them (not done: needs HQ).

Sheets: `2026-12-11/sheet-*.jpg`.

### Layer 3: across games (by hand)

The cart tunnel, godot-tiny-mmo vs. Pixel Hop, 3 frames from the shared-room clip (`2026-12-11/cross-shared-room.jpg`). Question: "same kind of place?"
- **Yes, for the kind:** both are enclosed stone places with walls.
- **No, for the details:** Pixel Hop has warm lanterns and rails; the kit has an evenly lit teal dungeon floor with no lanterns or rails.

The match is luck. The kit draws every place with its dungeon tiles (`continuum_zone.gd`), so the Lantern Mine's entrance (outdoors) would also be a dungeon there. Predicted fail; not filmed. With `ContinuumMeaning` the kit can choose between its forest, building-inside and mining-cave tilesets per place.
