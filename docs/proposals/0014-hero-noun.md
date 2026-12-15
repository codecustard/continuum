# 0014: A core noun for a playable character (`hero`)

Status: parked (Dec 12): asked for by eval runs, not by a game that publishes; back to draft when one does · Author: codecustard · Games that need it: the 2D Platformer Starter Kit, Goblins vs. Fishfolk, the SelinaDev roguelike (integration eval, Dec 11); Every One Counts packs

> **In plain words:** A shared word for a playable character (a hero), so games can tell a character you play from one you meet.

## Problem
The core nouns have `creature` (an animal or monster) and `npc` (a character you can talk to), but nothing for a character people play as. In the integration eval three agents exporting a game's player character had to pick one and said so: the platformer's hero went out as a `creature`, the goblin and the roguelike's player as `npc`, which literally means non-player. Games that import them then draw a hero as wildlife, or as a shopkeeper.

## Change
Add `hero` to `continuum.vocab/0` core nouns: "a character a player plays as". A thing record with `is: hero` (or `like: hero`) is one. `meaning()` treats it like `npc` for size (medium) and suggests nothing extra; behavior words come from its own words as today.

```json
{ "id": "goblin", "is": "goblins-vs-fishfolk/goblin", "like": "hero", "name": "Goblin", "description": "Runs, jumps and builds towers." }
```

## Compatibility
- Old records: unchanged (no one used `hero`).
- Readers that don't know it: an unknown bare `like` is a warning and is ignored (as for any noun), so they draw the thing by its own `is` or as a generic thing. A publisher who wants old readers to draw a person can keep `like: npc` until readers catch up.

## Conformance
`world-validate`/`thing-validate`: `like: hero` is valid with no warning; `meaning`: a hero is medium and its like is `hero`. All four libraries.

## Alternatives
- Reuse `npc`: the eval shows agents read `npc` literally and hesitate; games that list "people to talk to" would list heroes too.
- A component (`playable: true`): any noun could be playable (a playable fish), but then a hero with no other noun still has none. A noun is the smaller step; a component can come later if a game needs it.
