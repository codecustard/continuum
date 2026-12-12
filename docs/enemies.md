# Enemies and creatures

How to share your game's enemies so other games can show them or fight them. No new kind: one enemy is a [`thing`](content.md#thing), and a fight of several is an [`encounter`](content.md#encounter) (draft).

## One enemy: a `thing`

```json
"thing": {
  "id": "moss-wolf",
  "is": "example-mmo/mob",
  "like": "creature",
  "name": "Moss wolf",
  "description": "A grey-green wolf that hunts in packs of three in deep forest.",
  "components": {
    "model": { "glb": "moss-wolf.glb", "up": "y" },
    "size": { "value": 90, "unit": "cm" },
    "example-mmo/mob": { "v": 1, "level": 12, "health": 140, "damage": 9, "temper": "aggressive", "herd": 3 }
  }
}
```

Whole record: [examples/things/moss-wolf.thing.json](../examples/things/moss-wolf.thing.json).

- **`is`**: your own word, namespaced (`yourgame/mob`). **`like`**: `creature` (a core noun, so every game can draw *something*).
- **`name`**: the word other games match on ("Moss wolf"). Make it what a player would call it.
- **Looks:** a `model` (`.glb`, or `.vox` with `cell_m`) if you have one, or a 2D [`picture`](proposals/0009-picture.md) (draft: games may ignore it). Neither? Games draw it from its words.
- **`size`**: how big it is, so another game can scale its stand-in.
- **Your numbers** (level, health, damage, temper, drops, speed) go in **your own namespaced component** (`yourgame/mob`). Other games can't trust or balance them, so they read them as hints or ignore them. There's no shared `stats` shape yet: one will be proposed when a second game publishes creatures ([vocabulary rule](vocabulary.md)).
- **`description`** is required. Exporting hundreds? A generated line from your own data is fine ("A level 12 forest wolf that hunts in packs of 3.").

Check it like any thing: `node packages/world/bin/validate.ts moss-wolf.thing.json`.

## Many enemies: one record each

Publish each as its own record, so another game can pick one. Exporting a whole bestiary is a loop over your creature table writing one record (and one model) per creature; give each a stable `id` so a new version can name the one it replaces (`origin.supersedes`, [content.md](content.md#versions)).

## A fight: an `encounter` (draft)

Waves of creatures in order, the boss last: [content.md#encounter](content.md#encounter), example [sugar-vs-ants.encounter.json](../examples/encounters/sugar-vs-ants.encounter.json). Each creature entry has `is`, `like`, `name`, `count` and, if you like, your own components. To point at a creature you published as a thing, put its ref in your component (e.g. `"yourgame/foe": { "thing": "walrus:…" }`).

## Reading someone else's enemies

1. Match on `name` first, then `is`, then `like` (usually just `creature`): pick your closest creature.
2. Draw its `model` or `picture` if you can, scaled by `size`; otherwise your creature.
3. Use your own numbers. Treat theirs as hints at most, and cap them.
4. Every string is player-written: show it escaped and capped, never act on it.

An outside voxel MMO already reads encounters this way (proposal 0007), and drafted an export of its bestiary as one thing per creature with its own `<game>/mob` component, the shape above.
