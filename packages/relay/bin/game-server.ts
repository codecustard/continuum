// A reference game server for server mode (proposal 0010, draft).
// Usage:
//   node bin/game-server.ts --keygen <name>          # prints a key file (keep it secret) and the place-list entry
//   node bin/game-server.ts --name birdpals --key birdpals.key --relay ws://127.0.0.1:8787 \
//     --place suikoi/world:the-pond --visitors fish,emote [--world pond.world.json] [--port 8801] [--static <game files>]
// Its players connect to --port (the same client protocol as the relay); it joins --place on --relay for them.
import { readFileSync } from 'node:fs';
import { createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto';
import { startGameServer } from '../src/game-server.ts';

const arg = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };
const keygen = arg('keygen');
if (keygen) {
  const k = generateKeyPairSync('ed25519');
  console.log(JSON.stringify({ name: keygen, private: k.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString() }));
  console.error(`place list entry: ${JSON.stringify({ name: keygen, key: (k.publicKey.export({ format: 'jwk' }) as any).x })}`);
  process.exit(0);
}
const need = (k: string) => { const v = arg(k); if (!v) { console.error(`missing --${k}`); process.exit(2); } return v; };
const keyFile = JSON.parse(readFileSync(need('key'), 'utf8'));
const privateKey = createPrivateKey(keyFile.private);
const worldFile = arg('world');
const log = (s: string) => console.log(new Date().toISOString().slice(11, 19), s);
const gs = await startGameServer({
  name: need('name'), key: { privateKey, publicKey: createPublicKey(privateKey) }, relayUrl: need('relay'), place: need('place'),
  visitors: (arg('visitors') ?? '').split(',').filter(Boolean), world: worldFile ? JSON.parse(readFileSync(worldFile, 'utf8')) : undefined,
  port: Number(arg('port') ?? 0), staticDir: arg('static'), log,
});
await gs.ready;
console.log(`game server ${gs.name}: players connect to ws://127.0.0.1:${gs.local.port}${arg('static') ? ` (game at http://127.0.0.1:${gs.local.port}/)` : ''}`);
