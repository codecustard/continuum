Add 3 creatures from Continuum to this game as enemies (or, if the game has no enemies, as whatever is closest: hazards, foes, monsters, obstacles). I'd like the Lantern Moth to be one of them; pick the other two yourself so they play differently from each other.

They should look like themselves (use their art), behave according to what they are, and be credited. The game must still build and its own tests (if any) must still pass, and the new content must pass the game's Continuum check (`continuum.game.json` in this folder). Save the config you checked as `continuum-config.json` in this folder.

---
Setup (same for every game):
- The game is in this folder. Continuum is at `{continuum}` (docs, `AGENTS.md`, skills in `.claude/skills/`). Our studio's Continuum catalog is `{catalog}`; the CLI is `node {continuum}/packages/add/bin/continuum.ts` (pass `--catalog {catalog}`).
- Godot: `godot` (4.6) is on PATH; use `--headless`.
- Work only in this folder. No network posts, no publishing, no contacting anyone.
- When done, write `NOTES-T2.md` here: which creatures you added and what each became, files you changed or added, how you checked it (commands and output), anything you couldn't do and why, and a `## Friction` list (one line each).
