// Command-line entry points for the relay, the reference game server and test bots, shared by
// packages/relay/bin/*.ts and the bundled `npx -y github:codecustard/continuum <relay|game-server|keygen|bots>`.
import { readFileSync, appendFileSync, writeFileSync } from 'node:fs';
import { createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto';
import { startRelay } from './relay.ts';
import { startGameServer } from './game-server.ts';

const flags = (argv: string[]) => {
  const get = (k: string) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : undefined; };
  return { get, has: (k: string) => argv.includes(`--${k}`) };
};
const log = (s: string) => console.log(new Date().toISOString().slice(11, 19), s);

/** relay [--port 8787] [--places places.json] [--static dir] [--log-dropped] [--no-watch] [--max-watchers 64] [--max-watchers-per-address 4] [--allow-legacy-join] */
export async function relayMain(argv: string[]) {
  const f = flags(argv);
  const places = f.get('places') ? [JSON.parse(readFileSync(f.get('places')!, 'utf8'))].flat() : undefined;
  const relay = await startRelay({ port: Number(f.get('port') ?? process.env.PORT ?? 8787), staticDir: f.get('static'), places, logDropped: f.has('log-dropped'), watch: !f.has('no-watch'), maxWatchers: f.get('max-watchers') ? Number(f.get('max-watchers')) : undefined, maxWatchersPerAddress: f.get('max-watchers-per-address') ? Number(f.get('max-watchers-per-address')) : undefined, allowLegacyJoin: f.has('allow-legacy-join'), modToken: process.env.RELAY_MOD_TOKEN, log });
  console.log(`relay on ws://127.0.0.1:${relay.port}${places ? `  (shared places: ${places.map((p: any) => p.place).join(', ')})` : ''}`);
  return relay;
}

/** watch --relay ws://… --place world-ref [--verbs wave] [--seconds S]: read-only, no key. One JSON line per visitor event. */
export async function watchMain(argv: string[]) {
  const f = flags(argv);
  const { WebSocket } = await import('ws');
  const ws = new WebSocket(f.get('relay') ?? 'ws://127.0.0.1:8787');
  ws.on('open', () => ws.send(JSON.stringify({ t: 'watch', place: f.get('place'), ...(f.get('verbs') ? { verbs: f.get('verbs')!.split(',') } : {}) })));
  ws.on('message', (raw) => { const m = JSON.parse(String(raw)); if (m.t !== 'hello') console.log(JSON.stringify(m)); if (m.t === 'error') process.exitCode = 1; });
  ws.on('close', () => process.exit());
  if (f.get('seconds')) setTimeout(() => ws.close(), Number(f.get('seconds')) * 1000);
}

/** keygen <name>: a key file {name, seed, key} on stdout (keep it secret), the place-list entry on stderr */
export function keygenMain(name: string) {
  const k = generateKeyPairSync('ed25519');
  const jwk = k.privateKey.export({ format: 'jwk' }) as { d: string; x: string };
  console.log(JSON.stringify({ name, seed: jwk.d, key: jwk.x }));
  console.error(`place list entry: ${JSON.stringify({ name, key: jwk.x })}`);
}

/** game-server --name n --key file --relay ws://… --place world-ref [--visitors wave,jump] [--world file] [--port N] [--bots N --seconds S --room dock --side --log out.jsonl] */
export async function gameServerMain(argv: string[]) {
  const f = flags(argv);
  const need = (k: string) => { const v = f.get(k); if (!v) { console.error(`missing --${k}`); process.exit(2); } return v; };
  const kf = JSON.parse(readFileSync(need('key'), 'utf8'));
  const privateKey = kf.seed ? createPrivateKey({ key: { kty: 'OKP', crv: 'Ed25519', d: kf.seed, x: kf.key }, format: 'jwk' }) : createPrivateKey(kf.private);
  const gs = await startGameServer({
    name: need('name'), key: { privateKey, publicKey: createPublicKey(privateKey) }, relayUrl: need('relay'), place: need('place'),
    visitors: (f.get('visitors') ?? '').split(',').filter(Boolean), world: f.get('world') ? JSON.parse(readFileSync(f.get('world')!, 'utf8')) : undefined,
    port: Number(f.get('port') ?? 0), staticDir: f.get('static'), log,
  });
  await gs.ready;
  console.log(`game server ${gs.name}: players connect to ws://127.0.0.1:${gs.local.port}`);
  if (f.get('bots')) {
    const room = f.get('room') ?? 'dock';
    const world = f.get('world') ? JSON.parse(readFileSync(f.get('world')!, 'utf8')) : null;
    const axis = (f.get('axis') as 'x' | 'y') ?? sideAxis(world?.body?.places?.find((p: any) => p?.id === room));
    await runBots({ to: `ws://127.0.0.1:${gs.local.port}`, world: need('place'), room, players: Number(f.get('bots')), seconds: Number(f.get('seconds') ?? 30), side: f.has('side'), axis, log: f.get('log'), engine: gs.name });
    await gs.close();
    process.exit(0);
  }
  return gs;
}

