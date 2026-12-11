// Usage: node bin/relay.ts [--port 8787] [--static <dir>] [--places places.json] [--log-dropped]
//   --places: shared places for game servers (server mode, proposal 0010): a continuum.place/0 list, or an array of them.
//   --log-dropped: log visitor acts not forwarded to a server because its visitor rules don't list the verb (testing).
import { readFileSync } from 'node:fs';
import { startRelay } from '../src/relay.ts';

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const port = Number(arg('port') ?? process.env.PORT ?? 8787);
const staticDir = arg('static');
const placesFile = arg('places');
const places = placesFile ? [JSON.parse(readFileSync(placesFile, 'utf8'))].flat() : undefined;
const relay = await startRelay({ port, staticDir, places, logDropped: process.argv.includes('--log-dropped'), modToken: process.env.RELAY_MOD_TOKEN, log: (s) => console.log(new Date().toISOString().slice(11, 19), s) });
console.log(`relay on ws://127.0.0.1:${relay.port}${staticDir ? `  (serving ${staticDir} at http://127.0.0.1:${relay.port}/)` : ''}${places ? `  (shared places: ${places.map((p: any) => p.place).join(', ')})` : ''}`);
