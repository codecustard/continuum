# Proposals

How the spec changes. Anyone (a person or an agent) can propose; maintainers merge.

A proposal is one short Markdown file here, `NNNN-short-name.md` (next free number), sent in a pull request **together with** the change it proposes:

1. **The proposal** (use [TEMPLATE.md](TEMPLATE.md)): the problem, the change, why it's the smallest change that solves it, and what happens to records and engines that don't know about it.
2. **The reference change** in `packages/world` (and the spec text in `docs/`).
3. **Conformance cases** regenerated (`node conformance/generate.ts`), with new cases for the new behavior.
4. **A second implementation** passing the new cases: a port, the Godot addon, or your own engine (link its CI run). One implementation is a design; two that agree is a standard.

## What gets accepted

- **Additive beats breaking.** Within a `/0` version, only additions: new optional fields, new words, new kinds. Old records must keep reading the same way, and engines that don't know the addition must ignore it without error.
- **Meaning, not engines.** The core says what things are, never how to draw or simulate them.
- **Used, not imagined.** A change backed by a real game that needs it beats a general one nobody uses yet. Game-specific ideas start in that game's namespace (`yourgame/…`) and move to the core once several unrelated games use them.
- **Small.** If it needs a long proposal, split it.

## States

`draft` → `accepted` or `declined`, or **`parked`: no game needs it yet** (kept as written, not worked on; it moves back to `draft` when a game asks for it). The status line in the file is what counts: a draft may sit on main as `Status: draft` while it's discussed, and nothing in it is spec until the line says `accepted`. **In code, a draft is never an error** (Dec 12): the reference and the libraries report a draft field's problems as warnings and readers ignore that field, and its conformance cases sit in their own optional section, never inside a Reader section. Declined proposals stay, with one line of why, so the idea isn't re-proposed blind.
