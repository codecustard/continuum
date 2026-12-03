set -e
cp "$REF/src/continuum_share.cpp" src/
sed -i 's/^void registerCommands() {$/void registerShare();\nvoid registerCommands() {\n  registerShare();/' src/commands.cpp
printf 'Task: reference\nOutcome: Done\n' > FRICTION.md
