# Docs

Read in this order:

| Doc | What's in it |
| --- | --- |
| [start.md](start.md) | **Start here.** The idea in one page, your first test (share one object), the levels |
| [content.md](content.md) | Draft format for player-made content (`continuum.content/0`): envelope, origin, references, how to read one safely |
| [enemies.md](enemies.md) | Sharing enemies and creatures: one as a `thing` with your own stats component, a fight as an `encounter`; reading someone else's |
| [world.md](world.md) | Draft: worlds as data (`kind: world`): places, things, components (ECS across games), doors, links, chunks |
| [roll.md](roll.md) | Draft: outcome tables and `continuum.roll/0` (same seed, same result, any engine) |
| [takeout.md](takeout.md) | Draft: taking things home (`kind: takeout`) with credit |
| [relay.md](relay.md) | Draft, optional: the relay, in two modes (peer: each client joins; server: a game's own server joins and speaks for its players), watch mode, relay-picked seeds, witnesses |
| [vocabulary.md](vocabulary.md) | Draft: the small shared vocabulary (nouns, verbs, shared components) world records use |
| [what-is-it.md](what-is-it.md) | Which words about what a thing is are spec (`is`, `like`, place `like`) and which are library data (`meaning()` lists, behaviour words, `add` roles); the ladder; the three size scales |
| [mmo.md](mmo.md) | Draft: how to add a shared place to your MMO (server mode): one room, visitors, your engine, try it locally |
| [link-portals.md](link-portals.md) | Link portals: send a player's browser to another game's URL with their look and one carried record (compatible with browser-jam portals); no server |
| [portals-demo.md](portals-demo.md) | Local demo: one world, a 2D and a 3D engine, a relay, same catch, souvenirs |
| [godot.md](godot.md) | Godot 4 addon: load records from Sui/Walrus, walk lineage, find remixes, roll tables, publish |
| [proposals/](proposals/README.md) | How the spec changes: proposal + reference change + conformance cases + a second implementation |
| [games.md](games.md) | Make your game composable: a game manifest (`continuum.game/0`) says what it eats, its pieces and its checks; shared behavior words |
| [meaning.md](meaning.md) | `meaning()`: what a place or thing says it is (setting, light, props, size), the same in every library; meaning tests |
| [layout.md](layout.md) | `continuum.layout/0`: a world on a grid of cells, for block, voxel and tile games |
| [games/every-one-counts.md](games/every-one-counts.md) | Using Every One Counts' runs (wave battles) in another game: the run format decoded, built-in foes, ideas |
| [expect.md](expect.md) | Did it import right? What a world should contain, and a pass/fail check of what a game built |
| [catalog.md](catalog.md) | The catalog: every published record in one file, for games and agents; licenses and reuse |
| [friction.md](friction.md) | Friction reports: tell us where Continuum was hard to use |
| [../spec/](../spec/README.md) | The spec graph: concepts linked to docs, code, tests and implementations; `node spec/impact.ts` shows what a change touches |
| [../conformance/](../conformance/README.md) | Language-neutral test cases: pass them and other games agree with you |
| [../AGENTS.md](../AGENTS.md) | For coding agents: connect a game, the portals guide (in the integrate-a-game skill), MCP server (`packages/mcp`), evals; roll ports in Python, Go, Rust (`ports/`) |
| [glossary.md](glossary.md) | Every term in plain words |
| [sui/](sui/README.md) | Optional: credit on Sui (verified parent links, open slots, manifest), testnet demo, FAQ |
| [decisions.md](decisions.md) | Decision log, newest first |
| [archive/](archive/) | Old plans and notes, kept for history (the November roadmap, the Remix plug-in note) |
