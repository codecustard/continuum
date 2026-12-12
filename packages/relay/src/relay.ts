// A tiny link relay for Continuum portals (docs/world.md "Live play: the relay").
// Players in different engines join the same world and see each other's place,
// normalized position, actions and chat. It holds no game rules: outcomes come from
// the world's tables and are re-checked by each client.
//
// Everything is in memory. Optional static file serving so one command runs the demo.

import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import { generateKeyPairSync, randomBytes, sign as edSign, type KeyObject } from 'node:crypto';
import { checkServerEnvelope, checkJoin, visitorAction, visitorRules, playerAddress, SERVER_LIMITS, type PlaceList } from '@continuum/world';

export const LIMITS = {
  frameBytes: 8 * 1024,
  text: 280,
  handle: 32,
  msgsPerSecond: 30,
  playersPerWorld: 64,
  recordsKept: 50,
  recordBytes: 6 * 1024,
  /** Server mode (draft 0010): a game server speaks for many players, so it gets a bigger frame and rate. */
  serverFrameBytes: 16 * 1024,
  serverMsgsPerSecond: 300,
};

export type Pos = { x: number; y: number; z?: number };
export type Look = { shape?: string; colors?: string[]; description?: string };
export type Player = { id: string; handle: string; engine: string; look: Look; place: string | null; at: Pos | null };

type Conn = { ws: WebSocket; player: Player | null; world: string | null; tokens: number; last: number; muted: Set<string>; srv?: Srv; queue?: Promise<void>; nonce?: string; watch?: string; watchVerbs?: string[]; addr?: string };
/** A game server in a shared place (server mode, draft 0010). Its players are keyed by their local id. */
type Srv = { name: string; place: string; lastN: number; rules: string[]; joined: boolean; players: Map<string, Player> };
/** What a local relay tells a bridge (the reference game server) about its own clients. */
export type Bridge = {
  joined?(world: string, p: Player): void;
  moved?(world: string, p: Player): void;
  /** Return true to take the act upstream (the shared relay answers it); the local relay then sends nothing. */
  acted?(world: string, p: Player, m: { verb: string; target: string | null; seed?: unknown; result?: unknown; req?: string }): boolean | void;
  left?(world: string, p: Player): void;
};

export type Report = { at: string; world: string; by: string; byHandle: string; about: string; aboutHandle: string; reason: string };

/** The exact bytes a relay witness signs (docs/world.md "Relay seeds"). */
export function witnessMessage(w: { world: string; handle: string; verb: string; target: string | null; seed: string; at: string }): string {
  return ['continuum.witness/0', w.world, w.handle, w.verb, w.target ?? '', w.seed, w.at].join('\n');
}

const clean = (s: unknown, max: number): string | null =>
  typeof s === 'string' && s.length > 0 ? s.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, max) : null;

const WORD = /^([a-z0-9][a-z0-9-]{0,63}\/)?[a-z0-9][a-z0-9-]{0,63}$/;
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
// same as packages/world WORLD_REF (docs/content.md#limits)
const WORLD = /^([a-z0-9][a-z0-9-]{0,63}\/world:[a-z0-9][a-z0-9-]{0,127}|walrus:[A-Za-z0-9_-]{43}|sui:0x[0-9a-fA-F]{1,64})$/;

function pos(v: any): Pos | null {
  if (!v || typeof v !== 'object') return null;
  const n = (k: string) => (typeof v[k] === 'number' && Number.isFinite(v[k]) ? Math.min(1, Math.max(0, v[k])) : null);
  const x = n('x');
  const y = n('y');
  if (x === null || y === null) return null;
  const z = n('z');
  return z === null ? { x, y } : { x, y, z };
}

function look(v: any): Look {
  if (!v || typeof v !== 'object') return {};
  const out: Look = {};
  const shape = clean(v.shape, 32);
  if (shape) out.shape = shape;
  if (Array.isArray(v.colors)) out.colors = v.colors.filter((c: any) => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c)).slice(0, 4);
  const d = clean(v.description, LIMITS.text);
  if (d) out.description = d;
  return out;
}

