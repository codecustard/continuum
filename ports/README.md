# `continuum.roll/0` in other languages

The outcome roll (docs/world.md "Outcome tables") must give the same result in every engine. Each port here reads the pond world record and checks itself against the same golden file the TypeScript reference uses (`packages/world/test/golden/pond-catch.json`). No dependencies beyond each language's standard JSON (Rust: `serde_json`).

| Language | Run |
| --- | --- |
| Python 3 | `python3 ports/python/test_roll.py` |
| Go | `cd ports/go && go test ./...` |
| Rust | `cd ports/rust && cargo test` |

GDScript and C# versions of the hash are in [docs/agents.md](../docs/agents.md#4-outcomes-from-the-worlds-table).
