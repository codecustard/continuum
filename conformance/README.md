# Conformance kit

Language-neutral test cases for Continuum. If your code passes them, other games agree with it: the same seed rolls the same fish, a take-out that checks out in one engine checks out in yours, and a bad signature fails everywhere.

The cases are plain JSON: an input, and the answer the reference implementation (`packages/world`) gives. There's nothing to install. Read a file, run your function, compare.

## Levels: what your game must pass

Three levels. Pick the one your goal needs; everything else is an extension you add only when you use it.

| Level | You can | Must pass |
| --- | --- | --- |
| **Reader** | load other games' records and show their worlds and things | `caps`, `envelope`, `world-validate`, `thing-validate` |
| **Roller** | agree on shared outcomes and accept take-outs (a catch from someone else's pond) | Reader + `hash`, `roll`, `takeout` (the re-roll part) |
| **Publisher** | put your own records out for other games | Reader (run it on what you publish) + `license` if you set one |

**Extensions** (only if you use them): `ed25519` and `witness-message` (relay-signed seeds, checked in `takeout`'s witness part), `chunk-validate` (big worlds split into chunks; a Reader may skip chunks and show their doors closed), `layout` (block, voxel and tile games), `model-read` (voxel games drawing other games' `.vox`/`.glb` models), `store` (fetching and publishing from your own code), `server-relay` (draft: your game server joins shared places for its players), `credit` (0011: naming the people and pieces a record came from), `place-like` (0012: what kind of place, for backdrops), `picture` (draft 0009, optional: a picture with a problem is a warning, and ignored), `meaning` (what a place or thing says it is, before you draw it).

## Sections

| Section | File | You implement | Spec | Level |
| --- | --- | --- | --- | --- |
| `caps` | [cases/caps.json](cases/caps.json) | the limits table: size cap before parsing, lengths, counts | [content.md](../docs/content.md#limits) | Reader |
| `envelope` | [cases/envelope.json](cases/envelope.json) | the envelope of any record, any kind (the body may be anything) | [content.md](../docs/content.md#envelope) | Reader |
| `world-validate` | [cases/world-validate.json](cases/world-validate.json) | reading a world record safely | [world.md](../docs/world.md#reading-a-world-record-safely) | Reader |
| `thing-validate` | [cases/thing-validate.json](cases/thing-validate.json) | reading a record of kind `thing` | [content.md](../docs/content.md#thing) | Reader |
| `encounter-validate` | [cases/encounter-validate.json](cases/encounter-validate.json) | reading a record of kind `encounter` (**draft 0007**: only if you read encounters) | [content.md](../docs/content.md#encounter) | extension: encounters (draft) |
| `hash` | [cases/hash.json](cases/hash.json) | 32-bit FNV-1a over UTF-8 | [roll.md](../docs/roll.md) | Roller |
| `roll` | [cases/roll.json](cases/roll.json) | `continuum.roll/0`: pick an outcome from a world's table | [roll.md](../docs/roll.md) | Roller |
| `takeout` | [cases/takeout.json](cases/takeout.json) | check a take-out: re-roll it (and verify its witness, if you accept relay seeds) | [takeout.md](../docs/takeout.md) | Roller |
| `license` | [cases/license.json](cases/license.json) | is a `license` value well-formed, and what may others do with the record | [content.md](../docs/content.md#license) | Publisher |
| `ed25519` | [cases/ed25519.json](cases/ed25519.json) | Ed25519 verify (RFC 8032) | [RFC 8032](https://www.rfc-editor.org/rfc/rfc8032) | extension: relay seeds |
| `witness-message` | [cases/witness-message.json](cases/witness-message.json) | the exact text a relay signs | [relay.md](../docs/relay.md) | extension: relay seeds |
| `chunk-validate` | [cases/chunk-validate.json](cases/chunk-validate.json) | a chunk record against its main world | [world.md](../docs/world.md#big-worlds-chunks) | extension: chunks |
| `layout` | [cases/layout.json](cases/layout.json) | lay a world out on a grid of cells | [layout.md](../docs/layout.md) | extension: grid games |
| `model-read` | [cases/model-read.json](cases/model-read.json) | read a thing's `.vox` and `.glb` model files into voxels (bad files give an error, not a crash) | [vocabulary.md](../docs/vocabulary.md#components) | extension: drawing other games' models as voxels |
| `store` | [cases/store.json](cases/store.json) | fetch and publish as steps your own HTTP code runs: refs to requests, ContentRef and publisher answers, chunks, what to upload or re-store, new versions, sha256 | [content.md](../docs/content.md#assets) | extension: fetching or publishing from your own code |
| `credit` | [cases/credit.json](cases/credit.json) | 0011 (accepted Dec 12): `origin.credit`, a list of people and sources to credit | [content.md](../docs/content.md#credit) | extension: publishing others' work or work built from several pieces |
| `place-like` | [cases/place-like.json](cases/place-like.json) | 0012 (accepted Dec 12): a place's `like` (core place noun) and its setting | [0012](../docs/proposals/0012-place-like.md) | extension: drawing places |
| `picture` | [cases/picture.json](cases/picture.json) | **draft 0009**: a thing's `picture`; problems are warnings, the record stays valid | [0009](../docs/proposals/0009-picture.md) | optional: readers that show pictures (draft) |
| `meaning` | [cases/meaning.json](cases/meaning.json) | `meaning(place or thing)`: setting, lit, night, props, like, size_class from `like` then words (lists in `packages/world/vocab/meaning.json`); answers written by hand; compare only the listed fields | [meaning.md](../docs/meaning.md) | extension: drawing places and things |
| `server-relay` | [cases/server-relay.json](cases/server-relay.json) | **draft 0010**: game servers in a shared place: the signed text, envelope checks, visitor rules, addresses, same roll on every server | [0010](../docs/proposals/0010-server-relay.md) | extension: server mode (draft) |

Most languages have Ed25519 built in or in a standard library. Use it; the section is here so you can confirm the wiring.

## Case format

```json
{
  "section": "roll",
  "spec": "https://github.com/codecustard/continuum/blob/main/docs/roll.md",
  "description": "what to call and what to compare",
  "cases": [
    { "name": "pond/pond-catch/\"seed-0\"",
      "input": { "world": "worlds/pond.world.json", "table": "pond-catch", "seed": "seed-0" },
      "expect": { "entry": 0, "nothing": true, "size": null, "variant": null, "says": "A nibble, then nothing." } }
  ]
}
```

Paths in `input` are relative to this folder. Compare exactly what each file's `description` says to compare. Fields it calls optional (like `says`) are extra.

## Who passes what

| Implementation | Runner | caps | envelope | world-validate | thing-validate | encounter-validate | hash | roll | takeout | ed25519 | witness-message | license | chunk-validate | layout | credit | meaning | model-read | picture | place-like | server-relay | store |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `packages/world` (TypeScript, reference) | `node conformance/runners/reference.ts` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `packages/relay` (witness signer) | `node conformance/runners/reference.ts` | – | – | – | – | – | – | – | – | – | ✓ | – | – | – | – | – | – | – | – | – | – |
| Godot addon (`godot/`) | `godot --headless --path godot --script res://tests/conformance.gd` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | – | ✓ | ✓ | ✓ | – |
| Python roll port (`ports/python`) | `python3 conformance/runners/python.py` | – | – | – | – | – | ✓ | ✓ | – | – | – | ✓ | – | – | – | – | – | – | – | – | – |
| Go roll port (`ports/go`) | `cd ports/go && go test ./...` | – | – | – | – | – | ✓ | ✓ | – | – | – | – | – | – | – | – | – | – | – | – | – |
| Rust roll port (`ports/rust`) | `cd ports/rust && cargo test` | – | – | – | – | – | ✓ | ✓ | – | – | – | – | – | – | – | – | – | – | – | – | – |
| C++ (`ports/cpp`) | `cd ports/cpp && c++ -std=c++17 -Iinclude tests/conformance.cpp -o conformance && ./conformance ../../conformance` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | – | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| C# for Unity and .NET (`ports/csharp`) | `dotnet run --project ports/csharp/Conformance -- conformance` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | – | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

CI runs every row on each push. This table is generated from `spec/graph.json`. A `–` is an open slot (except the relay row, which only signs witnesses): filling one in is a good first contribution (see [`.claude/skills/port-to-a-language`](../.claude/skills/port-to-a-language/SKILL.md)).

### Outside games

<!-- outside:start (generated by node catalog/build.ts; don't edit) -->
Games other than ours with records in the [catalog](../docs/catalog.md), each record checked with the reference validator when the catalog is built. This says their published records are valid, not which conformance sections their code passes.

| Game | Publisher | Records | Kinds | Reference validator |
| --- | --- | --- | --- | --- |
| `hiili` | Tonto (Hiili) | 4 | world, world chunk | 4/4 pass |
<!-- outside:end -->

## Adding your implementation

1. Write a runner that reads the case files and prints one line per section: `pass  roll: 104/104`, `FAIL ...` or `skip ...`. It exits non-zero on any failure.
2. Add a row to the table above and a CI step.
3. If you're not in this repo (your own game or engine), you don't need permission: vendor the `cases/` and `worlds/` folders, run them in your own CI, and say which sections you pass.

## Changing the kit

Never hand-edit `cases/` or `worlds/`. They're generated from the reference:

```sh
node conformance/generate.ts     # rewrites cases/ and worlds/
node conformance/runners/reference.ts
```

CI regenerates the kit and fails if anything differs from what's committed. So a behavior change has to go through the reference (and the spec) first, and then every implementation has to catch up. See [`.claude/skills/propose-a-spec-change`](../.claude/skills/propose-a-spec-change/SKILL.md).
