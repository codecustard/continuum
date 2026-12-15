// Link portals: walk into one and your browser goes to another game's URL with a few query parameters.
// No relay, no server. Reads the Vibe Jam portal parameters unchanged and adds one Continuum parameter, `carry`
// (a record ref the receiver fetches and checks). docs/link-portals.md. Plain ESM; the only import is the reference.
import { refRequest, suiBlob, recordAnswer, checkAnyRecord, SAFE_REF, LIMITS, type StoreConfig } from '../../world/src/index.ts';

/** Every parameter a link portal reads. Order is the order they're written back. */
export const PORTAL_PARAMS = ['portal', 'ref', 'username', 'color', 'speed', 'avatar_url', 'team', 'hp',
  'speed_x', 'speed_y', 'speed_z', 'rotation_x', 'rotation_y', 'rotation_z', 'carry', 'pass'] as const;

// who sent you (draft 0016): make passes on your server; check them here
export { makePass, verifyPass, NonceCache, manifestUrl, isGameKey, PASS_LIMITS } from '../../world/src/index.ts';

export interface PortalState {
  /** true when the player arrived through a link portal (`portal=true`). */
  portal: boolean;
  /** Where they came from (http or https, no credentials). Spawn a return portal to it. */
  ref?: string;
  username?: string;
  /** `#rrggbb`, or one of COLOR_NAMES. */
  color?: string;
  /** Meters per second, 0 to 100. */
  speed?: number;
  avatar_url?: string;
  team?: string;
  /** 1 to 100. */
  hp?: number;
  speed_x?: number; speed_y?: number; speed_z?: number;
  rotation_x?: number; rotation_y?: number; rotation_z?: number;
  /** A record ref (walrus:, sui:, https://) the player brought. Untrusted until loadCarry() checks it. */
  carry?: string;
  /** A pass signed by the player's home game (draft 0016). Untrusted until verifyPass() checks it. Never sent back. */
  pass?: string;
  /** Other parameters, kept (sanitized) only so they can be sent back on return. Never act on them. */
  extra: Record<string, string>;
}

export const COLOR_NAMES = ['red', 'green', 'blue', 'yellow', 'orange', 'purple', 'pink', 'white', 'black', 'gray', 'grey', 'cyan', 'magenta', 'brown', 'teal', 'gold'];
const CAP = { name: 32, team: 32, url: 512, extraKeys: 16, extraValue: 128 };
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g;

