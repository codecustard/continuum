// A tiny reference game server for server mode (proposal 0010, draft). It is what an MMO's own server does, in ~150 lines:
//   - its players connect to it, never to the shared relay (here: a local relay in client mode, so the web demos connect
//     to it unchanged);
//   - it joins one shared place on the shared relay and speaks for all of them, signing every message;
//   - players of other servers in the place appear in its world as visitors, within its visitor rules;
//   - a witnessed result for one of its players comes home, and the item is stored here (the home server owns it).
import { WebSocket } from 'ws';
import { sign as edSign, type KeyObject } from 'node:crypto';
import { serverMessage, homeServer, visitorAction, visitorRules, roll, verifyWitness, type WorldRecord } from '@continuum/world';
import { startRelay, type Relay, type Player, type Pos } from './relay.ts';

export type GameServerOptions = {
  /** This server's name in the shared place (a slug: players are "<id>@<name>"). */
  name: string;
  /** Its Ed25519 key; the place list on the shared relay names the public half. */
  key: { privateKey: KeyObject; publicKey: KeyObject };
  /** The shared relay (ws://…) and the shared place (a world ref, e.g. suikoi/world:the-pond). */
  relayUrl: string;
  place: string;
  /** Verbs this server accepts from visitors (presence is always shown). */
  visitors: string[];
  /** The place's world record, to roll a witnessed result and store the item at home. Optional. */
  world?: WorldRecord;
  port?: number;
  host?: string;
  /** Serve a game's files to this server's clients (the demo games). */
  staticDir?: string;
  log?: (s: string) => void;
};

/** An item a player won in the shared place, stored by their home server. */
export type HomeItem = { player: string; handle: string; verb: string; entry: string | null; seed: string; witness: unknown; at: string };

export type GameServer = { name: string; local: Relay; items: HomeItem[]; ready: Promise<void>; close(): Promise<void> };

export async function startGameServer(o: GameServerOptions): Promise<GameServer> {
  const log = o.log ?? (() => {});
  const rules = visitorRules(o.visitors);
  const items: HomeItem[] = [];
  let n = 0;
  let sharedKey = '';
  let up: WebSocket | null = null;
  const pending: string[] = [];
  const local: Relay = await startRelay({
    port: o.port, host: o.host, staticDir: o.staticDir, log,
    bridge: {
      joined: (w, p) => { if (w === o.place) send({ t: 'enter', player: p.id, handle: p.handle, look: p.look }); },
      moved: (w, p) => { if (w === o.place && p.place && p.at) send({ t: 'move', player: p.id, place: p.place, at: p.at }); },
      left: (w, p) => { if (w === o.place) send({ t: 'exit', player: p.id }); },
      acted: (w, p, m) => {
        if (w !== o.place) return false;
        // every act in the shared place goes through the shared relay, so all servers see the same thing
        send({ t: 'act', player: p.id, verb: m.verb, target: m.target, ...(m.seed !== undefined ? { seed: m.seed } : {}), ...(m.result !== undefined ? { result: m.result } : {}), ...(m.req ? { req: m.req } : {}) });
        return true;
      },
    },
  });

  // Sign and send one message to the shared relay (queued until connected).
  function send(body: object) {
    const e: any = { v: 'continuum.server/0', place: o.place, from: o.name, n: n++, at: new Date().toISOString(), body: JSON.stringify(body) };
    e.sig = edSign(null, Buffer.from(serverMessage(e)), o.key.privateKey).toString('base64url');
    const text = JSON.stringify(e);
    if (up?.readyState === WebSocket.OPEN) up.send(text); else pending.push(text);
  }

  const mine = (address: string) => homeServer(address) === o.name;
  const localId = (address: string) => (mine(address) ? address.slice(0, address.lastIndexOf('@')) : address);
  const guest = (m: any): Player => ({ id: m.player, handle: String(m.handle ?? m.player), engine: homeServer(m.player) ?? 'visitor', look: m.look ?? {}, place: m.place ?? null, at: m.at ?? null });

  const ready = new Promise<void>((ok, no) => {
    up = new WebSocket(o.relayUrl);
    up.on('open', () => { send({ t: 'join', visitors: rules }); for (const t of pending.splice(0)) up!.send(t); });
    up.on('error', (e) => no(e));
    up.on('message', (raw) => {
      const m = JSON.parse(String(raw));
      if (m.t === 'welcome') { sharedKey = m.relayKey; local.announceKey(m.relayKey); for (const p of m.players ?? []) local.visitors.enter(o.place, guest(p)); log(`${o.name}: in ${o.place} with ${m.servers.join(', ')}`); return ok(); }
      if (m.t === 'error') return log(`${o.name}: relay says ${m.error}`);
      if (typeof m.player !== 'string') return;
      // the relay already filtered by our rules; we check again (0010: servers apply their own rules too)
      if (m.t === 'acted' && !mine(m.player) && visitorAction(rules, { t: 'act', verb: m.verb }) === 'ignore') return;
      if (m.t === 'entered') return local.visitors.enter(o.place, guest(m));
      if (m.t === 'exited') return local.visitors.exit(o.place, m.player);
      if (m.t === 'moved') return local.visitors.move(o.place, m.player, m.place, m.at as Pos);
      if (m.t === 'acted') {
        const out: any = { id: localId(m.player), verb: m.verb, target: m.target ?? null, place: m.place ?? null };
        for (const k of ['seed', 'witness', 'result', 'req'] as const) if (m[k] !== undefined) out[k] = m[k];
        local.visitors.act(o.place, out);
        if (m.witness && o.world) {
          // a witnessed result: check the shared relay signed it, and roll it with the place's table ourselves
          const table = Object.entries((o.world.body as any).tables ?? {}).find(([, t]: any) => t.verb === m.verb)?.[0];
          const r: any = table ? roll(o.world, table, m.seed) : null;
          const entry = r && !r.nothing ? `${r.thing?.name ?? r.thing?.is ?? r.entry}${r.size ? `, ${r.size.value} ${r.size.unit}` : ''}` : null;
          if (!m.home) {
            // a visitor's: we only check it; their home server keeps the item
            verifyWitness(m.witness, { world: o.place, handle: m.player, verb: m.verb, seed: m.seed }, sharedKey ? [sharedKey] : undefined)
              .then((v) => log(`${o.name}: checked ${m.player}'s ${m.verb}: ${entry ?? 'nothing'} (${v.ok ? 'signed by the shared relay' : v.reason}); kept at ${homeServer(m.player)}`));
            return;
          }
          // our player's: keep the item here, at home
          const handle = [...(local.worlds.get(o.place) ?? [])].find((c: any) => c.player?.id === out.id)?.player?.handle ?? out.id;
          items.push({ player: m.player, handle, verb: m.verb, entry, seed: m.seed, witness: m.witness, at: new Date().toISOString() });
          log(`${o.name}: stored ${entry ?? 'nothing'} for ${m.player} (seed ${m.seed}, witnessed by the shared relay)`);
        }
      }
    });
  });

  return {
    name: o.name, local, items, ready,
    close: async () => { try { send({ t: 'leave' }); } catch {} up?.close(); await local.close(); },
  };
}
