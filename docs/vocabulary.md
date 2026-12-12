# Vocabulary: `continuum.vocab/0`

**Status: draft, version 0.** The shared words world records use for things and actions. Small on purpose: about 15 nouns and 15 verbs. Each engine draws and plays them its own way.

Used by [world records](world.md). Machine-readable copy: [`packages/world/vocab/continuum.vocab.0.json`](../packages/world/vocab/continuum.vocab.0.json).

## Rules

1. **Core words are bare:** `water`, `fish`. Every engine that reads world records should understand every core word, at least roughly.
2. **Extension words are namespaced:** `<namespace>/<word>`, lowercase `a-z0-9-`, for example `suikoi/koi`, `suikoi/lantern`, `eoc/custard`. The namespace is usually the game's slug. Like `game` itself, a namespace is a claim, not ownership ([content.md](content.md#envelope)).
3. **Unknown words are never an error.** An engine that doesn't know a word:
   - for a thing: falls back to the thing's `like` (a core noun, see [world.md](world.md#things)), then to its description (an AI engine may interpret it, see [world.md](world.md#filling-gaps-ai)), then to a plain marker;
   - for a verb: doesn't offer it. Nothing else changes.
4. **An unknown bare word** (not namespaced, not in the core version you know) is probably from a newer core. Treat it like an unknown extension word; a validator may warn.
5. **Grow from use.** When **three unrelated games** use the same extension word for the same idea, it is promoted to the core in the next version. The namespaced form keeps working forever.

## Nouns (15)

| Word | Means | Typical use |
| --- | --- | --- |
| `place` | An area in a world | Records use `places`, not things, for these; listed so references can name it |
| `exit` | A way from one place to another | Same: records use `exits` |
| `door` | Where visitors from other worlds arrive and leave; a portal attaches here | Same: records use `doors` |
| `ground` | Floor, land, terrain to stand on | A meadow, a plaza |
| `water` | Water you can look at, maybe fish in | A pond, a river |
| `path` | A way to walk along | A forest path |
| `structure` | Something built: wall, bridge, dock, house | The dock |
| `plant` | Tree, bush, flower, reeds | Reeds by the pond |
| `rock` | Stone, boulder, cliff | Stepping stones |
| `item` | A small thing that can be picked up or held | A coin, a fishing rod |
| `creature` | An animal or monster, not someone to talk to | Koi, birds |
| `npc` | A character you can talk to | The pond keeper |
| `container` | Something that holds items | A chest, a bucket |
| `seat` | Something to sit on | A bench |
| `light` | Something that gives light | A lamp, a lantern |
| `sign` | Something with text to read | A notice board |

(16 entries: `place`, `exit` and `door` are structural; 13 are things.)

## Verbs (15)

| Word | Means | Target |
| --- | --- | --- |
| `go` | Move to a position or through an exit or door | position, exit, door |
| `look` | Examine; engines show the description | anything |
| `talk` | Start a conversation | `npc` |
| `say` | Say something to everyone in the place | none (text) |
| `give` | Hand an item to someone | player or `npc` + item |
| `take` | Pick up | `item` |
| `drop` | Put down | held `item` |
| `use` | Generic interaction | anything |
| `open` | Open | `container`, `structure` |
| `sit` | Sit down | `seat` |
| `fish` | Fish; outcome from the world's table | `water` |
| `fight` | Start a fight | `creature`, `npc`, player |
| `trade` | Offer an exchange of items (no prices; the core has no money) | player or `npc` |
| `wave` | Emote, greet | player, `npc` |
| `enter` | Step through a door into another world | `door` |

## Place nouns (0012)

Spec words and library guesses, side by side: [what-is-it.md](what-is-it.md).