function text(v: string | null, cap: number): string | undefined {
  if (v == null) return undefined;
  const t = v.replace(CONTROL, '').trim().slice(0, cap);
  return t || undefined;
}
function num(v: string | null, lo: number, hi: number): number | undefined {
  if (v == null || v.trim() === '') return undefined;
  const n = Number(v);
  if (!Number.isFinite(n)) return undefined;
  return Math.min(hi, Math.max(lo, n));
}
/** An http(s) URL with no credentials, at most 512 characters; anything else is dropped. */
export function safeUrl(v: string | null | undefined, https = false): string | undefined {
  if (!v || v.length > CAP.url) return undefined;
  let u: URL;
  try { u = new URL(v); } catch { return undefined; }
  if (!(u.protocol === 'https:' || (!https && u.protocol === 'http:'))) return undefined;
  if (u.username || u.password) return undefined;
  return u.href.length > CAP.url ? undefined : u.href;
}
export function safeColor(v: string | null | undefined): string | undefined {
  if (!v) return undefined;
  const c = v.trim().toLowerCase();
  if (COLOR_NAMES.includes(c)) return c;
  const m = /^(?:#|0x)?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(c);
  if (!m) return undefined;
  const h = m[1].length === 3 ? m[1].split('').map((x) => x + x).join('') : m[1];
  return '#' + h;
}
/** A carried ref: walrus:<blob>, sui:0x…, or https://…, safe characters only, optionally pinned `#sha256-<hash>`. */
export function safeCarry(v: string | null | undefined): string | undefined {
  if (!v || v.length > LIMITS.ref || !SAFE_REF.test(v)) return undefined;
  const { ref } = splitPin(v);
  return refRequest(ref).ok ? v : undefined;
}
const PIN = /^(.+)#(sha256-[A-Za-z0-9_-]{43})$/;
function splitPin(v: string): { ref: string; pin: string | null } {
  const m = PIN.exec(v);
  return m ? { ref: m[1], pin: m[2] } : { ref: v, pin: null };
}

/** Read and sanitize link-portal parameters from `location.search` (or any query string / URLSearchParams). */
export function readPortal(search: string | URLSearchParams): PortalState {
  const q = typeof search === 'string' ? new URLSearchParams(search.startsWith('?') ? search.slice(1) : search) : search;
  const g = (k: string) => q.get(k);
  const s: PortalState = { portal: g('portal') === 'true' || g('portal') === '1', extra: {} };
  const set = <K extends keyof PortalState>(k: K, v: PortalState[K] | undefined) => { if (v !== undefined) s[k] = v; };
  set('ref', safeUrl(g('ref')));
  set('username', text(g('username'), CAP.name));
  set('color', safeColor(g('color')));
  set('speed', num(g('speed'), 0, 100));
  set('avatar_url', safeUrl(g('avatar_url'), true));
  set('team', text(g('team'), CAP.team));
  set('hp', num(g('hp'), 1, 100));
  for (const k of ['speed_x', 'speed_y', 'speed_z'] as const) set(k, num(g(k), -100, 100));
  for (const k of ['rotation_x', 'rotation_y', 'rotation_z'] as const) set(k, num(g(k), -Math.PI * 2, Math.PI * 2));
  set('carry', safeCarry(g('carry')));
  { const p = g('pass'); if (p && p.length <= 1024 && /^[A-Za-z0-9_-]+$/.test(p)) s.pass = p; }
  // unknown params ride along (sanitized) so the way back can return them all
  for (const [k, v] of q) {
    if ((PORTAL_PARAMS as readonly string[]).includes(k) || k in s.extra) continue;
    if (Object.keys(s.extra).length >= CAP.extraKeys || !/^[a-z0-9_]{1,32}$/i.test(k)) continue;
    const t = text(v, CAP.extraValue);
    if (t) s.extra[k] = t;
  }
  return s;
}

function params(state: Partial<PortalState>, ref?: string): URLSearchParams {
  const q = new URLSearchParams();
  q.set('portal', 'true');
  if (ref) q.set('ref', ref);
  for (const k of PORTAL_PARAMS) {
    if (k === 'portal' || k === 'ref') continue;
    const v = (state as any)[k];
    if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
  }
  for (const [k, v] of Object.entries(state.extra ?? {})) if (!q.has(k)) q.set(k, v);
  return q;
}
function withParams(base: string, q: URLSearchParams): string {
  const u = new URL(base);
  for (const [k, v] of q) u.searchParams.set(k, v);
  return u.href;
}

/**
 * The way back: the URL the player came from (`state.ref`) with every parameter returned, and `ref` set to
 * this game (`self`) so they can come back again. null when they didn't come through a portal or ref is unsafe.
 */
export function returnUrl(state: PortalState, self?: string): string | null {
  if (!state.portal || !state.ref) return null;
  const target = safeUrl(state.ref);
  if (!target) return null;
  const { pass: _spent, ...rest } = state; // a pass is for one trip
  return withParams(target, params(rest, safeUrl(self)));
}

/** An outgoing link portal: `target` with `portal=true`, `ref=self` and the player's state. */
export function exitUrl(target: string, state: Partial<PortalState> = {}, self?: string): string {
  const t = safeUrl(target);
  if (!t) throw new Error('exitUrl: target must be an http(s) URL');
  const clean = readPortal(params(state));
  return withParams(t, params(clean, safeUrl(self)));
}

export type CarryResult =
  | { ok: true; ref: string; record: any; credit: { author: string; license: string | null; credit: { name: string; role?: string; link?: string }[] }; warnings: string[] }
  | { ok: false; ref: string | null; error: string };

type Fetch = (url: string, init?: any) => Promise<{ ok: boolean; status: number; arrayBuffer(): Promise<ArrayBuffer> }>;

async function sha256(bytes: Uint8Array): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  let s = ''; for (const b of d) s += String.fromCharCode(b);
  return 'sha256-' + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Fetch the carried record through the reference fetch path, check it, and return it with its credit.
 * Never trusts the URL alone: a ref that isn't fetchable, an answer over the size cap, a pin that doesn't
 * match, or a record that fails validation comes back as { ok: false } (show the player as arriving empty-handed).
 */
export async function loadCarry(carry: string | undefined, opts: { fetch?: Fetch; store?: StoreConfig } = {}): Promise<CarryResult> {
  const f: Fetch = opts.fetch ?? ((u, i) => (globalThis as any).fetch(u, i));
  const safe = safeCarry(carry);
  if (!safe) return { ok: false, ref: carry ?? null, error: 'not a carried ref (walrus:, sui: or https://, safe characters)' };
  const { ref, pin } = splitPin(safe);
  try {
    let req = refRequest(ref, opts.store);
    if (!req.ok) return { ok: false, ref: safe, error: req.error };
    if (req.step === 'content-ref') {
      const r = await f(req.url, { method: req.method, body: req.body, headers: req.headers });
      const b = new Uint8Array(await r.arrayBuffer());
      if (!r.ok) return { ok: false, ref: safe, error: `HTTP ${r.status}` };
      const s = suiBlob(new TextDecoder().decode(b));
      if (!s.ok) return { ok: false, ref: safe, error: s.error };
      req = refRequest(s.ref, opts.store);
      if (!req.ok) return { ok: false, ref: safe, error: req.error };
    }
    const r = await f(req.url, { method: req.method });
    const bytes = new Uint8Array(await r.arrayBuffer());
    const a = recordAnswer(r.status, bytes.length);
    if (!a.ok) return { ok: false, ref: safe, error: a.error };
    if (pin && (await sha256(bytes)) !== pin) return { ok: false, ref: safe, error: 'pin does not match the fetched bytes' };
    let rec: any;
    try { rec = JSON.parse(new TextDecoder().decode(bytes)); } catch { return { ok: false, ref: safe, error: 'not JSON' }; }
    const v = checkAnyRecord(rec);
    if (!v.ok) return { ok: false, ref: safe, error: `not a valid record (${v.errors[0]})` };
    const credit = Array.isArray(rec.origin?.credit) ? rec.origin.credit.filter((c: any) => typeof c?.name === 'string').slice(0, 16) : [];
    return { ok: true, ref: safe, record: rec, credit: { author: String(rec.origin.author), license: rec.license ?? null, credit }, warnings: v.warnings };
  } catch (e) {
    return { ok: false, ref: safe, error: `fetch failed: ${(e as Error).message}` };
  }
}
