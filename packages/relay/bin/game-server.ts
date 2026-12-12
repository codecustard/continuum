// A reference game server for server mode (proposal 0010, draft).
// Usage:
//   node bin/game-server.ts --keygen <name>          # prints a key file (keep it secret) and the place-list entry
//   node bin/game-server.ts --name birdpals --key birdpals.key --relay ws://127.0.0.1:8787 \
//     --place suikoi/world:the-pond --visitors fish,emote [--world pond.world.json] [--port 8801] [--static <game files>]
//     [--bots 2 --seconds 30 --room dock --side --log seen.jsonl]   # test players that walk the room, then it exits
// Its players connect to --port (the same client protocol as the relay); it joins --place on --relay for them.
// No install: npx -y github:codecustard/continuum game-server … (same flags).
import { gameServerMain, keygenMain } from '../src/cli.ts';
const i = process.argv.indexOf('--keygen');
if (i > 0) keygenMain(process.argv[i + 1]);
else await gameServerMain(process.argv.slice(2));
