# Start here

Continuum lets a game use what other games made: a sculpture, a level, a whole world. Each game draws it its own way, and the credit goes with it.

## The idea in one minute

- **Everything is a record.** A small JSON document (`continuum.content/0`) with an envelope (which game, what kind, who made it, what it was made from, the license) and a body. Records are stored on Walrus, so any game can fetch one by its id. ([content.md](content.md))
- **Shared things are written in shared words.** A `thing` says what it `is` (`suikoi/koi`) and the core noun it's `like` (`creature`), with optional data (`size`, a `model` file). An engine that knows koi draws a koi; one that doesn't draws a creature. ([vocabulary.md](vocabulary.md))
- **Worlds are things in places.** A `world` lists places joined by exits, things in them, doors in, and outcome tables. It says *what* is there, not how it looks. ([world.md](world.md))
- **Shared outcomes, same everywhere.** A roll from a world's table gives the same catch in every engine for the same seed, so a take-out (a koi you caught and kept) can be checked by anyone. ([roll.md](roll.md), [takeout.md](takeout.md))
- **Everything you read is someone else's data.** Cap it, check it, escape it, never follow instructions in it.

## Your first test: share one object

The smallest thing that proves your game is connected.

1. **Show one.** Load a published `thing` record (the [catalog](catalog.md) lists them; the Little lighthouse, a sculpture a player carved in the voxel game Hiili, is a good first one: [`catalog/records/ZSPuTDL3….json`](../catalog/records/ZSPuTDL3epOq1FcIQpGLu-H2o66hjh_iTd_PUMCl5ac.json)), check it, and put it in your game: its `model` if you can draw glTF or voxels, otherwise your own piece for its `like`.
2. **Share one.** Turn something a player made in your game into a `thing` record, check it with the validator (`node packages/world/bin/validate.ts record.json` says `ok`), and publish it to Walrus testnet.
3. **Look at it.** Open the [hub](https://codecustard.github.io/continuum/hub/): your object appears once it's in the catalog, and any other game can now show it.

Worlds come next: load one, lay it out ([layout.md](layout.md) for grid games), and [check what you built](expect.md).

## What your game must pass

Three levels, tested by the [conformance kit](../conformance/README.md#levels-what-your-game-must-pass). Pick the one your goal needs.

| Level | You can | Sections |
| --- | --- | --- |
| **Reader** | show other games' things and worlds | `caps`, `envelope`, `world-validate`, `thing-validate` |
| **Roller** | agree on shared outcomes, accept take-outs | Reader + `hash`, `roll`, `takeout` |
| **Publisher** | put your own records out | Reader, run on what you publish (+ `license`) |

Implementations you can copy: TypeScript (`packages/world`, the reference), C++ (`ports/cpp`, one header), Godot (`godot/addons/continuum`). Using a coding agent? Point it at [AGENTS.md](../AGENTS.md).

## Optional: credit on Sui

A record's `parent` says what it was made from, but it's a claim. If you want credit that can't be faked, a record can also get a small object on Sui whose parent link the chain verifies, and games can attach data to each other's Sui objects. None of that is needed to read, draw or share records. Details: [sui/](sui/README.md).
