// Server mode for the relay (proposal 0010, draft): game servers, not players' clients, meet in a shared place.
// Each server speaks for its own players, signs what it sends, and says which verbs it accepts from visitors.
// These are the pure rules both a relay and a game server apply; packages/relay uses them.

/** A shared place's list of the game servers allowed in it (continuum.place/0). `watch: false`: nobody may watch it. */
export type PlaceList = { schema: 'continuum.place/0'; place: string; servers: { name: string; key: string }[]; watch?: boolean };

/** What a server sends: a signed envelope around one message (`body`, JSON text). */
export type ServerEnvelope = { v: 'continuum.server/0'; place: string; from: string; n: number; at: string; body: string; sig?: string };

export type EnvelopeCheck =
  | { ok: true; body: { t: string; [k: string]: unknown } }
  | { ok: false; error: 'malformed' | 'unsigned' | 'wrong-place' | 'unknown-server' | 'bad-signature' | 'replay' | 'bad-body' };

export const SERVER_LIMITS = { bodyBytes: 8 * 1024, playersPerServer: 64, visitorVerbs: 32 };

const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
const VERB = /^([a-z0-9][a-z0-9-]{0,63}\/)?[a-z0-9][a-z0-9-]{0,63}$/;
const RFC3339 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;

/** The exact text a server signs: these lines joined by "\n", the body last, as sent. */
export function serverMessage(e: { place: string; from: string; n: number; at: string; body: string }): string {
  return ['continuum.server/0', e.place, e.from, String(e.n), e.at, e.body].join('\n');
}

const b64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

/**
 * Checks one envelope, in this order: shape (malformed), signature present (unsigned), place (wrong-place),
 * sender listed by the place (unknown-server), signature (bad-signature), counter above the last one seen from
 * that server (replay), body is a JSON object with a string `t` (bad-body). The first failure is the answer.
 */
export async function checkServerEnvelope(e: any, list: PlaceList, lastN = -1): Promise<EnvelopeCheck> {
  if (!e || typeof e !== 'object' || e.v !== 'continuum.server/0' || typeof e.place !== 'string' || typeof e.from !== 'string'
    || !NAME.test(e.from) || !Number.isSafeInteger(e.n) || e.n < 0 || typeof e.at !== 'string' || !RFC3339.test(e.at) || typeof e.body !== 'string'
    || new TextEncoder().encode(e.body).length > SERVER_LIMITS.bodyBytes) return { ok: false, error: 'malformed' };
  if (typeof e.sig !== 'string' || !e.sig) return { ok: false, error: 'unsigned' };
  if (e.place !== list.place) return { ok: false, error: 'wrong-place' };
  const server = list.servers.find((s) => s.name === e.from);
  if (!server) return { ok: false, error: 'unknown-server' };
  try {
    const key = await crypto.subtle.importKey('raw', b64url(server.key), { name: 'Ed25519' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'Ed25519' }, key, b64url(e.sig), new TextEncoder().encode(serverMessage(e)));
    if (!ok) return { ok: false, error: 'bad-signature' };
  } catch { return { ok: false, error: 'bad-signature' }; }
  if (e.n <= lastN) return { ok: false, error: 'replay' };
  let body: any;
  try { body = JSON.parse(e.body); } catch { return { ok: false, error: 'bad-body' }; }
  if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.t !== 'string') return { ok: false, error: 'bad-body' };
  return { ok: true, body };
}

/** A player's address in a shared place: their id on their home server, then "@", then the server's name. */
export function playerAddress(id: string, server: string): string | null {
  return NAME.test(id) && NAME.test(server) ? `${id}@${server}` : null;
}

/** The home server of an address ("pip@birdpals" → "birdpals"), or null if it isn't one. */
export function homeServer(address: string): string | null {
  const m = /^([a-z0-9][a-z0-9-]{0,63})@([a-z0-9][a-z0-9-]{0,63})$/.exec(address);
  return m ? m[2] : null;
}

