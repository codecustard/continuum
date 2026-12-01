// Usage: node bin/relay.ts [--port 8787] [--static <dir>]
import { startRelay } from '../src/relay.ts';

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const port = Number(arg('port') ?? process.env.PORT ?? 8787);
const staticDir = arg('static');
const relay = await startRelay({ port, staticDir, modToken: process.env.RELAY_MOD_TOKEN, log: (s) => console.log(new Date().toISOString().slice(11, 19), s) });
console.log(`relay on ws://127.0.0.1:${relay.port}${staticDir ? `  (serving ${staticDir} at http://127.0.0.1:${relay.port}/)` : ''}`);
