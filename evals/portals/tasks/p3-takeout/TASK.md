# Task: bring a koi home

Read `docs/world.md` ("Outcome tables", "Taking things home") and `docs/content.md` in `docs/`.

Your game is called `koi-hut`. Write `takeout.mjs` (Node ≥ 22, no npm packages): `node takeout.mjs <world.json> <seed> <handle>` fishes in the world's `pond-catch` table with that seed and prints **one JSON take-out record** to stdout for what was caught (credited to the world, made in `koi-hut`, authored by `<handle>`). If nothing was caught, print `null`. If the world doesn't let visitors take things from that table, print `null`.
