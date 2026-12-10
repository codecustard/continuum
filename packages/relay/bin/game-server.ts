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
  const jwk = k.privateKey.export({ format: 'jwk' }) as { d: string; x: string };
  // seed: the 32-byte secret, base64url (what a C++ server keeps); key: the public key for the place list
  console.log(JSON.stringify({ name: keygen, seed: jwk.d, key: jwk.x }));
  console.error(`place list entry: ${JSON.stringify({ name: keygen, key: jwk.x })}`);
  process.exit(0);
}
const need = (k: string) => { const v = arg(k); if (!v) { console.error(`missing --${k}`); process.exit(2); } return v; };
const keyFile = JSON.parse(readFileSync(need('key'), 'utf8'));
const privateKey = keyFile.seed
  ? createPrivateKey({ key: { kty: 'OKP', crv: 'Ed25519', d: keyFile.seed, x: keyFile.key }, format: 'jwk' })
  : createPrivateKey(keyFile.private); // older key files (PEM)
const worldFile = arg('world');
const log = (s: string) => console.log(new Date().toISOString().slice(11, 19), s);
const gs = await startGameServer({
  name: need('name'), key: { privateKey, publicKey: createPublicKey(privateKey) }, relayUrl: need('relay'), place: need('place'),
  visitors: (arg('visitors') ?? '').split(',').filter(Boolean), world: worldFile ? JSON.parse(readFileSync(worldFile, 'utf8')) : undefined,
  port: Number(arg('port') ?? 0), staticDir: arg('static'), log,
});
await gs.ready;
console.log(`game server ${gs.name}: players connect to ws://127.0.0.1:${gs.local.port}${arg('static') ? ` (game at http://127.0.0.1:${gs.local.port}/)` : ''}`);
