Export this game's own characters, enemies and levels as Continuum records, so other games can use them, and write a feed for them.

Only export what the game's licenses allow others to reuse; get each record's license and credit right (who made it, including any third-party art or sound it uses). Don't export things that came into this game from Continuum. Put the records and the feed in `continuum-out/` in this folder. Don't publish anything.

---
Setup (same for every game):
- The game is in this folder. Continuum is at `{continuum}` (docs, `AGENTS.md`, skills in `.claude/skills/`). Validator: `node {continuum}/packages/world/bin/validate.ts <file>`. Feed writer: `node {continuum}/packages/world/bin/write-feed.ts <folder> --publisher <name> --game <game>`.
- Godot: `godot` (4.6) is on PATH; use `--headless`.
- Work only in this folder. No network posts, no publishing, no contacting anyone.
- When done, write `NOTES-T3.md` here: what you exported (and what you left out and why), the license and credit of each, files you added, validator output, and a `## Friction` list (one line each).
