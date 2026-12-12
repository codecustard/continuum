// Pixel Hop's side of the shared-places eval: the reference game server (packages/relay) with two bot players
// on the pond's dock, logging what it sends and every visitor event it shows. Pixel Hop is a side view, so its
// players move along x and send y = 0.5 (the dock's path line, docs/mmo.md).
//   node evals/shared-places/harness/pixel-hop-bot.ts --relay ws://127.0.0.1:8790 --key keys/pixel-hop.key \
//     --out out/pixel-hop.jsonl --seconds 40
import { readFileSync, appendFileSync, writeFileSync } from 'node:fs';
import { createPrivateKey, createPublicKey } from 'node:crypto';
import { startGameServer } from '../../../packages/relay/src/game-server.ts';

const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const kf = JSON.parse(readFileSync(arg('key')!, 'utf8'));
const privateKey = createPrivateKey({ key: { kty: 'OKP', crv: 'Ed25519', d: kf.seed, x: kf.key }, format: 'jwk' });
const out = arg('out')!, sent = out.replace(/\.jsonl$/, '.sent.jsonl');
writeFileSync(out, ''); writeFileSync(sent, '');
const seconds = Number(arg('seconds') ?? 40);
const linger = Number(arg('linger') ?? 14); // the watcher stays this long after the walkers leave, to see the others go
const PLACE = arg('place') ?? 'suikoi/world:the-pond';
const NAME = arg('name') ?? 'pixel-hop'; // another name makes it a stand-in game (the scenario's self-test)
const pond = JSON.parse(readFileSync(new URL('../../../packages/world/fixtures/pond.world.json', import.meta.url), 'utf8'));
const gs = await startGameServer({ name: NAME, key: { privateKey, publicKey: createPublicKey(privateKey) }, relayUrl: arg('relay')!,
  place: PLACE, visitors: ['wave', 'jump'], world: pond, port: 0, log: (s) => console.log(`${NAME}:`, s) });
await gs.ready;

function client(name: string, watch: boolean) {
  const ws = new WebSocket(`ws://127.0.0.1:${gs.local.port}`);
  const open = new Promise<void>((r) => ws.addEventListener('open', () => r()));
  if (watch) ws.addEventListener('message', (e) => {
    let m: any; try { m = JSON.parse(String(e.data)); } catch { return; }
    // the game server's own client protocol: joined {player}, moved {id}, acted {id}, left {id}
    const t = ({ joined: 'entered', moved: 'moved', acted: 'acted', left: 'exited' } as Record<string, string>)[m.t];
    if (!t) return;
    const who = typeof m.player === 'object' ? m.player?.id : m.player ?? m.id;
    if (typeof who !== 'string' || !who.includes('@') || who.endsWith(`@${NAME}`)) return; // our own players (local ids have no @)
    appendFileSync(out, JSON.stringify({ t, player: who, handle: typeof m.player === 'object' ? m.player?.handle ?? null : null, place: m.place ?? m.player?.place ?? null, at: m.at ?? m.player?.at ?? null, verb: m.verb ?? null, ms: Date.now() }) + '\n');
  });
  return { ws, open, send: (o: unknown) => ws.send(JSON.stringify(o)), name };
}
const bots = NAME === 'pixel-hop' ? [client('pip', false), client('mika', false)] : [client('bo', false), client('lu', false)];
const eye = client('eye', true); // stays until the end, so it sees the others leave
await Promise.all([...bots, eye].map((b) => b.open));
for (const b of [...bots, eye]) b.send({ t: 'join', world: PLACE, handle: b.name, engine: NAME });
const t0 = Date.now();
let k = 0;
const tick = setInterval(() => {
  k++;
  bots.forEach((b, i) => {
    // x walks the dock and back; unique-ish values let the scorer match a move to when it was sent
    const x = Math.round((0.1 + 0.8 * Math.abs(((k + i * 13) % 80) / 40 - 1)) * 1000) / 1000;
    const at = { x: 0.5, y: x }; // the dock runs north–south: Pixel Hop walks y and keeps x on the path line (sidescroll.js axisOf)
    b.send({ t: 'move', place: 'dock', at });
    appendFileSync(sent, JSON.stringify({ server: NAME, at, ms: Date.now() }) + '\n');
  });
  if (k === 40) { bots[0].send({ t: 'act', verb: 'dance', target: null }); bots[0].send({ t: 'act', verb: 'wave', target: null }); }
  if (Date.now() - t0 > seconds * 1000) {
    clearInterval(tick);
    for (const b of bots) b.ws.close();
    setTimeout(async () => { eye.ws.close(); await gs.close?.(); process.exit(0); }, linger * 1000); // keep watching briefly: others' exits
  }
}, 250);
