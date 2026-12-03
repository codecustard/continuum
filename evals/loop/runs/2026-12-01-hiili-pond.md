# Outside run: Hiili, blank goal → pond (Dec 1, 23:57 PT)

- **Game:** Hiili (Tonto), C++ voxel MMO on Vulkan. Large codebase (`application.cpp` ~1 MB).
- **Agent:** Tonto's coding agent, given a pasted prompt (mixed with our notes by mistake) and the repo URL.
- **Goal:** none given, so the agent did the default first test: show the pond.
- **Continuum at:** before `continuum.layout/0` existed.

## What happened
- Built its own C++ port (hash, roll) and a `/continuum pond` admin command.
- In game: a few posts and lights. Nothing recognizable as a pond. Tonto: "does not create anything meaningful in the game".
- A second attempt after layout/0 (Dec 2, 07:32, screenshots): all the parts are there (water, planks, gate, sign, bench, lanterns, koi) but arranged its own way: one long water channel, round clearings, sloped terrain, a diagonal path. "Still not importing pond well." Nobody could say what "well" meant.

## Friction (as we read it)
- No layout for block games → agent invented positions. **Fixed:** proposal 0003, `docs/layout.md`, `ports/cpp`.
- No finish line beyond "it runs". **Fixed:** "check it by looking", then `expect --check` (`docs/expect.md`).
- Water in Hiili flows; a fixed disc of water blocks spreads into channels. **Open:** say in `docs/layout.md` that games with flowing water should place still/source water or freeze it for imported areas.
- The pond is a poor "hello world" for a game whose goal is sharing. **Partly fixed:** AGENTS.md asks for the user's goal first.

## Became task
`evals/loop/tasks/l1-show-the-pond` (a small C++ block game instead of Hiili).
