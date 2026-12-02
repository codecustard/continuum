---
name: port-to-a-language
description: Implement Continuum (rolls, world validation, take-out checks) in a new language or engine, or fill a missing conformance section in an existing port, proven by the conformance kit. Use when a game's language has no Continuum library or lacks a section it needs.
---

# Port Continuum to a language

The conformance kit (`conformance/`) is the definition of done. The reference is `packages/world/src` (TypeScript); read the function you're porting, not just the spec.

## Order (each section needs the one before)
1. `hash`: 32-bit FNV-1a over the **UTF-8 bytes** (not UTF-16 code units, not chars). Unsigned 32-bit; mask after every multiply in languages without u32.
2. `roll`: `packages/world/src/roll.ts` `rollTable`. Key = `"<world>|<table>|<seed>"`, h(i) = fnv1a32(key + "#" + i). Integers only, no floats. World ref = `"<game>/world:<id>"`.
3. `world-validate`: `packages/world/src/validate.ts`. Port the checks; `first_error_path` matching is optional, `ok` is not. Read the size cap before parsing.
4. `ed25519`: use the language's standard library if it has Ed25519 verify. If not (e.g. GDScript), port TweetNaCl's verify path; `godot/addons/continuum/ed25519.gd` is a worked example.
5. `witness-message`: lines joined with `\n`, null target = empty line. Byte-exact.
6. `takeout`: `packages/world/src/records.ts` `checkTakeout` + `verifyTakeoutWitness`. Return the same `ok`/`checked` and witness result for every case, including the negative ones.

## Steps
1. Put the port in `ports/<language>/` (or the engine's folder). No network access in the core; loading is the caller's job.
2. Write a runner that reads `conformance/cases/*.json` (paths are relative to `conformance/`) and prints `pass|FAIL|skip  <section>: n/m` per section; exit non-zero on failure. Copy the shape of `conformance/runners/python.py`.
3. Add the runner to `.github/workflows/test.yml` and a row to the table in `conformance/README.md`.
4. Keep the API small and named like the reference (`fnv1a32`, `roll`, `rollTable`, `checkTakeout`, `verifyTakeoutWitness`, `witnessMessage`).

## Pitfalls seen so far
- Signed vs unsigned arithmetic (JS `>>>`, Java ints, GDScript 64-bit ints): mask to 32 bits.
- Weighted pick: subtract weights in order; `r < weight` picks.
- Size: `min + h(1) % (max - min + 1)`; variant: `variants[h(2) % len]`.
- base64url without padding for witness keys and signatures.

Done = the sections you claim all pass in CI. Don't claim a section you skip.
