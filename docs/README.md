# Docs

Read in this order:

| Doc | What's in it |
| --- | --- |
| [concepts.md](concepts.md) | **Start here.** The idea with one running example, Sui basics in plain words, what Continuum adds, who opts in |
| [standard.md](standard.md) | The three rules: why each exists, what to write, what it guarantees |
| [integrating.md](integrating.md) | How a game joins: levels 0–3, new and existing games, records |
| [content.md](content.md) | Draft format for player-made content (`continuum.content/0`): envelope, origin, references, how to read one safely |
| [world.md](world.md) | Draft: worlds as data (`kind: world`): places, things, components (ECS across games), doors, links, chunks |
| [roll.md](roll.md) | Draft: outcome tables and `continuum.roll/0` (same seed, same result, any engine) |
| [takeout.md](takeout.md) | Draft: taking things home (`kind: takeout`) with credit |
| [relay.md](relay.md) | Draft, optional: live play across engines, relay-picked seeds, witnesses |
| [vocabulary.md](vocabulary.md) | Draft: the small shared vocabulary (nouns, verbs, shared components) world records use |
| [portals-demo.md](portals-demo.md) | Local demo: one world, a 2D and a 3D engine, a relay, same catch, souvenirs |
| [godot.md](godot.md) | Godot 4 addon: load records from Sui/Walrus, walk lineage, find remixes, roll tables, publish |
| [proposals/](proposals/README.md) | How the spec changes: proposal + reference change + conformance cases + a second implementation |
| [layout.md](layout.md) | `continuum.layout/0`: a world on a grid of cells, for block, voxel and tile games |
| [games/every-one-counts.md](games/every-one-counts.md) | Using Every One Counts' runs (wave battles) in another game: the run format decoded, built-in foes, ideas |
| [expect.md](expect.md) | Did it import right? What a world should contain, and a pass/fail check of what a game built |
| [catalog.md](catalog.md) | The catalog: every published record in one file, for games and agents; licenses and reuse |
| [friction.md](friction.md) | Friction reports: tell us where Continuum was hard to use |
| [../spec/](../spec/README.md) | The spec graph: concepts linked to docs, code, tests and implementations; `node spec/impact.ts` shows what a change touches |
| [../conformance/](../conformance/README.md) | Language-neutral test cases: pass them and other games agree with you |
| [agents.md](agents.md) | Guide for coding agents adding portals to a game; MCP server (`packages/mcp`); portal eval (`evals/portals`); roll ports in Python, Go, Rust (`ports/`) |
| [remix-plug-in.md](remix-plug-in.md) | Design note: a Remix portal world loading a Continuum world |
| [demo.md](demo.md) | Testnet demo: one item, two games, verified lineage. IDs, steps, clip script |
| [faq.md](faq.md) | Questions people actually asked |
| [glossary.md](glossary.md) | Every term in plain words |
| [architecture.md](architecture.md) | Modules, who signs what, seamless play, other chains |
| [decisions.md](decisions.md) | Decision log, newest first |
| [roadmap.md](roadmap.md) | Order of work and status |
