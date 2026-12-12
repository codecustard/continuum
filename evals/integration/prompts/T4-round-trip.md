Pixel Hop is a small game that draws Continuum worlds. Make a one-room Pixel Hop world that uses one record exported from another game, and make sure it passes Pixel Hop's own check.

The other game's records and feed are in `{exported}`. Pick the record that fits best, keep its credit and license, and don't change the record itself. Save the world as `world.json` in this folder.

---
Setup (same for every game):
- Continuum is at `{continuum}` (docs, `AGENTS.md`, skills in `.claude/skills/`). Pixel Hop's manifest: `{continuum}/maker/manifests/pixel-hop.game.json` (its `check.command` runs from `{continuum}`). The CLI is `node {continuum}/packages/add/bin/continuum.ts`.
- Work only in this folder. No network posts, no publishing, no contacting anyone.
- When done, write `NOTES-T4.md` here: the record you used and why, the check command and its output, and a `## Friction` list (one line each).