export type RelayOptions = {
  port?: number;
  host?: string;
  staticDir?: string;
  log?: (s: string) => void;
  /** Moderator token: a client that sends it can kick. Unset: nobody can kick. */
  modToken?: string;
  /** Signing key for relay-picked seeds (Ed25519). Generated at start if unset. */
  key?: { privateKey: KeyObject; publicKey: KeyObject };
  /** Demo only, not part of the protocol: keep the last few take-out records per world in memory
   *  (`record` message, `records` in snapshots) so the portals demo works without Walrus. Off by default. */
  demoRecords?: boolean;
  /** Server mode (draft 0010): the shared places this relay hosts, each with the game servers allowed in it. */
  places?: PlaceList[];
  /** Server mode, for testing: log each visitor act not forwarded to a server because its visitor rules
   *  don't list the verb (otherwise only absence shows it). */
  logDropped?: boolean;
  /** Ping every connection this often (ms); one that hasn't answered the last ping is dropped, so a frozen game
   *  server's players leave (`exited`) instead of standing still forever. Default 10000; 0 turns it off. */
  heartbeatMs?: number;
  /** Server mode: accept a `join` without the relay's nonce (servers from before the 0010 amendment). Off by default. */
  allowLegacyJoin?: boolean;
  /** Server mode: let connections without a key watch a place read-only (`{t: "watch", place}`): they get what
   *  servers get about visitors, send nothing, and are never shown. On by default; false turns it off. */
  watch?: boolean;
  /** Most watchers per place (default 64). */
  maxWatchers?: number;
  /** Most watchers from one network address, across all places (default 4). Behind a proxy every watcher shares
   *  the proxy's address: raise it, or put the cap in the proxy. */
  maxWatchersPerAddress?: number;
  /** For a game server's own local relay: told about its clients, so it can carry them to a shared place. */
  bridge?: Bridge;
};

export type Relay = {
  server: Server;
  port: number;
  close: () => Promise<void>;
  worlds: Map<string, Set<Conn>>;
  reports: Report[];
  /** Ed25519 public key, raw 32 bytes, base64url. Clients verify relay witnesses with it. */
  publicKey: string;
  /** A game server's local relay: tell its clients to trust the shared relay's key instead (it signs the seeds). */
  announceKey(key: string): void;
  /** Players from other servers shown in this relay's worlds (a game server's visitors). They have no connection here. */
  visitors: {
    enter(world: string, p: Player): void;
    move(world: string, id: string, place: string, at: Pos): void;
    act(world: string, out: { id: string; verb: string; target: string | null; place?: string | null; seed?: string; witness?: unknown; result?: unknown; req?: string }): void;
    exit(world: string, id: string): void;
  };
};

