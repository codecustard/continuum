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

export const LIMITS = {
  frameBytes: 8 * 1024,
  text: 280,
  handle: 32,
  msgsPerSecond: 30,
  playersPerWorld: 64,
  recordsKept: 50,
  recordBytes: 6 * 1024,
};

export type Pos = { x: number; y: number; z?: number };
export type Look = { shape?: string; colors?: string[]; description?: string };
export type Player = { id: string; handle: string; engine: string; look: Look; place: string | null; at: Pos | null };

type Conn = { ws: WebSocket; player: Player | null; world: string | null; tokens: number; last: number; muted: Set<string> };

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
};

export type Relay = {
  server: Server;
  port: number;
  close: () => Promise<void>;
  worlds: Map<string, Set<Conn>>;
  reports: Report[];
  /** Ed25519 public key, raw 32 bytes, base64url. Clients verify relay witnesses with it. */
  publicKey: string;
};

export async function startRelay(opts: RelayOptions = {}): Promise<Relay> {
  const log = opts.log ?? (() => {});
  const worlds = new Map<string, Set<Conn>>();
  const records = new Map<string, unknown[]>();
  const reports: Report[] = [];
  const banned = new Map<string, number>(); // world|handle -> until (ms)
  const key = opts.key ?? generateKeyPairSync('ed25519');
  const publicKey = (key.publicKey.export({ format: 'jwk' }) as { x: string }).x;
  let nextId = 1;

  const server = createServer((req, res) => serveStatic(req, res, opts.staticDir));
  const wss = new WebSocketServer({ server, maxPayload: LIMITS.frameBytes });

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
    players: [...(worlds.get(world) ?? [])].filter((p) => p.player).map((p) => p.player),
    ...(opts.demoRecords ? { records: records.get(world) ?? [] } : {}),
  });

  function leave(c: Conn) {
    if (!c.player || !c.world) return;
    const set = worlds.get(c.world);
    set?.delete(c);
    for (const p of set ?? []) send(p, { t: 'left', id: c.player.id });
    log(`left ${c.player.handle} (${c.player.engine}) ${c.world}`);
    if (set && set.size === 0) worlds.delete(c.world);
    c.player = null;
    c.world = null;
  }

  wss.on('connection', (ws) => {
    const c: Conn = { ws, player: null, world: null, tokens: LIMITS.msgsPerSecond, last: Date.now(), muted: new Set() };
    const fail = (why: string) => send(c, { t: 'error', error: why });

    ws.on('message', (raw, isBinary) => {
      // Token bucket rate limit
      const now = Date.now();
      c.tokens = Math.min(LIMITS.msgsPerSecond, c.tokens + ((now - c.last) / 1000) * LIMITS.msgsPerSecond);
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
      if (!m || typeof m !== 'object' || typeof m.t !== 'string') return fail('missing t');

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
        send(c, { t: 'welcome', id: c.player.id, relayKey: publicKey, snapshot: snapshot(world) });
        broadcast(c, { t: 'joined', player: c.player });
        log(`joined ${handle} (${engine}) ${world}`);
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
          return broadcast(c, { t: 'moved', id, place, at });
        }
        case 'act': {
          const verb = typeof m.verb === 'string' && WORD.test(m.verb) ? m.verb : null;
          if (!verb) return fail('act needs a verb');
          const target = typeof m.target === 'string' && ID.test(m.target) ? m.target : null;
          const out: any = { t: 'acted', id, verb, target, place: c.player.place };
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
    ws.on('close', () => leave(c));
    ws.on('error', () => leave(c));
  });

  await new Promise<void>((ok) => server.listen(opts.port ?? 0, opts.host ?? '127.0.0.1', ok));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : opts.port ?? 0;

  return {
    server,
    port,
    worlds,
    reports,
    publicKey,
    close: () =>
      new Promise<void>((ok) => {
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
