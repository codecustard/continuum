// PortalSession: the engine-independent part of a portal client. No DOM, no rendering.
// Both views (2D and 3D) use it; so does the headless end-to-end test.
//
// Facts live here (who is where, what was caught, which souvenirs exist).
// Presentation lives in the views.

import { roll, checkOutcome, describeOutcome, makeTakeout, checkTakeout, worldRef, verifyTakeoutWitness, validateChunk } from '@continuum/world';

export function memoryStorage() {
  const m = new Map();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, v) };
}

export function browserStorage() {
  return {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode: in-memory only */ } },
  };
}

const SOUVENIRS = 'continuum.portals.souvenirs';

/** Pseudonymous handle shape, as in docs/content.md (here random, per browser). */
export function makeHandle(prefix = 'p') {
  const b = new Uint8Array(6);
  crypto.getRandomValues(b);
  return `${prefix}-${[...b].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

export class PortalSession {
  /**
   * @param {object} o
   * @param {object} o.world      validated world record
   * @param {string} o.engine     this engine's game slug, e.g. "portals-2d"
   * @param {string} o.handle     display handle (also the record author)
   * @param {object} [o.look]     avatar descriptor {shape, colors, description}
   * @param {object} [o.storage]  {get, set}
   * @param {Function} [o.WebSocket]
   */
  constructor(o) {
    this.world = o.world;
    this.ref = worldRef(o.world);
    this.engine = o.engine;
    this.handle = o.handle;
    this.look = o.look ?? {};
    this.storage = o.storage ?? memoryStorage();
    this.WS = o.WebSocket ?? globalThis.WebSocket;
    this.id = null;
    this.players = new Map(); // id -> {id, handle, engine, look, place, at}
    this.place = this.world.body.start ?? this.world.body.doors[0].place;
    // Land on a plain door (not a portal) in the start place if there is one.
    const doors = this.world.body.doors;
    const door = doors.find((d) => d.place === this.place && !d.link) ?? doors.find((d) => d.place === this.place) ?? doors[0];
    this.at = door.at ? { ...door.at } : { x: 0.5, y: 0.5 };
    this.attempt = 0;
    this.listeners = new Map();
    this.connected = false;
    this.knownRefs = o.knownRefs ?? []; // published refs of this world (sui:<ContentRef>, walrus:<blob>)
    this.chunkLoader = o.chunkLoader ?? null; // async (chunk declaration) => record text
    this.loadedChunks = new Set();
  }

  on(ev, fn) {
    if (!this.listeners.has(ev)) this.listeners.set(ev, new Set());
    this.listeners.get(ev).add(fn);
    return () => this.listeners.get(ev).delete(fn);
  }
  emit(ev, data) {
    for (const fn of this.listeners.get(ev) ?? []) fn(data);
  }

  placeById(id) {
    return this.world.body.places.find((p) => p.id === id);
  }
  get currentPlace() {
    return this.placeById(this.place);
  }

  // ---- relay ---------------------------------------------------------------

  connect(url) {
    return new Promise((resolve, reject) => {
      if (!this.WS) return reject(new Error('no WebSocket'));
      const ws = new this.WS(url);
      this.ws = ws;
      let settled = false;
      ws.onopen = () => this.send({ t: 'join', world: this.ref, handle: this.handle, engine: this.engine, look: this.look });
      ws.onerror = () => { if (!settled) { settled = true; reject(new Error(`can't reach relay at ${url}`)); } };
      ws.onclose = () => { this.connected = false; this.emit('status', { connected: false }); };
      ws.onmessage = (ev) => {
        let m;
        try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data)); } catch { return; }
        if (m.t === 'welcome') {
          this.id = m.id;
          this.relayKey = m.relayKey ?? null;
          this.connected = true;
          this.applySnapshot(m.snapshot);
          this.sendMove();
          this.emit('status', { connected: true });
          if (!settled) { settled = true; resolve(this); }
        } else this.handle_(m);
      };
    });
  }

  send(m) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m));
  }

  close() {
    this.ws?.close();
  }

  applySnapshot(s) {
    this.players.clear();
    for (const p of s.players) if (p.id !== this.id) this.players.set(p.id, p);
    for (const r of s.records ?? []) this.receiveRecord(r, false);
    this.emit('players', this.players);
  }

  handle_(m) {
    switch (m.t) {
      case 'joined':
        if (m.player.id !== this.id) this.players.set(m.player.id, m.player);
        this.emit('players', this.players);
        this.emit('log', `${m.player.handle} arrived from ${m.player.engine}`);
        break;
      case 'moved': {
        const p = this.players.get(m.id);
        if (p) { p.place = m.place; p.at = m.at; this.emit('players', this.players); }
        break;
      }
      case 'left': {
        const p = this.players.get(m.id);
        this.players.delete(m.id);
        this.emit('players', this.players);
        if (p) this.emit('log', `${p.handle} left`);
        break;
      }
      case 'acted': {
        const who = m.id === this.id ? this.handle : this.players.get(m.id)?.handle ?? m.id;
        if (m.verb === 'fish' && m.witness && typeof m.seed === 'string') {
          // Relay-picked seed: every engine rolls the world's table with it; nobody chose it.
          const thing = this.thingById(m.target);
          const outcome = thing?.table ? { ...roll(this.world, thing.table, m.seed), witness: m.witness } : null;
          if (m.id === this.id && m.req) this.emit('_relaySeed', { req: m.req, outcome });
          this.emit('acted', { id: m.id, who, verb: m.verb, seed: m.seed, outcome, checked: !!outcome, seedBy: 'relay', self: m.id === this.id });
        } else if (m.verb === 'fish' && m.result && typeof m.seed === 'string') {
          // Facts must agree: re-roll the claimed catch from the world's own table.
          const r = m.result;
          const checked = checkOutcome(this.world, { table: r.table, seed: m.seed, entry: r.entry, size: r.size, variant: r.variant });
          const mine = checked ? roll(this.world, r.table, m.seed) : null;
          this.emit('acted', { id: m.id, who, verb: m.verb, seed: m.seed, outcome: mine, checked, self: m.id === this.id });
        } else this.emit('acted', { id: m.id, who, verb: m.verb, target: m.target, self: m.id === this.id });
        break;
      }
      case 'said': {
        const who = m.id === this.id ? this.handle : this.players.get(m.id)?.handle ?? m.id;
        this.emit('said', { id: m.id, who, text: m.text, self: m.id === this.id });
        break;
      }
      case 'recorded':
        this.receiveRecord(m.record, true);
        break;
      case 'snapshot':
        this.applySnapshot(m);
        break;
      case 'error':
        this.emit('log', `relay: ${m.error}`);
        break;
    }
  }

  // ---- facts: movement ------------------------------------------------------

  moveTo(at) {
    this.at = { x: Math.min(1, Math.max(0, at.x)), y: Math.min(1, Math.max(0, at.y)) };
    this.sendMove();
  }

  sendMove() {
    this.send({ t: 'move', place: this.place, at: this.at });
  }

  /** Load a chunk of this world (docs/world.md "Big worlds: chunks") and merge its places in. */
  async loadChunk(id) {
    if (this.loadedChunks.has(id)) return true;
    const decl = (this.world.body.chunks ?? []).find((c) => c.id === id);
    if (!decl || !this.chunkLoader) return false;
    const rec = JSON.parse(await this.chunkLoader(decl));
    const res = validateChunk(rec, this.world);
    if (!res.ok) { this.emit('log', `chunk "${id}" rejected: ${res.errors[0].path} ${res.errors[0].message}`); return false; }
    this.world.body.places.push(...rec.body.places);
    this.loadedChunks.add(id);
    this.emit('log', `loaded the ${id} chunk (${rec.body.places.length} places)`);
    return true;
  }

  /** Take an exit. Arrive on the opposite edge (a layout choice, not a fact rule). Loads chunks as needed. */
  async go(exit) {
    if (this.going) return false; // views call this every frame while standing on an exit
    this.going = true;
    try { return await this.go_(exit); } finally { this.going = false; }
  }

  async go_(exit) {
    let to = exit.to;
    if (to.includes(':')) {
      const [chunk, place] = to.split(':');
      if (!(await this.loadChunk(chunk).catch((e) => (this.emit('log', `couldn't load chunk "${chunk}": ${e.message}`), false)))) return false;
      to = place;
    }
    if (!this.placeById(to)) return false;
    const from = this.place;
    this.place = to;
    const back = this.currentPlace.exits?.find((e) => e.to === from || e.to.endsWith(`:${from}`));
    const edge = { n: { x: 0.5, y: 0.1 }, s: { x: 0.5, y: 0.9 }, e: { x: 0.9, y: 0.5 }, w: { x: 0.1, y: 0.5 } };
    // arrive by the way back; next to it (not on it) when the way back is a doorway in the middle
    const spot = back && !edge[back.dir] ? this.exitSpot(back) : null;
    this.at = { ...(back?.dir && edge[back.dir] ? edge[back.dir] : spot ? { x: spot.x, y: Math.min(0.95, spot.y + 0.12) } : { x: 0.5, y: 0.5 }) };
    this.sendMove();
    this.emit('place', this.currentPlace);
    return true;
  }

  /**
   * Where an exit without a compass direction (in, out, up, down, or none) sits: a doorway on the
   * ground, spread along a line across the place so several don't overlap. Presentation only.
   */
  exitSpot(exit) {
    const others = (this.currentPlace.exits ?? []).filter((e) => !['n', 's', 'e', 'w'].includes(e.dir));
    const k = Math.max(0, others.indexOf(exit)), n = Math.max(1, others.length);
    return { x: (k + 1) / (n + 1), y: 0.72 };
  }

  /** Which exit (if any) is the player standing on? Compass exits sit at that edge; the rest are doorways (exitSpot). */
  exitAt(at = this.at, margin = 0.06) {
    for (const e of this.currentPlace.exits ?? []) {
      if (e.dir === 'n') { if (at.y <= margin) return e; continue; }
      if (e.dir === 's') { if (at.y >= 1 - margin) return e; continue; }
      if (e.dir === 'w') { if (at.x <= margin) return e; continue; }
      if (e.dir === 'e') { if (at.x >= 1 - margin) return e; continue; }
      const p = this.exitSpot(e);
      if (Math.abs(at.x - p.x) < 0.05 && Math.abs(at.y - p.y) < 0.04) return e;
    }
    return null;
  }

  // ---- facts: fishing -------------------------------------------------------

  /** The thing in the current place you can fish in, if any. */
  fishable() {
    return (this.currentPlace.things ?? []).find((t) => t.table && (t.verbs ?? []).includes('fish')) ?? null;
  }

  nextSeed() {
    return `${this.handle}:${this.attempt + 1}`;
  }

  thingById(id) {
    for (const p of this.world.body.places) for (const t of p.things ?? []) if (t.id === id) return t;
    return null;
  }

  /**
   * Fish. The outcome is the world's (same seed → same catch in any engine).
   * No seed + linked to a relay: the relay picks and signs the seed (can't be re-rolled).
   * A seed you type: practice mode, anyone can reproduce it.
   */
  async fish(seed) {
    const water = this.fishable();
    if (!water) throw new Error('nothing to fish in here');
    this.attempt += 1;
    if ((!seed || !seed.length) && this.connected) {
      const req = `q${this.attempt}`;
      const got = new Promise((ok, fail) => {
        const timer = setTimeout(() => { off(); fail(new Error('relay did not answer')); }, 4000);
        const off = this.on('_relaySeed', (m) => { if (m.req === req) { clearTimeout(timer); off(); ok(m.outcome); } });
      });
      this.send({ t: 'act', verb: 'fish', target: water.id, seed: 'relay', req });
      const outcome = await got;
      this.lastOutcome = outcome;
      return outcome;
    }
    const s = seed && seed.length ? seed : `${this.handle}:${this.attempt}`;
    const outcome = roll(this.world, water.table, s);
    this.lastOutcome = outcome;
    this.send({
      t: 'act', verb: 'fish', target: water.id, seed: s,
      result: { table: outcome.table, entry: outcome.entry, ...(outcome.size ? { size: outcome.size } : {}), ...(outcome.variant ? { variant: outcome.variant } : {}) },
    });
    if (!this.connected) this.emit('acted', { id: 'me', who: this.handle, verb: 'fish', seed: s, outcome, checked: true, self: true });
    return outcome;
  }

  say(text) {
    this.send({ t: 'say', text });
  }

  // ---- bring something home -------------------------------------------------

  souvenirs() {
    try {
      const list = JSON.parse(this.storage.get(SOUVENIRS) ?? '[]');
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  saveSouvenir(rec) {
    const list = this.souvenirs();
    if (list.some((r) => r.id === rec.id && r.origin?.author === rec.origin?.author)) return false;
    list.push(rec);
    this.storage.set(SOUVENIRS, JSON.stringify(list.slice(-50)));
    return true;
  }

  /** Keep the last catch: a take-out record crediting the world via derive. */
  keep(outcome = this.lastOutcome) {
    const rec = makeTakeout(this.world, outcome, { game: this.engine, author: this.handle });
    this.saveSouvenir(rec);
    this.send({ t: 'record', record: rec }); // mock storage through the relay (stands in for Walrus)
    this.emit('souvenirs', this.souvenirList());
    this.emit('took', { record: rec, self: true });
    return rec;
  }

  /** Did a relay pick (and sign) this take-out's seed? Async: WebCrypto. */
  verifyWitness(rec) {
    return verifyTakeoutWitness(rec);
  }

  receiveRecord(rec, live) {
    const c = checkTakeout(rec, this.world, this.knownRefs);
    if (!c.ok) {
      if (live) this.emit('log', `ignored a record: ${c.reason}`);
      return;
    }
    // Only keep our own take-outs as souvenirs; others' are shown in the log.
    if (rec.origin?.author === this.handle) {
      if (this.saveSouvenir(rec)) this.emit('souvenirs', this.souvenirList());
    } else if (live) {
      this.emit('log', `${rec.origin?.author} took home ${rec.name} (${rec.game})`);
      this.emit('took', { record: rec, self: false, check: c });
    }
  }

  /**
   * This device's shelf: every take-out saved here, whichever engine made it, with its check.
   * Each view draws them its own way (the amiibo model).
   */
  souvenirList() {
    return this.souvenirs().map((r) => ({ record: r, check: checkTakeout(r, this.world, this.knownRefs) }));
  }

  /** Call when storage changed elsewhere (another tab or engine on this device). */
  refreshSouvenirs() {
    this.emit('souvenirs', this.souvenirList());
  }
}

export { describeOutcome };
