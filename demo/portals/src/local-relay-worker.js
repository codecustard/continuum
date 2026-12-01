// A relay that runs in the browser (SharedWorker), for the static site: every tab and engine
// on this device meets here, with no server. Same messages as packages/relay; in memory only.
// Relay-picked seeds are signed with a key made for this browser session (WebCrypto Ed25519).

const worlds = new Map(); // world -> Set<conn>
const records = new Map();
let nextId = 1;
let keyPair = null;
let publicKey = null;

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const ready = (async () => {
  try {
    keyPair = await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify']);
    publicKey = b64url(await crypto.subtle.exportKey('raw', keyPair.publicKey));
  } catch { keyPair = null; publicKey = null; }
})();

const clean = (s, max) => (typeof s === 'string' && s.length ? s.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, max) : null);
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const WORD = /^([a-z0-9][a-z0-9-]{0,63}\/)?[a-z0-9][a-z0-9-]{0,63}$/;
const pos = (v) => (v && typeof v.x === 'number' && typeof v.y === 'number' ? { x: Math.min(1, Math.max(0, v.x)), y: Math.min(1, Math.max(0, v.y)) } : null);

function send(c, m) { c.port.postMessage(JSON.stringify(m)); }
function peers(c) { return c.world ? worlds.get(c.world) ?? new Set() : new Set(); }
function broadcast(c, m, self = false) { for (const p of peers(c)) if (p.player && (self || p !== c) && !p.muted.has(c.player?.id)) send(p, m); }
function snapshot(world) { return { t: 'snapshot', world, players: [...(worlds.get(world) ?? [])].filter((p) => p.player).map((p) => p.player), records: records.get(world) ?? [] }; }
function leave(c) {
  if (!c.player) return;
  const set = worlds.get(c.world);
  set?.delete(c);
  for (const p of set ?? []) send(p, { t: 'left', id: c.player.id });
  c.player = null;
  c.world = null;
}

async function handle(c, raw) {
  let m;
  try { m = JSON.parse(raw); } catch { return send(c, { t: 'error', error: 'not JSON' }); }
  if (m.t === 'join') {
    leave(c);
    await ready;
    const handle = clean(m.handle, 32), engine = clean(m.engine, 32);
    if (typeof m.world !== 'string' || !handle || !engine) return send(c, { t: 'error', error: 'join needs world, handle, engine' });
    const set = worlds.get(m.world) ?? new Set();
    worlds.set(m.world, set);
    c.world = m.world;
    c.player = { id: `u${nextId++}`, handle, engine, look: m.look ?? {}, place: null, at: null };
    set.add(c);
    send(c, { t: 'welcome', id: c.player.id, relayKey: publicKey, snapshot: snapshot(c.world) });
    return broadcast(c, { t: 'joined', player: c.player });
  }
  if (!c.player) return send(c, { t: 'error', error: 'join first' });
  const id = c.player.id;
  switch (m.t) {
    case 'move': {
      const at = pos(m.at);
      if (!ID.test(m.place ?? '') || !at) return send(c, { t: 'error', error: 'move needs place and at' });
      c.player.place = m.place;
      c.player.at = at;
      return broadcast(c, { t: 'moved', id, place: m.place, at });
    }
    case 'act': {
      if (!WORD.test(m.verb ?? '')) return send(c, { t: 'error', error: 'act needs a verb' });
      const target = ID.test(m.target ?? '') ? m.target : null;
      const out = { t: 'acted', id, verb: m.verb, target, place: c.player.place };
      if (m.seed === 'relay') {
        const seed = 'r-' + [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
        const at = new Date().toISOString();
        const msg = ['continuum.witness/0', c.world, c.player.handle, m.verb, target ?? '', seed, at].join('\n');
        const sig = keyPair ? b64url(await crypto.subtle.sign({ name: 'Ed25519' }, keyPair.privateKey, new TextEncoder().encode(msg))) : 'unsigned';
        Object.assign(out, { seed, witness: { by: publicKey ?? 'none', at, sig, target, world: c.world }, req: typeof m.req === 'string' ? m.req.slice(0, 32) : undefined });
        return broadcast(c, out, true);
      }
      if (typeof m.seed === 'string') out.seed = m.seed.slice(0, 200);
      if (m.result && typeof m.result === 'object') out.result = m.result;
      return broadcast(c, out, true);
    }
    case 'say': { const text = clean(m.text, 280); if (text) broadcast(c, { t: 'said', id, text, place: c.player.place }, true); return; }
    case 'record': {
      const list = records.get(c.world) ?? [];
      list.push(m.record);
      while (list.length > 50) list.shift();
      records.set(c.world, list);
      return broadcast(c, { t: 'recorded', id, record: m.record }, true);
    }
    case 'mute': c.muted.add(m.id); return send(c, { t: 'ok', of: 'mute', id: m.id });
    case 'unmute': c.muted.delete(m.id); return send(c, { t: 'ok', of: 'unmute', id: m.id });
    case 'snapshot': return send(c, snapshot(c.world));
    case 'leave': return leave(c);
    default: return send(c, { t: 'error', error: 'unknown message' });
  }
}

self.onconnect = (e) => {
  const port = e.ports[0];
  const c = { port, player: null, world: null, muted: new Set() };
  port.onmessage = (ev) => {
    if (ev.data === '__close') return leave(c);
    handle(c, ev.data);
  };
  port.start();
};
