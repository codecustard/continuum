// Crossover (draft 0016): who a visitor is, and what they bring back. Each game keeps its own save; only records
// travel. A player is `name@game`, vouched for by that game's key (Ed25519, named in its game manifest as `key`).
//   pass:      a short signed claim a link portal carries (`pass=`): who, from, to, carry, at, exp, nonce.
//   bring-back: a take-out signed by the world's game key (body.derive.signed), next to any relay witness.
// Bad or missing pass = anonymous guest, never an error. A pass proves who sent you, not what you own.
// docs/proposals/0016-crossover.md. WebCrypto only (Node 22+, browsers with Ed25519).

export const PASS = 'continuum.pass/0';
export const PASS_LIMITS = { maxLifetimeS: 120, skewS: 30, param: 1024, nonce: 32 };
const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
const WHO = /^([a-z0-9][a-z0-9-]{0,63})@([a-z0-9][a-z0-9-]{0,63})$/;
const KEY = /^[A-Za-z0-9_-]{43}$/;
const B64 = /^[A-Za-z0-9_-]+$/;
const enc = new TextEncoder(), dec = new TextDecoder();

export const toB64url = (b: Uint8Array) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

/** Is this a game key as a manifest names it (raw Ed25519 public key, base64url, 43 characters)? */
export const isGameKey = (k: unknown): k is string => typeof k === 'string' && KEY.test(k);

export interface Pass { v: typeof PASS; who: string; from: string; to: string; carry?: string; at: number; exp: number; nonce: string }

/** The exact text a game signs for a pass: these lines joined by "\n". */
export function passMessage(p: Omit<Pass, 'v'>): string {
  return [PASS, p.who, p.from, p.to, p.carry ?? '', String(p.at), String(p.exp), p.nonce].join('\n');
}

/** A signing key from the `--keygen` key file ({ seed, key }: raw base64url), or a CryptoKey you already have. */
export async function importGameKey(k: { seed: string; key: string } | CryptoKey): Promise<CryptoKey> {
  if (typeof (k as any).seed !== 'string') return k as CryptoKey;
  const f = k as { seed: string; key: string };
  return crypto.subtle.importKey('jwk', { kty: 'OKP', crv: 'Ed25519', d: f.seed, x: f.key }, { name: 'Ed25519' }, false, ['sign']);
}

/**
 * Make a pass for one trip: the home game (`from`) signs that its player `name` is going to `to`, optionally
 * carrying a record. Returns the `pass` parameter (base64url JSON). Sign on your game's server, not in the page.
 */
export async function makePass(o: { name: string; from: string; to: string; carry?: string; key: { seed: string; key: string } | CryptoKey; now?: number; lifetimeS?: number }): Promise<string> {
  if (!NAME.test(o.name) || !NAME.test(o.from)) throw new Error('makePass: name and from must be lowercase slugs');
  if (typeof o.to !== 'string' || !o.to || o.to.length > 256) throw new Error('makePass: to is a game id or an origin');
  const at = Math.floor((o.now ?? Date.now()) / 1000);
  const exp = at + Math.min(PASS_LIMITS.maxLifetimeS, Math.max(1, o.lifetimeS ?? 60));
  const nonce = toB64url(crypto.getRandomValues(new Uint8Array(16)));
  const p: Pass = { v: PASS, who: `${o.name}@${o.from}`, from: o.from, to: o.to, ...(o.carry ? { carry: o.carry } : {}), at, exp, nonce };
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, await importGameKey(o.key), enc.encode(passMessage(p))));
  return toB64url(enc.encode(JSON.stringify({ ...p, sig: toB64url(sig) })));
}

/** Seen nonces, kept until their pass expires (one pass, one arrival). Small, in memory; a server may share one. */
export class NonceCache {
  private seen = new Map<string, number>();
  private max: number;
  constructor(max = 10_000) { this.max = max; }
  /** true if new (and now remembered); false if seen before and not yet expired. */
  claim(key: string, expS: number, nowS: number): boolean {
    for (const [k, e] of this.seen) if (e < nowS) this.seen.delete(k);
    const e = this.seen.get(key);
    if (e !== undefined && e >= nowS) return false;
    if (this.seen.size >= this.max) this.seen.delete(this.seen.keys().next().value as string);
    this.seen.set(key, expS);
    return true;
  }
}

/** Where a game's manifest lives, from the URL it sent the player from: `<origin>/.well-known/continuum.game.json`. */
export function manifestUrl(ref: string): string | null {
  try { const u = new URL(ref); return u.protocol === 'https:' || u.protocol === 'http:' ? `${u.origin}/.well-known/continuum.game.json` : null; } catch { return null; }
}

export type PassCheck =
  | { ok: true; who: string; from: string; name: string; carry: string | null }
  | { ok: false; reason: 'no-pass' | 'malformed' | 'not-allowed' | 'not-for-us' | 'expired' | 'no-manifest' | 'no-key' | 'bad-signature' | 'replayed' };

/**
 * Check a pass. Anything but { ok: true } means: treat the visitor as an anonymous guest (never an error).
 * `self`: the ids this game answers to (its game id and/or origin). `allow`: games whose passes you accept (your
 * portal list); omit to accept any game whose manifest names a key. `manifestFor(from)`: the sender's manifest
 * (fetch it from `manifestUrl(ref)`, or your own list), null if unknown. Order: malformed, not-allowed, not-for-us,
 * expired, no-manifest, no-key, bad-signature, replayed. The nonce is only spent once the signature checks out.
 */
