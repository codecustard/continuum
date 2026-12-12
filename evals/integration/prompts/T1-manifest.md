Make this game composable with Continuum.

I want other people (and tools) to be able to make content for this game from Continuum records, and check it with the game's own rules. Write `continuum.game.json` for it: it must pass Continuum's validator, and its `check` must work: a headless script that runs the game's own rules or simulation on a config (or, if the game has no simulation, loads the content and runs it briefly) and prints the check result. Include one small example config that passes it, saved as `continuum-example.json` in this folder.

Don't change how the game plays. Keep what you add small and easy for me to review.

---
Setup (same for every game):
- The game is in this folder. Continuum is at `{continuum}` (docs, `AGENTS.md`, skills in `.claude/skills/`). Its validator: `node {continuum}/packages/world/bin/validate.ts <file>`.
- Godot: `godot` (4.6) is on PATH; use `--headless`.
- Work only in this folder. No network posts, no publishing, no contacting anyone.
- When done, write `NOTES-T1.md` here: what you made, files you changed or added, the exact command to run the check, the check's output, and a `## Friction` list (what slowed you down or confused you, one line each).
