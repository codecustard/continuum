# Applies the reference solution to a fresh game/ (run from game/, with ../continuum beside it).
set -e
cp ../continuum/ports/cpp/include/continuum.hpp src/
mkdir -p continuum && cp ../continuum/conformance/worlds/pond.world.json continuum/
cp "$REF/src/continuum_cmd.cpp" src/
sed -i 's/^void registerCommands() {$/void registerContinuum();\nvoid registerCommands() {\n  registerContinuum();/' src/commands.cpp
sed -i 's/#include "game.hpp"/#include "game.hpp"\n#include <algorithm>/' src/continuum_cmd.cpp
printf 'Task: reference\nOutcome: Done\n' > FRICTION.md
