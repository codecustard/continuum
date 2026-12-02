---
name: write-a-conformance-test
description: Add a case to Continuum's language-neutral conformance kit (conformance/) by generating it from the reference implementation. Use when you found behavior the kit doesn't pin down, a port disagreed with the reference, or a spec change needs cases.
---

# Write a conformance test

Cases are **generated** from the reference (`packages/world`) by `conformance/generate.ts`, so the expected answer is always what the reference does. Never type an expected value by hand.

## Steps
1. Find the section in `conformance/generate.ts` (`hash`, `roll`, `world-validate`, `ed25519`, `witness-message`, `takeout`) or add a new section block following the same shape: `{ section, spec, description, cases: [{ name, input, expect }] }`.
2. Add inputs that pin down the behavior: edge cases (empty, unicode, maximum sizes), and **negative cases** that must fail. A case is only useful if a plausible wrong implementation would fail it.
3. New fixtures (worlds, records) go through the generator too: it copies them into `conformance/worlds/`, so paths in `input` are relative to `conformance/`.
4. Run `node conformance/generate.ts`, then `node conformance/runners/reference.ts` (must pass), then every other runner (`conformance/README.md` table). If a port now fails, that's a found bug: fix the port in the same PR, or open an issue naming the case.
5. If the new case changes what the reference does (rather than pinning existing behavior), it's a spec change: use `propose-a-spec-change`.

CI regenerates the kit and fails on any diff, so commit the regenerated files.
