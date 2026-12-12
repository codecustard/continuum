// Usage: node bin/relay.ts [--port 8787] [--static <dir>] [--places places.json] [--log-dropped]
//   --places: shared places for game servers (server mode, proposal 0010): a continuum.place/0 list, or an array of them.
//   --log-dropped: log visitor acts not forwarded to a server because its visitor rules don't list the verb (testing).
// No install: npx -y github:codecustard/continuum relay … (same flags).
import { relayMain } from '../src/cli.ts';
await relayMain(process.argv.slice(2));