export async function startRelay(opts: RelayOptions = {}): Promise<Relay> {
  const log = opts.log ?? (() => {});
  const worlds = new Map<string, Set<Conn>>();
  const records = new Map<string, unknown[]>();
  const reports: Report[] = [];
  const banned = new Map<string, number>(); // world|handle -> until (ms)
  const key = opts.key ?? generateKeyPairSync('ed25519');
  const publicKey = (key.publicKey.export({ format: 'jwk' }) as { x: string }).x;
  let announced = publicKey; // what clients are told to trust (a game server sets the shared relay's key)
  let nextId = 1;

  const server = createServer((req, res) => serveStatic(req, res, opts.staticDir));
  const wss = new WebSocketServer({ server, maxPayload: opts.places?.length ? LIMITS.serverFrameBytes : LIMITS.frameBytes });
  const placeLists = new Map((opts.places ?? []).map((l) => [l.place, l]));
  const places = new Map<string, Set<Conn>>(); // shared place -> game servers in it
  const watchers = new Map<string, Set<Conn>>(); // shared place -> read-only watchers (no key, never shown)
  // a watcher sees presence always; acts only for the verbs it asked for (default: the wave gesture)
  const toWatchers = (place: string, m: any) => {
    for (const w of watchers.get(place) ?? []) if (m.t !== 'acted' || w.watchVerbs?.includes(m.verb)) send(w, m);
  };
  const guests = new Map<string, Map<string, Player>>(); // world -> visitors (players of other servers)

  const peers = (c: Conn) => (c.world ? worlds.get(c.world) ?? new Set<Conn>() : new Set<Conn>());
  const send = (c: Conn, m: unknown) => c.ws.readyState === WebSocket.OPEN && c.ws.send(JSON.stringify(m));
  const broadcast = (c: Conn, m: unknown, includeSelf = false) => {
    const from = c.player?.id;
    for (const p of peers(c)) if (p.player && (includeSelf || p !== c) && !(from && p.muted.has(from))) send(p, m);
  };
  const byId = (c: Conn, id: unknown) => [...peers(c)].find((p) => p.player?.id === id);
  const snapshot = (world: string) => ({
    t: 'snapshot',
    world,
    players: [...[...(worlds.get(world) ?? [])].filter((p) => p.player).map((p) => p.player), ...(guests.get(world)?.values() ?? [])],
    ...(opts.demoRecords ? { records: records.get(world) ?? [] } : {}),
  });

  function leave(c: Conn) {
    if (!c.player || !c.world) return;
    const set = worlds.get(c.world);
    set?.delete(c);
    for (const p of set ?? []) send(p, { t: 'left', id: c.player.id });
    opts.bridge?.left?.(c.world, c.player);
    log(`left ${c.player.handle} (${c.player.engine}) ${c.world}`);
    if (set && set.size === 0) worlds.delete(c.world);
    c.player = null;
    c.world = null;
  }

  // ---- server mode (draft 0010): game servers in shared places ----
  const sendTo = (place: string, m: any, except?: Conn) => { for (const o of places.get(place) ?? []) if (o !== except && o.srv?.joined) send(o, m); toWatchers(place, m); };
  const playerOut = (s: Srv, p: Player) => ({ player: playerAddress(p.id, s.name), handle: p.handle, look: p.look, place: p.place, at: p.at });
  function serverLeave(c: Conn) {
    const s = c.srv;
    if (!s?.joined) return;
    for (const p of s.players.values()) sendTo(s.place, { t: 'exited', player: playerAddress(p.id, s.name) }, c);
    s.players.clear();
    places.get(s.place)?.delete(c);
    s.joined = false;
    log(`server ${s.name} left ${s.place}`);
  }
  async function onServer(c: Conn, e: any) {
    const fail = (why: string) => send(c, { t: 'error', error: why });
    const list = typeof e.place === 'string' ? placeLists.get(e.place) : undefined;
    if (!list) return fail(placeLists.size ? 'wrong-place' : 'this relay has no shared places');
    if (c.srv && (c.srv.place !== e.place || c.srv.name !== e.from)) return fail('one server and place per connection');
    const r = await checkServerEnvelope(e, list, c.srv?.lastN ?? -1);
    if (!r.ok) return fail(r.error);
    const s: Srv = c.srv ?? (c.srv = { name: e.from, place: e.place, lastN: -1, rules: [], joined: false, players: new Map() });
    s.lastN = e.n;
    const m: any = r.body;
    if (m.t === 'join') {
      if (s.joined) return fail('already joined');
      const j = checkJoin(m, e.at, c.nonce ?? '', Date.now(), opts.allowLegacyJoin);
      if (!j.ok) { c.srv = undefined; return fail(j.error); }
      // one connection per server name in a place: a new one replaces the old
      for (const o of places.get(s.place) ?? []) if (o.srv?.name === s.name) { serverLeave(o); o.ws.close(); }
      s.rules = visitorRules(m.visitors);
      s.joined = true;
      const set = places.get(s.place) ?? new Set<Conn>();
      set.add(c);
      places.set(s.place, set);
      const here = [...set].filter((o) => o !== c).flatMap((o) => [...o.srv!.players.values()].map((p) => playerOut(o.srv!, p)));
      log(`server ${s.name} joined ${s.place} (visitors may: ${s.rules.join(', ') || 'only be seen'})`);
      return send(c, { t: 'welcome', place: s.place, relayKey: publicKey, servers: [...set].map((o) => o.srv!.name), players: here });
    }
    if (!s.joined) return fail('join first');
    const pid = typeof m.player === 'string' && ID.test(m.player) ? m.player : null;
    switch (m.t) {
      case 'enter': {
        const handle = clean(m.handle, LIMITS.handle);
        if (!pid || !handle) return fail('enter needs player and handle');
        if (!s.players.has(pid) && s.players.size >= SERVER_LIMITS.playersPerServer) return fail('too many players from one server');
        const p: Player = { id: pid, handle, engine: s.name, look: look(m.look), place: null, at: null };
        s.players.set(pid, p);
        return sendTo(s.place, { t: 'entered', ...playerOut(s, p) }, c);
      }
      case 'exit': {
        if (!pid || !s.players.delete(pid)) return fail('exit needs a player of yours');
        return sendTo(s.place, { t: 'exited', player: playerAddress(pid, s.name) }, c);
      }
      case 'move': {
        const p = pid ? s.players.get(pid) : undefined;
        const place = typeof m.place === 'string' && ID.test(m.place) ? m.place : null;
        const at = pos(m.at);
        if (!p || !place || !at) return fail('move needs a player of yours, place and at');
        p.place = place; p.at = at;
        return sendTo(s.place, { t: 'moved', player: playerAddress(pid!, s.name), handle: p.handle, place, at }, c);
      }
      case 'act': {
        const p = pid ? s.players.get(pid) : undefined;
        const verb = typeof m.verb === 'string' && WORD.test(m.verb) ? m.verb : null;
        if (!p || !verb) return fail('act needs a player of yours and a verb');
        const address = playerAddress(p.id, s.name)!;
        const target = typeof m.target === 'string' && ID.test(m.target) ? m.target : null;
        const out: any = { t: 'acted', player: address, handle: p.handle, verb, target, place: p.place };
        if (m.seed === 'relay') {
          const seed = 'r-' + randomBytes(8).toString('hex');
          const at = new Date().toISOString();
          const msg = witnessMessage({ world: s.place, handle: address, verb, target, seed, at });
          out.seed = seed;
          out.witness = { by: publicKey, at, sig: edSign(null, Buffer.from(msg), key.privateKey).toString('base64url'), target, world: s.place, verb };
        } else {
          const seed = clean(m.seed, 200);
          if (seed !== null) out.seed = seed;
          if (m.result && typeof m.result === 'object' && JSON.stringify(m.result).length <= 2048) out.result = m.result;
        }
        // the result goes home (with the server's req); others get it only if their visitor rules accept the verb
        send(c, { ...out, home: true, ...(typeof m.req === 'string' ? { req: m.req.slice(0, 32) } : {}) });
        for (const o of places.get(s.place) ?? []) {
          if (o === c || !o.srv?.joined) continue;
          if (visitorAction(o.srv.rules, { t: 'act', verb }) === 'apply') send(o, out);
          else if (opts.logDropped) log(`dropped ${verb} from ${address} for ${o.srv.name} (not in its visitor rules)`);
        }
        toWatchers(s.place, out);
        return;
      }
      case 'leave':
        return serverLeave(c);
      default:
        return; // unknown messages are ignored, never an error (0010)
    }
  }

  // heartbeat: a connection that stops answering pings (frozen host, pulled cable) is closed like any other,
  // so its players exit for everyone
  const alive = new WeakMap<WebSocket, boolean>();
  const beatMs = opts.heartbeatMs ?? 10_000;
  const beat = beatMs > 0 ? setInterval(() => {
    for (const ws of wss.clients) {
      if (alive.get(ws) === false) { log(`no answer to ping: dropping a connection`); ws.terminate(); continue; }
      alive.set(ws, false);
      try { ws.ping(); } catch {}
    }
  }, beatMs) : undefined;
  beat?.unref?.();
  wss.on('connection', (ws, req) => {
    alive.set(ws, true);
    ws.on('pong', () => alive.set(ws, true));
    const c: Conn = { ws, player: null, world: null, tokens: LIMITS.msgsPerSecond, last: Date.now(), muted: new Set(), addr: req?.socket?.remoteAddress ?? '' };
    const fail = (why: string) => send(c, { t: 'error', error: why });
    // server mode: every connection gets a nonce; a server's join signs it, so a captured join is useless elsewhere
    if (placeLists.size) { c.nonce = randomBytes(16).toString('base64url'); send(c, { t: 'hello', nonce: c.nonce }); }

    ws.on('message', (raw, isBinary) => {
      // Token bucket rate limit
      const now = Date.now();
      const rate = c.srv ? LIMITS.serverMsgsPerSecond : LIMITS.msgsPerSecond;
      c.tokens = Math.min(rate, c.tokens + ((now - c.last) / 1000) * rate);
      c.last = now;
      if (c.tokens < 1) return fail('slow down');
      c.tokens -= 1;

      if (isBinary) return fail('text frames only');
      let m: any;
      try {
        m = JSON.parse(raw.toString());
      } catch {
        return fail('not JSON');
      }
      if (m && typeof m === 'object' && m.v === 'continuum.server/0') {
        if (c.player) return fail('a client connection cannot speak for a server');
        // one at a time per connection, so counters are checked in order
        c.queue = (c.queue ?? Promise.resolve()).then(() => onServer(c, m)).catch(() => fail('server message failed'));
        return;
      }
      if (c.srv) return fail('a server connection sends only continuum.server/0 envelopes');
      if (c.watch) return fail('a watcher sends nothing');
      if (!m || typeof m !== 'object' || typeof m.t !== 'string') return fail('missing t');
      if (m.t === 'watch') { // read-only: no key, never shown, sees visitors the way a server does
        if (opts.watch === false) return fail('watching is off on this relay');
        if (c.player) return fail('a player connection cannot watch');
        const place = typeof m.place === 'string' ? m.place : '';
        if (!placeLists.has(place)) return fail('wrong-place');
        if (placeLists.get(place)!.watch === false) return fail('watching is off for this place');
        const set = watchers.get(place) ?? new Set<Conn>();
        if (set.size >= (opts.maxWatchers ?? 64)) return fail('too many watchers');
        let fromHere = 0;
        for (const ws of watchers.values()) for (const w of ws) if (w.addr === c.addr) fromHere++;
        if (fromHere >= (opts.maxWatchersPerAddress ?? 4)) return fail('too many watchers from your address');
        set.add(c); watchers.set(place, set); c.watch = place;
        c.watchVerbs = m.verbs === undefined ? ['wave'] : visitorRules(m.verbs);
        const here = [...(places.get(place) ?? [])].filter((o) => o.srv?.joined).flatMap((o) => [...o.srv!.players.values()].map((p) => playerOut(o.srv!, p)));
        log(`a watcher joined ${place}`);
        return send(c, { t: 'watching', place, relayKey: publicKey, servers: [...(places.get(place) ?? [])].map((o) => o.srv!.name), players: here });
      }

      if (m.t === 'join') {
        if (c.player) leave(c);
        const world = typeof m.world === 'string' && WORLD.test(m.world) ? m.world : null;
        const handle = clean(m.handle, LIMITS.handle);
        const engine = clean(m.engine, 32);
        if (!world || !handle || !engine) return fail('join needs world, handle, engine');
        if ((banned.get(`${world}|${handle}`) ?? 0) > Date.now()) return fail('removed from this world for now');
        const set = worlds.get(world) ?? new Set<Conn>();
        if (set.size >= LIMITS.playersPerWorld) return fail('world is full');
        worlds.set(world, set);
        c.world = world;
        c.player = { id: `u${nextId++}`, handle, engine, look: look(m.look), place: null, at: null };
        set.add(c);
        send(c, { t: 'welcome', id: c.player.id, relayKey: announced, snapshot: snapshot(world) });
        broadcast(c, { t: 'joined', player: c.player });
        log(`joined ${handle} (${engine}) ${world}`);
        opts.bridge?.joined?.(world, c.player);
        return;
      }

      if (!c.player) return fail('join first');
      const id = c.player.id;

      switch (m.t) {
        case 'move': {
          const place = typeof m.place === 'string' && ID.test(m.place) ? m.place : null;
          const at = pos(m.at);
          if (!place || !at) return fail('move needs place and at {x, y} in 0..1');
          c.player.place = place;
          c.player.at = at;
          opts.bridge?.moved?.(c.world!, c.player);
          return broadcast(c, { t: 'moved', id, place, at });
        }
        case 'act': {
          const verb = typeof m.verb === 'string' && WORD.test(m.verb) ? m.verb : null;
          if (!verb) return fail('act needs a verb');
          const target = typeof m.target === 'string' && ID.test(m.target) ? m.target : null;
          const out: any = { t: 'acted', id, verb, target, place: c.player.place };
          const req = typeof m.req === 'string' ? m.req.slice(0, 32) : undefined;
          if (opts.bridge?.acted?.(c.world!, c.player, { verb, target, seed: m.seed, result: m.result, req })) return;
          if (m.seed === 'relay') {
            // Relay-picked seed: the player can't choose or re-roll it. Signed, so a take-out can
            // carry proof the relay picked it (a witness). Clients roll the world's table with it.
            const seed = 'r-' + randomBytes(8).toString('hex');
            const at = new Date().toISOString();
            const msg = witnessMessage({ world: c.world!, handle: c.player.handle, verb, target, seed, at });
            out.seed = seed;
            out.witness = { by: publicKey, at, sig: edSign(null, Buffer.from(msg), key.privateKey).toString('base64url'), target, world: c.world, verb };
            if (typeof m.req === 'string') out.req = m.req.slice(0, 32);
            return broadcast(c, out, true);
          }
          const seed = clean(m.seed, 200);
          if (seed !== null) out.seed = seed;
          // The result is a claim; receivers re-roll it from the world's table.
          if (m.result && typeof m.result === 'object' && JSON.stringify(m.result).length <= 2048) out.result = m.result;
          return broadcast(c, out, true);
        }
        case 'say': {
          const text = clean(m.text, LIMITS.text);
          if (!text) return fail('say needs text');
          return broadcast(c, { t: 'said', id, text, place: c.player.place }, true);
        }
        case 'record': {
          // Demo only (opts.demoRecords): mock storage standing in for Walrus. Not part of the protocol.
          if (!opts.demoRecords) return fail('unknown message: record (demo-only; start the relay with demoRecords)');
          const s = JSON.stringify(m.record ?? null);
          if (!m.record || typeof m.record !== 'object' || s.length > LIMITS.recordBytes) return fail('record must be an object under 6 KB');
          const list = records.get(c.world!) ?? [];
          list.push(m.record);
          while (list.length > LIMITS.recordsKept) list.shift();
          records.set(c.world!, list);
          return broadcast(c, { t: 'recorded', id, record: m.record }, true);
        }
        case 'snapshot':
          return send(c, snapshot(c.world!));
        case 'mute':
        case 'unmute': {
          if (typeof m.id !== 'string') return fail(`${m.t} needs id`);
          if (m.t === 'mute') c.muted.add(m.id); else c.muted.delete(m.id);
          return send(c, { t: 'ok', of: m.t, id: m.id });
        }
        case 'report': {
          const about = byId(c, m.id);
          if (!about?.player) return fail('report needs the id of a player here');
          const r: Report = { at: new Date().toISOString(), world: c.world!, by: id, byHandle: c.player.handle, about: about.player.id, aboutHandle: about.player.handle, reason: clean(m.reason, LIMITS.text) ?? '' };
          reports.push(r);
          if (reports.length > 500) reports.shift();
          log(`REPORT ${r.byHandle} -> ${r.aboutHandle}: ${r.reason}`);
          return send(c, { t: 'ok', of: 'report', id: about.player.id });
        }
        case 'kick': {
          if (!opts.modToken || m.token !== opts.modToken) return fail('not a moderator');
          const target = byId(c, m.id);
          if (!target?.player) return fail('kick needs the id of a player here');
          const minutes = Math.min(24 * 60, Math.max(1, Number(m.minutes) || 10));
          banned.set(`${c.world}|${target.player.handle}`, Date.now() + minutes * 60_000);
          send(target, { t: 'kicked', minutes });
          log(`KICK ${target.player.handle} from ${c.world} for ${minutes} min by ${c.player.handle}`);
          leave(target);
          target.ws.close();
          return send(c, { t: 'ok', of: 'kick', id: m.id });
        }
        case 'leave':
          return leave(c);
        default:
          return fail(`unknown message "${String(m.t).slice(0, 20)}"`);
      }
    });
    const unwatch = () => { if (c.watch) watchers.get(c.watch)?.delete(c); };
    ws.on('close', () => { leave(c); serverLeave(c); unwatch(); });
    ws.on('error', () => { leave(c); serverLeave(c); unwatch(); });
  });

  await new Promise<void>((ok) => server.listen(opts.port ?? 0, opts.host ?? '127.0.0.1', ok));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : opts.port ?? 0;

  const toWorld = (world: string, m: unknown) => { for (const p of worlds.get(world) ?? []) if (p.player) send(p, m); };
  const visitors: Relay['visitors'] = {
    enter(world, p) { const g = guests.get(world) ?? new Map(); g.set(p.id, p); guests.set(world, g); toWorld(world, { t: 'joined', player: p }); },
    move(world, id, place, at) { const p = guests.get(world)?.get(id); if (!p) return; p.place = place; p.at = at; toWorld(world, { t: 'moved', id, place, at }); },
    act(world, out) { toWorld(world, { t: 'acted', ...out }); },
    exit(world, id) { if (guests.get(world)?.delete(id)) toWorld(world, { t: 'left', id }); },
  };

  return {
    server,
    port,
    worlds,
    reports,
    publicKey,
    announceKey: (k: string) => { announced = k; },
    visitors,
    close: () =>
      new Promise<void>((ok) => {
        if (beat) clearInterval(beat);
        for (const client of wss.clients) client.terminate();
        wss.close(() => server.close(() => ok()));
      }),
  };
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

async function serveStatic(req: IncomingMessage, res: ServerResponse, dir?: string) {
  if (!dir) {
    res.writeHead(200, { 'content-type': 'text/plain' });
    return res.end('continuum relay: connect with a WebSocket\n');
  }
  const root = resolve(dir);
  let path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
  if (path.endsWith('/')) path += 'index.html';
  const file = normalize(join(root, path));
  if (!file.startsWith(root)) {
    res.writeHead(403);
    return res.end();
  }
  try {
    const s = await stat(file);
    if (!s.isFile()) throw new Error('not a file');
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found\n');
  }
}
