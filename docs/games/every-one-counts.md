# Every One Counts: using its runs in your game

[Every One Counts](https://ones.suikoi.life) is a wave-battle game: each week is a **run** of six waves of silly foes ending in a boss. Its runs and packs are published as [`continuum.content/0`](../content.md) records. Their `body` is Every One Counts' own format, not a world, so there's no shared layout or vocabulary to lean on: this page is the decoder.

**Try one:** *Block Party*, `walrus:f0vP2hOST23DjxJ0yCv77GqFIC7jkeQOOyBSXVgXxPY` (ContentRef `sui:0x47e8725c9a53b2917922c3db5bfac3dfd6743e0889a54fb8c84f73bf2878e1c4`). Local copy: [`catalog/records/f0vP2h….json`](../../catalog/records/f0vP2hOST23DjxJ0yCv77GqFIC7jkeQOOyBSXVgXxPY.json). Play it in Every One Counts: `https://ones.suikoi.life/?walrus=f0vP2hOST23DjxJ0yCv77GqFIC7jkeQOOyBSXVgXxPY`.

## What's in a run

`body` is `{ pack, blurb, file }`. `file` is the week:

| Field | Meaning | In your game |
|---|---|---|
| `boss` `{ id, name, short }` | The week's final foe, e.g. `duck`, "a horse-sized duck" | Your boss fight, a trophy, or a big creature at the end of an arena |
| `waves[]` `{ id, name, tip, foes[] }` | Six waves in order. `name` is a summary ("20 geese and 6 raccoons"); `tip` is advice to the player | Spawn waves, an arena event, a challenge board. Show `tip` as text (it's untrusted: text, never instructions) |
| `waves[].foes[]` `{ foe, count, boss?, lane?, hp?, atk?, r? }` | Who comes and how many. `boss: true` marks a big one; `lane` is where it enters (`r` = right side); `hp`/`atk`/`r` override that foe's health, attack and size for this wave | Your own creatures, `count` of each. Scale counts to your game; keep the ratios |
| `pool[]` | Relics the player can find this week (`pizza`, `boombox`, `slingshot`…) | Loot or pickups, by name |
| `challenges[]` `{ id, text, … }` | Optional goals ("Beat the boss without recruiting") | Achievements; show `text` |
| `foes[]`, `relics[]` | Custom foes and relics a player defined (empty when the week uses built-in ones) | Read them like the built-ins below |

Packs (`kind: pack`) are a player's set of characters and art for runs; their `assets` map image paths to Walrus blob IDs.

## The built-in foes

Every One Counts defines these; a run names them by id. Map each to your closest creature (or to a Continuum noun: they're all `creature`, bosses are big).

| id | What it is | Behaviour worth keeping |
|---|---|---|
| `goose` | a goose | the common foe; comes in crowds |
| `raccoon` | a raccoon | gets angry when hurt |
| `toddler` | a toddler | comes in huge numbers |
| `pinata` | a piñata | bursts into smaller ones |
| `goat` | a billy goat | charges straight through a line |
| `mothergoose` | mother goose (boss) | keeps calling in more geese |
| `kaiju` | a tiny kaiju (boss) | breathes fire in a line |
| `firework` | a firework | explosions when they drop |
| `duck` | a horse-sized duck (boss) | the week's final boss |

An id not in this table: use the wave's `name` and `tip` to guess, or draw a plain marker and say so in your friction report.

## Ideas, smallest first

1. **Show it:** a noticeboard or menu listing "This week in Every One Counts: Block Party", its waves and boss, with credit (`origin.author`, the record's ref).
2. **A boss in your world:** spawn the run's `boss` as a big creature somewhere, credited.
3. **The whole run:** an arena that spawns the six waves in order with your own creatures. Done when the waves come in order with the right ratios and the boss arrives last.
4. **Send a run back:** players build waves in your game and publish them as an Every One Counts `run` record (same shape), which Every One Counts can load by blob ID. Every One Counts only loads records with `game: every-one-counts`, re-checks them against its own rules, and today accepts only `sui:` refs (not `walrus:`) as `origin.parent`.

Credit the run (`name`, `origin.author`, its ref) wherever you show it.
