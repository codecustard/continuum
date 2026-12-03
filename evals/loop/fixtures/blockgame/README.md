# Plotblock

A tiny block game (C++17, no dependencies). The world is a grid of blocks plus a few entities. There's no window: you type commands and it saves the world to `world.dump` so you can look at it.

```sh
make            # builds ./plotblock
./plotblock "/help"
./plotblock "/flatten" "/sculpt demo" "/look"
```

Each argument is one command, run in order on a fresh 128×64×128 world (y is up, ground at y = 10). `world.dump` lists every non-air block (`x y z block`) and every entity (`entity x y z kind`), and `/look` prints a top-down map of the area around the origin.

- Blocks: `src/blocks.hpp`. Entities: `src/world.hpp`.
- Commands: `src/commands.cpp` (add yours there).
- Sculptures: a player's 8×8×8 voxel carving (`src/sculpt.hpp`).
