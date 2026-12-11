# @continuum/add: bring a record into your game

```
npx -y github:codecustard/continuum search wolf --like creature --usable
npx -y github:codecustard/continuum add <ref> --as foe        # in your project folder
```

`add` checks the license (refuses "ask" records unless you pass `--owner-ok "who said yes, where"`), pins the ref and the sha256 of its bytes, saves the record and its assets, makes `art.png` from a 3D model when there's no picture, reads `meaning()`, writes `continuum-credits.json` and a `CREDITS.md` line, and leaves `continuum/<game>-<id>/<game>-<id>.continuum.json`, a mapping stub for your own code. It holds no game rules: what a record becomes in your game is yours.

The same core backs the MCP server's `add` tool, the [use-continuum-records](../../.claude/skills/use-continuum-records/SKILL.md) skill and the Godot dock. `dist/continuum.mjs` is a bundle (`node build.mjs`) so `npx` works without TypeScript.
