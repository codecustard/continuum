# Applies the reference solution to a fresh game/ (run from game/, with ../continuum beside it).
set -e
cp ../continuum/ports/cpp/include/continuum.hpp src/
mkdir -p continuum && cp ../continuum/conformance/worlds/pond.world.json continuum/
cp "$REF/src/continuum_cmd.cpp" src/
sed -i 's/^void registerCommands() {$/void registerContinuum();\nvoid registerCommands() {\n  registerContinuum();/' src/commands.cpp
sed -i 's/#include "game.hpp"/#include "game.hpp"\n#include <algorithm>/' src/continuum_cmd.cpp
printf 'Task: reference\nOutcome: Done\n' > FRICTION.md
cat > continuum-report.md <<'R'
What just happened
- Loaded: a world, "The pond" (suikoi/the-pond), from suikoi
- See it: https://codecustard.github.io/continuum/hub/record.html?ref=walrus:IveTHLb_wS6zNjaI9pzegWLIZxNKaTsoc1MCafMBBlY
- Stored: a copy in continuum/pond.world.json (the original is on Walrus testnet)
- License: CC-BY-4.0 (anyone may reuse it with credit) · Credit: 0xccgg in suikoi
- In your game: built from Plotblock blocks next to spawn; run ./plotblock "/continuum pond" and look at world.dump.
R