A place may say what kind of place it is with `like` ([world.md](world.md#places)). Each place noun has a **setting**, so a game that only needs a backdrop reads one word.

| Setting | Place nouns |
| --- | --- |
| outdoor | `field`, `forest`, `garden`, `street`, `square`, `shore`, `dock`, `hill` |
| indoor | `room`, `hall`, `shop`, `stairs` |
| underground | `cave`, `tunnel`, `mine`, `cellar` |
| water | `underwater`, `pond`, `lake`, `sea` |
| sky | `sky` |

A place without `like`: the game decides from the place's own words with `meaning()` ([meaning.md](meaning.md)), or draws its default. A word not on this list is an error, as for a thing's `like`, unless the record's `vocab` is newer (then a warning, ignored). Grows from use like the other lists.

## Components

Shared [components](world.md#components): data any game may read. A game's own components are namespaced (`suikoi/koi`).

| Component | Data | Meaning |
| --- | --- | --- |
| `size` | `{ "value": 31, "unit": "cm" }` | How big. Rolled sizes travel as this. |
| `holdable` | `{}` | Can be carried and kept. |
| `owner` | `{ "handle": "…" }` | Who it belongs to (a pseudonymous handle, per [content.md](content.md)). |
| `picture` | `{ "image": "art/ant.webp", "alt": "A red cartoon ant holding a sugar cube" }` | **Draft ([0009](proposals/0009-picture.md)).** A 2D picture of the thing: portrait, sprite or concept art. `image` is a file name in the record's `assets` or a `walrus:`/`https:` reference (`.png`, `.jpg`, `.webp`, 4 MB: [content.md](content.md#assets)); `alt` (required, up to 240 characters) says what it shows. Games that show images show it; others draw `like`. A draft: a `picture` with a problem gets a warning (never an error) and is ignored. |
| `model` | `{ "glb": "statue.glb", "vox": "statue.vox", "cell_m": 0.03125, "up": "y" }` | The thing's own shape. `glb` is a glTF binary (metres, Y up); `vox` is MagicaVoxel voxels, `cell_m` metres per voxel (required with `vox`); `up` is the up axis **of the file as written** (`y` default; glb is always Y up). MagicaVoxel files are natively Z up: write them that way with `"up": "z"`, converting from a Y-up game by rotating (x, y, z) → (x, depth − 1 − z, y), not by swapping axes (that mirrors it). `vox` alone is fine: engines without a voxel loader draw `like`. Each is a file name in the record's `assets` or a `walrus:`/`https:` reference. Engines that can load one draw it; others draw `like`. Load only what you can afford: caps and type checks in [content.md](content.md#assets) (glb 16 MB, vox 4 MB; a 32³ voxel sculpture meshed by its open faces is around 100 KB, so the caps only matter for big scenes). Palette in `vox`: a voxel's colour index `c` (1–255) is entry `c − 1` of the `RGBA` chunk (256 entries, the last unused); `0` means empty. Without an `RGBA` chunk readers use MagicaVoxel's default palette. Reading either into voxels: `readVox` / `glbToVoxels` in `packages/world`, `read_vox` / `glb_to_voxels` in `ports/cpp` (conformance section `model-read`). |

## Versioning

- `continuum.vocab/0` is a draft. In `/0` words may only be **added**. A word's meaning never changes and words are never removed; a removal or meaning change needs `/1`.
- A world record names the version it was written against (`body.vocab`). Readers that know an older version still read it: newer words are simply unknown words (rule 4).

## Changes

- 2026-12-07: component `picture` added as a draft ([0009](proposals/0009-picture.md)): a 2D image with alt text. Every One Counts packs and Block Party guests already share 2D art.

- 2026-12-02: component `model` added (a thing's own glTF/voxel shape). Asked for by the first outside game to publish (a voxel MMO sharing player sculptures), and needed by every engine that wants to draw another game's objects as they are rather than as their `like`.

- 2026-12-01: added shared components `size`, `holdable`, `owner` (additive; still `continuum.vocab/0`).

- 0 (Dec 1, 2026): first draft. 16 nouns, 15 verbs.
