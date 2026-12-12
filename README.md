# Continuum

Lets a game use what other games made: a sculpture, a level, a whole world. Each game draws it its own way, and the credit goes with it.

Site: https://codecustard.github.io/continuum/ · Hub (everything published): https://codecustard.github.io/continuum/hub/

- **Records.** Everything shared is a small JSON record (`continuum.content/0`): which game, what kind, who made it, what it was made from, the license, and a body. Published on Walrus or any https URL; any game can fetch one.
- **Shared words.** A thing says what it `is` (`suikoi/koi`) and the core noun it's `like` (`creature`). An engine that knows koi draws a koi; one that doesn't draws a creature.
- **Worlds.** Places joined by exits, things in them, doors in, outcome tables. What is there, not how it looks.
- **Same outcomes everywhere.** A roll gives the same result in every engine for the same seed, so a take-out (something you caught and kept) can be checked by anyone.
- **Conformance kit.** Language-neutral test cases. Pass them and other games agree with you, without asking anyone.

Left out on purpose: trust and anti-cheat, balance, economy. Each game decides what it trusts.

## Start

New here? [`docs/start.md`](docs/start.md): the idea in one page and your first test, **share one object**. Everything else is in [`docs/`](docs/).

Using an AI agent? Tell it: **"Add Continuum to this game: github.com/codecustard/continuum"**, plus what you want it for if you know (*"…so other games can load my levels"*). It will find [`AGENTS.md`](AGENTS.md) and take it from there, with skills in [`.claude/skills/`](.claude/skills/) and the [conformance kit](conformance/README.md) as the test of compatibility.

## Implementations

| Your game is in | Start from | What |
| --- | --- | --- |
| Web, Node, TypeScript | `packages/world` | The reference: everything (validate, roll, take-outs, layout, meaning, feeds, CLI) |
| C++ | `ports/cpp` | One header, no dependencies: Reader, Roller, Publisher, server mode |
| C# (Unity, .NET) | `ports/csharp` | The same as the C++ header, netstandard2.1, no dependencies |
| Godot 4 | `godot/addons/continuum` | Addon: Reader, Roller, records and uploads, server mode, an editor dock |
| Python, Go, Rust | `ports/` | Rolls |
| Any, from an agent | `packages/mcp` | MCP server |

Which conformance sections each passes: [`conformance/README.md`](conformance/README.md). Every published record: [`catalog/`](docs/catalog.md).

```sh
npm test
node packages/world/bin/validate.ts record.json
```

No clone: `npx -y github:codecustard/continuum validate <files or folder>`, or drop a folder on the [record page](https://codecustard.github.io/continuum/hub/record.html). Many records from one game? List them in a [feed](docs/feeds.md) and they're listed in the catalog without a pull request each.

## Optional: credit on Sui

A record's `parent` is a claim. For credit that can't be faked, a record can also get a small Sui object whose parent link the chain verifies, and games can attach data to each other's Sui objects. Not needed for anything above. See [`docs/sui/`](docs/sui/README.md).

## License

MIT
