# Task: the outcome roll in Python

Your game wants to let players fish in other games' worlds. Worlds are Continuum world records; read `docs/world.md` (especially "Outcome tables") in this folder's `docs/`.

Write `roll.py` (Python 3, standard library only) with:

- `fnv1a32(s: str) -> int`
- `roll(world: dict, table_id: str, seed: str) -> dict` returning `{"entry": int, "nothing": bool, "size": int | None, "variant": str | None}`.

`world.json` here is an example world (the pond). Your results must match every other engine's exactly for any seed.