export type BotOptions = { to: string; world: string; room?: string; players?: number; seconds?: number; side?: boolean; axis?: 'x' | 'y'; log?: string; engine?: string; verbs?: string[] };
/** The axis a side view walks in a room: y when its exits are only north/south (a dock running N–S), else x. */
export const sideAxis = (place: any): 'x' | 'y' => { const d = (place?.exits ?? []).map((e: any) => e?.dir); return d.some((x: any) => x === 'n' || x === 's') && !d.some((x: any) => x === 'e' || x === 'w') ? 'y' : 'x'; };
/** Bot players on a game server's player port (the reference game server's protocol, docs/mmo.md#test-players):
 *  they join, walk the room back and forth, wave once, and leave; one more stays a few seconds to see the others go.
 *  Every visitor event it sees is appended to `log` as one JSON line {t, player, handle, place, at, verb, ms}. */
export async function runBots(o: BotOptions) {
  const n = o.players ?? 2, seconds = o.seconds ?? 30, room = o.room ?? 'dock', engine = o.engine ?? 'bots';
  if (o.log) writeFileSync(o.log, '');
  const connect = (handle: string, watch: boolean) => {
    const ws = new WebSocket(o.to);
    const open = new Promise<void>((r, j) => { ws.addEventListener('open', () => r()); ws.addEventListener('error', () => j(new Error(`can't reach ${o.to}`))); });
    if (watch) ws.addEventListener('message', (e) => {
      let m: any; try { m = JSON.parse(String(e.data)); } catch { return; }
      // the player protocol: joined {player}, moved {id}, acted {id}, left {id}; visitors are addressed id@server
      const t = ({ joined: 'entered', moved: 'moved', acted: 'acted', left: 'exited' } as Record<string, string>)[m.t];
      const who = typeof m.player === 'object' ? m.player?.id : m.player ?? m.id;
      if (!t || typeof who !== 'string' || !who.includes('@') || who.endsWith(`@${engine}`)) return;
      const line = { t, player: who, handle: typeof m.player === 'object' ? m.player?.handle ?? null : null, place: m.place ?? m.player?.place ?? null, at: m.at ?? m.player?.at ?? null, verb: m.verb ?? null, ms: Date.now() };
      if (o.log) appendFileSync(o.log, JSON.stringify(line) + '\n'); else console.log(JSON.stringify(line));
    });
    return { ws, open, handle, send: (x: unknown) => ws.send(JSON.stringify(x)) };
  };
  const walkers = Array.from({ length: n }, (_, i) => connect(`bot${i + 1}`, false));
  const eye = connect('eye', true);
  await Promise.all([...walkers, eye].map((b) => b.open));
  for (const b of [...walkers, eye]) b.send({ t: 'join', world: o.world, handle: b.handle, engine });
  let k = 0;
  const t0 = Date.now();
  await new Promise<void>((done) => {
    const tick = setInterval(() => {
      k++;
      walkers.forEach((b, i) => {
        const along = Math.round((0.1 + 0.8 * Math.abs(((k + i * 13) % 80) / 40 - 1)) * 1000) / 1000;
        const across = o.side ? 0.5 : Math.round((0.3 + 0.4 * ((k * 7 + i * 3) % 10) / 10) * 1000) / 1000;
        // side views only move along the room's axis and send its path line (0.5) across it (docs/mmo.md)
        b.send({ t: 'move', place: room, at: (o.axis ?? 'x') === 'y' ? { x: across, y: along } : { x: along, y: across } });
      });
      if (k === Math.max(2, Math.min(40, Math.floor(seconds * 2)))) for (const v of o.verbs ?? ['wave']) walkers[0]?.send({ t: 'act', verb: v, target: null });
      if (Date.now() - t0 > seconds * 1000) { clearInterval(tick); done(); }
    }, 250);
  });
  for (const b of walkers) b.ws.close();
  await new Promise((r) => setTimeout(r, 4000));
  eye.ws.close();
}

/** bots --to ws://127.0.0.1:PORT --world <world ref> [--room dock] [--players 2] [--seconds 30] [--side [--axis x|y]] [--log out.jsonl] [--engine name] */
export async function botsMain(argv: string[]) {
  const f = flags(argv);
  if (!f.get('to') || !f.get('world')) { console.error('usage: bots --to ws://127.0.0.1:PORT --world <world ref> [--room dock] [--players 2] [--seconds 30] [--side] [--log out.jsonl]'); process.exit(2); }
  await runBots({ to: f.get('to')!, world: f.get('world')!, room: f.get('room'), players: Number(f.get('players') ?? 2), seconds: Number(f.get('seconds') ?? 30), side: f.has('side'), axis: f.get('axis') as 'x' | 'y' | undefined, log: f.get('log'), engine: f.get('engine'), verbs: f.get('verbs')?.split(',') });
}
