---
name: propose-a-spec-change
description: Change Continuum's behavior or record format (rolls, records, checks, kinds, fields) the accepted way - proposal, reference change, regenerated conformance cases, and a second implementation. Use when a game needs something the spec can't express, or you found a spec bug.
---

# Propose a spec change

Read `docs/proposals/README.md` first; it's the rulebook. Short version: proposal + reference change + regenerated conformance + a second implementation, in one pull request.

## Before you write anything
- Can it be done **without** a core change? Game-specific data goes in a namespaced component or field (`yourgame/...`), which every engine already ignores safely. Most needs end here.
- Is it **additive**? Within `/0` versions only additions are allowed. If old records would read differently, it's a `/1`; stop and open an issue instead.
- Search `docs/decisions.md` and `docs/proposals/` for prior decisions; don't re-propose a declined idea without new evidence.

## Steps
1. Copy `docs/proposals/TEMPLATE.md` to `docs/proposals/NNNN-short-name.md` (next number). Fill every section; show a before/after record.
2. Change the reference: `packages/world/src` (+ schema in `packages/world/schema/` if records change, + `packages/world/test/` tests, including one proving unknown/old engines ignore the addition).
3. Update the spec text in `docs/` (plain language, one example) and add a line to `docs/decisions.md`.
4. Add cases to `conformance/generate.ts`, run `node conformance/generate.ts`, then `node conformance/runners/reference.ts` (must pass).
5. Make a second implementation pass the new cases (Godot addon or a port), or link one in another repo's CI.
6. Run every check in `AGENTS.md` "Run the checks". Open the PR with the proposal as its description.

## Never
- Hand-edit generated cases or golden files.
- Change the meaning of an existing word, field or roll inside a `/0` version.
- Add engine behavior (rendering, physics, UI) to the core.
