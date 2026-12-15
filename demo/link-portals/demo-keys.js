// DEMO ONLY. Both demo games live on one page origin, so this stands in for two things a real game does on its own:
//  - keep its signing key on its server (here: made in the browser on first visit, kept in localStorage),
//  - publish its public key as `key` in /.well-known/continuum.game.json (here: manifestFor() builds that manifest).
// No key is in the repo.
const b64url = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const mem = {};
async function keyFile(game) {
  if (mem[game]) return mem[game];
  const k = 'link-portal-demo-key:' + game;
  try { const saved = JSON.parse(localStorage.getItem(k)); if (saved?.seed && saved?.key) return (mem[game] = saved); } catch {}
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const file = { seed: jwk.d, key: jwk.x };
  try { localStorage.setItem(k, JSON.stringify(file)); } catch {}
  return (mem[game] = file);
}
/** This game's key file ({ seed, key }), as `--keygen` prints it. */
export const signingKey = (game) => keyFile(game);
/** A game's manifest, as another game would fetch it. */
export async function manifestFor(game) {
  if (!['pond', 'meadow'].includes(game)) return null;
  const { key } = await keyFile(game);
  return { manifest: 'continuum.game/0', game, name: `The ${game}`, key };
}

/** Nonces this browser has already accepted (a real game keeps these on its server). */
export function seenStore(NonceCache) {
  const k = 'link-portal-demo-seen', cache = new NonceCache(), now = Math.floor(Date.now() / 1000);
  let list = []; try { list = JSON.parse(localStorage.getItem(k)) ?? []; } catch {}
  list = list.filter(([, exp]) => exp >= now);
  for (const [n, exp] of list) cache.claim(n, exp, now);
  return { cache, remember(from, pass) { try { const p = JSON.parse(atob(pass.replace(/-/g, '+').replace(/_/g, '/'))); list.push([`${from}:${p.nonce}`, p.exp]); localStorage.setItem(k, JSON.stringify(list)); } catch {} } };
}