/**
 * What a server does with a visitor's message, by its own visitor rules (the verbs it said it accepts).
 * Presence (enter, exit, move) always applies, so visitors can be seen; an `act` applies only if its verb is listed;
 * anything else is ignored, never an error.
 */
export function visitorAction(rules: string[], msg: { t: string; verb?: unknown }): 'apply' | 'ignore' {
  if (msg.t === 'enter' || msg.t === 'exit' || msg.t === 'move') return 'apply';
  if (msg.t === 'act' && typeof msg.verb === 'string' && VERB.test(msg.verb)) return rules.includes(msg.verb) ? 'apply' : 'ignore';
  return 'ignore';
}

/** A server's visitor rules as it declared them: valid verbs only, at most SERVER_LIMITS.visitorVerbs. */
export function visitorRules(v: unknown): string[] {
  return Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && VERB.test(x)))].slice(0, SERVER_LIMITS.visitorVerbs) : [];
}

/** A `join` is fresh only for the connection it was made for (0010 amendment, Dec 11): the relay sends
 *  `{t: "hello", nonce}` on connect; the join body carries that `nonce`, and the envelope's `at` is within
 *  JOIN_WINDOW_S of the relay's clock. A captured join replayed on a new socket has the wrong nonce. */
export const JOIN_WINDOW_S = 60;

/** The join body a server signs: its visitor verbs, and the relay's nonce for this connection. */
export function joinBody(visitors: string[], nonce?: string): { t: 'join'; visitors: string[]; nonce?: string } {
  return nonce ? { t: 'join', visitors, nonce } : { t: 'join', visitors };
}

/** Is this join for this connection, now? `legacy` accepts a join with no nonce (old servers; off by default). */
export function checkJoin(body: any, at: string, nonce: string, nowMs: number, legacy = false): { ok: true } | { ok: false; error: 'stale-join' } {
  if (body?.nonce === undefined && legacy) return { ok: true };
  const t = Date.parse(at);
  if (typeof body?.nonce !== 'string' || body.nonce !== nonce || !Number.isFinite(t) || Math.abs(nowMs - t) > JOIN_WINDOW_S * 1000) return { ok: false, error: 'stale-join' };
  return { ok: true };
}

/**
 * Can this game step through a door's link, or should it draw a sign? True only if the link is well formed
 * (`world` and `door` strings) and the game declared it can open that world: `opens` lists exact world refs,
 * `<game>/*` (any world of that game), `walrus:*`, `sui:*`, or `*`. Nothing declared: false, draw a sign.
 */
export function canTravel(link: unknown, opens: readonly string[] = []): boolean {
  const l = link as { world?: unknown; door?: unknown } | null;
  if (!l || typeof l !== 'object' || typeof l.world !== 'string' || typeof l.door !== 'string' || !l.world || !l.door) return false;
  const w = l.world;
  const game = /^([a-z0-9][a-z0-9-]{0,63})\/world:/.exec(w)?.[1];
  const scheme = /^(walrus|sui):/.exec(w)?.[1];
  return opens.some((o) => o === '*' || o === w || (game !== undefined && o === `${game}/*`) || (scheme !== undefined && o === `${scheme}:*`));
}

/** Where to show a visitor that entered before its first move (`place` null): never invisible. The first unlinked
 *  door in the world's start place, else the first unlinked door, else the start place's middle-front (0.5, 0.9). */
export function spawnSpot(world: any): { place: string; at: { x: number; y: number } } | null {
  const b = world?.body;
  if (!b || typeof b.start !== 'string') return null;
  const doors: any[] = Array.isArray(b.doors) ? b.doors.filter((d: any) => d && typeof d.place === 'string' && !d.link) : [];
  const d = doors.find((x) => x.place === b.start) ?? doors[0];
  const ok = (a: any) => a && typeof a.x === 'number' && typeof a.y === 'number';
  return d ? { place: d.place, at: ok(d.at) ? { x: d.at.x, y: d.at.y } : { x: 0.5, y: 0.9 } } : { place: b.start, at: { x: 0.5, y: 0.9 } };
}
