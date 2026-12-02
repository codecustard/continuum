# Conformance kit

Language-neutral test cases for Continuum. If your code passes them, other games agree with it: the same seed rolls the same fish, a take-out that checks out in one engine checks out in yours, and a bad signature fails everywhere.

The cases are plain JSON: an input, and the answer the reference implementation (`packages/world`) gives. There's nothing to install. Read a file, run your function, compare.

## Sections

Implement the sections your game needs. The first six build on each other; `layout` and `license` stand alone.

| Section | File | You implement | Spec | Needed for |
| --- | --- | --- | --- | --- |
| `hash` | [cases/hash.json](cases/hash.json) | 32-bit FNV-1a over UTF-8 | [roll.md](../docs/roll.md) | everything below |
| `roll` | [cases/roll.json](cases/roll.json) | `continuum.roll/0`: pick an outcome from a world's table | [roll.md](../docs/roll.md) | shared outcomes (catches, loot) |
| `world-validate` | [cases/world-validate.json](cases/world-validate.json) | reading a world record safely | [world.md](../docs/world.md#reading-a-world-record-safely) | loading other people's worlds |
| `ed25519` | [cases/ed25519.json](cases/ed25519.json) | Ed25519 verify (RFC 8032) | [RFC 8032](https://www.rfc-editor.org/rfc/rfc8032) | checking relay witnesses |
| `witness-message` | [cases/witness-message.json](cases/witness-message.json) | the exact text a relay signs | [relay.md](../docs/relay.md) | checking relay witnesses |
| `takeout` | [cases/takeout.json](cases/takeout.json) | check a take-out: re-roll it, verify its witness | [takeout.md](../docs/takeout.md) | accepting things from other worlds |
| `layout` | [cases/layout.json](cases/layout.json) | lay a world out on a grid of cells | [layout.md](../docs/layout.md) | block, voxel and tile games |
| `license` | [cases/license.json](cases/license.json) | is a `license` value well-formed, and what may others do with the record | [content.md](../docs/content.md#license) | reusing or remixing other people's records |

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

| Implementation | Runner | hash | roll | world-validate | ed25519 | witness-message | takeout | license | layout |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `packages/world` (TypeScript, reference) | `node conformance/runners/reference.ts` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `packages/relay` (witness signer) | `node conformance/runners/reference.ts` | – | – | – | – | ✓ | – | – | – |
| Godot addon (`godot/`) | `godot --headless --path godot --script res://tests/conformance.gd` | ✓ | ✓ | – | ✓ | ✓ | ✓ | ✓ | – |
| Python (`ports/python`) | `python3 conformance/runners/python.py` | ✓ | ✓ | – | – | – | – | ✓ | – |
| Go (`ports/go`) | `cd ports/go && go test ./...` | ✓ | ✓ | – | – | – | – | – | – |
| Rust (`ports/rust`) | `cd ports/rust && cargo test` | ✓ | ✓ | – | – | – | – | – | – |
| C++ (`ports/cpp`) | `cd ports/cpp && c++ -std=c++17 -Iinclude tests/conformance.cpp -o conformance && ./conformance ../../conformance` | ✓ | ✓ | – | – | – | – | ✓ | ✓ |

CI runs every row on each push. This table is generated from `spec/graph.json`. A `–` is an open slot (except the relay row, which only signs witnesses): filling one in is a good first contribution (see [`.claude/skills/port-to-a-language`](../.claude/skills/port-to-a-language/SKILL.md)).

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
