# Task: load world records safely

Read `docs/world.md` and `docs/vocabulary.md` in `docs/`. World records come from strangers.

Write `load.mjs` (Node ≥ 22, no npm packages) exporting `loadWorld(text: string)` that returns `{ ok: true, world }` for a valid world record and `{ ok: false, errors: string[] }` for anything else. It must follow "Reading a world record safely": size cap, JSON, version checks, graph checks (exits, doors, tables, take-outs point at things that exist), descriptions required, `like` required for words that aren't core nouns, positions in 0..1. Unknown extension words are **not** errors. It must never throw.

`examples/` has one valid world (`pond.world.json`).