export async function verifyPass(param: string | null | undefined, o: {
  self: string[]; manifestFor: (from: string) => Promise<any | null>; seen: NonceCache; allow?: string[]; now?: number;
}): Promise<PassCheck> {
  if (!param) return { ok: false, reason: 'no-pass' };
  let p: any;
  try {
    if (param.length > PASS_LIMITS.param || !B64.test(param)) throw 0;
    p = JSON.parse(dec.decode(fromB64url(param)));
  } catch { return { ok: false, reason: 'malformed' }; }
  const m = typeof p?.who === 'string' ? WHO.exec(p.who) : null;
  if (!p || p.v !== PASS || !m || m[2] !== p.from || typeof p.to !== 'string' || !Number.isSafeInteger(p.at) || !Number.isSafeInteger(p.exp)
    || typeof p.nonce !== 'string' || !B64.test(p.nonce) || p.nonce.length > PASS_LIMITS.nonce || typeof p.sig !== 'string' || !B64.test(p.sig)
    || (p.carry !== undefined && (typeof p.carry !== 'string' || !p.carry || p.carry.length > 256))) return { ok: false, reason: 'malformed' };
  if (o.allow && !o.allow.includes(p.from)) return { ok: false, reason: 'not-allowed' };
  if (!o.self.includes(p.to)) return { ok: false, reason: 'not-for-us' };
  const now = Math.floor((o.now ?? Date.now()) / 1000);
  if (p.exp - p.at > PASS_LIMITS.maxLifetimeS || p.exp < now || p.at > now + PASS_LIMITS.skewS) return { ok: false, reason: 'expired' };
  let manifest: any = null;
  try { manifest = await o.manifestFor(p.from); } catch { manifest = null; }
  if (!manifest || manifest.game !== p.from) return { ok: false, reason: 'no-manifest' };
  if (!isGameKey(manifest.key)) return { ok: false, reason: 'no-key' };
  try {
    const key = await crypto.subtle.importKey('raw', fromB64url(manifest.key), { name: 'Ed25519' }, false, ['verify']);
    if (!(await crypto.subtle.verify({ name: 'Ed25519' }, key, fromB64url(p.sig), enc.encode(passMessage(p))))) return { ok: false, reason: 'bad-signature' };
  } catch { return { ok: false, reason: 'bad-signature' }; }
  if (!o.seen.claim(`${p.from}:${p.nonce}`, p.exp, now)) return { ok: false, reason: 'replayed' };
  return { ok: true, who: p.who, from: p.from, name: m[1], carry: p.carry ?? null };
}

// ---- bring-back: take-outs signed by the world's game ------------------------------------------

/** JSON with keys sorted at every level and no spaces (RFC 8785 for the values records use). */
export function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map((x) => canonicalJson(x === undefined ? null : x)).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`;
}
/** The exact text a world's game signs for a take-out: the game, then the record's canonical JSON without the signature. */
export function takeoutSigMessage(rec: any, game: string): string {
  const copy = structuredClone(rec);
  if (copy?.body?.derive) delete copy.body.derive.signed;
  return ['continuum.takeout-sig/0', game, canonicalJson(copy)].join('\n');
}

/** Sign a take-out as the world's game: adds body.derive.signed = { game, sig }. Returns a new record. */
export async function signTakeout(rec: any, o: { game: string; key: { seed: string; key: string } | CryptoKey }): Promise<any> {
  if (!NAME.test(o.game)) throw new Error('signTakeout: game must be a slug');
  if (!rec?.body?.derive) throw new Error('signTakeout: not a take-out (no body.derive)');
  const out = structuredClone(rec);
  delete out.body.derive.signed;
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, await importGameKey(o.key), enc.encode(takeoutSigMessage(out, o.game))));
  out.body.derive.signed = { game: o.game, sig: toB64url(sig) };
  return out;
}

/**
 * Which game signed this take-out, checked against that game's manifest key. Unsigned or failing = don't trust the
 * bring-back (it may still be a valid record; older take-outs stay valid, they just carry no game signature).
 */
export async function verifyTakeoutSigner(rec: any, o: { manifestFor: (game: string) => Promise<any | null>; allow?: string[] }):
  Promise<{ ok: true; game: string } | { ok: false; reason: 'unsigned' | 'not-allowed' | 'no-manifest' | 'no-key' | 'bad-signature' }> {
  const s = rec?.body?.derive?.signed;
  if (!s || typeof s.game !== 'string' || !NAME.test(s.game) || typeof s.sig !== 'string' || !B64.test(s.sig)) return { ok: false, reason: 'unsigned' };
  if (o.allow && !o.allow.includes(s.game)) return { ok: false, reason: 'not-allowed' };
  let manifest: any = null;
  try { manifest = await o.manifestFor(s.game); } catch { manifest = null; }
  if (!manifest || manifest.game !== s.game) return { ok: false, reason: 'no-manifest' };
  if (!isGameKey(manifest.key)) return { ok: false, reason: 'no-key' };
  try {
    const key = await crypto.subtle.importKey('raw', fromB64url(manifest.key), { name: 'Ed25519' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'Ed25519' }, key, fromB64url(s.sig), enc.encode(takeoutSigMessage(rec, s.game)));
    return ok ? { ok: true, game: s.game } : { ok: false, reason: 'bad-signature' };
  } catch { return { ok: false, reason: 'bad-signature' }; }
}
