# Outside run: Hiili, goal "share sculptures" (Dec 2, ~00:13 PT)

- **Game:** Hiili (Tonto), C++.
- **Goal:** players share their sculptures with other games.

## What happened
- **Worked.** `/continuum share` publishes a player's sculpture to Walrus testnet: `walrus:-zpjDHIIB3GX1nGRV1gsyF5riuS1fChmTyUq0zu6Lt8` ("Little lighthouse"), with `sculpture.glb` + `sculpture.vox`. Passes world-validate, license, hash, roll. First record published by an outside game.
- Later: a 302 KB world record (item museum, 875 items in 16 halls, gallery chunk) published and versioned via `origin.parent`.

## Friction
- No kind for a single object; wrapped it in a one-place world. **Fixed:** `kind: thing` (proposal 0004).
- No agreed way to point at a 3D model. **Fixed:** `model` component (glb / vox + `cell_m`).
- No word for statue/decoration. **Open:** vocabulary (needs 3 games).
- World size limits → split into chunks; Walrus confusion. **Open:** a short "big worlds" note in `docs/world.md`.
- Museum sculptures published without `model`, no license, one door. **Open:** AGENTS.md publish checklist (license, model, a door).

## Became task
`evals/loop/tasks/l2-share-a-sculpture`.
