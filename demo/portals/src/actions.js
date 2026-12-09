// What every game shows for every player, whoever's game it happened in: jumps, casting a line,
// catching something, and carrying what they kept. The rule: everyone sees the same people and
// actions; only the person who did it gets the result (the big catch card); the result travels
// with that person.
//
// Built on the relay's existing messages: `act` with verb `jump`, `cast`, `reel` (gave up) and
// `fish` (the catch), and the take-out record when someone keeps a catch. Keys are 'me' for this
// player, else the other player's id.

const JUMP_MS = 520;

export function trackActions(session) {
  const jumpAt = new Map();
  const castUntil = new Map();
  const caught = new Map(); // id -> { text, at }
  const carrying = new Map(); // id -> { thing, game, name }
  const key = (a) => (a.self ? 'me' : a.id);
  const idOf = (handle) => {
    if (handle === session.handle) return 'me';
    for (const p of session.players.values()) if (p.handle === handle) return p.id;
    return null;
  };

  session.on('acted', (a) => {
    const id = key(a), now = performance.now();
    if (a.verb === 'jump') jumpAt.set(id, now);
    else if (a.verb === 'cast') castUntil.set(id, now + 9000);
    else if (a.verb === 'reel' || a.verb === 'fish') castUntil.delete(id);
    // a relay-witnessed catch by someone else: show it now (its take-out record may never reach this game,
    // e.g. when the catcher plays on another game server)
    if (a.verb === 'fish' && !a.self && a.seedBy === 'relay' && a.outcome && !a.outcome.nothing && a.outcome.thing) {
      const thing = a.outcome.thing, name = a.outcome.variant ?? thing.name ?? 'something';
      carrying.set(id, { thing, game: session.players.get(a.id)?.engine ?? '', name });
      caught.set(id, { text: `${a.who} caught a ${/koi/i.test(`${thing.is} ${thing.name}`) ? 'koi' : name}!`, at: now });
    }
  });
  session.on('took', ({ record, self }) => {
    const id = self ? 'me' : idOf(record.origin?.author);
    if (!id) return;
    const thing = record.body?.thing ?? {};
    const name = record.body?.variant ?? thing.name ?? 'something';
    carrying.set(id, { thing, game: record.game, name });
    castUntil.delete(id);
    if (!self) caught.set(id, { text: `${record.origin?.author} caught a ${/koi/i.test(`${thing.is} ${thing.name}`) ? 'koi' : name}!`, at: performance.now() });
  });

  return {
    /** Tell the others: I jumped / cast / gave up. */
    jump: () => { jumpAt.set('me', performance.now()); session.send({ t: 'act', verb: 'jump', target: null }); },
    cast: (water) => { castUntil.set('me', performance.now() + 9000); session.send({ t: 'act', verb: 'cast', target: water?.id ?? null }); },
    reel: () => { castUntil.delete('me'); session.send({ t: 'act', verb: 'reel', target: null }); },
    /** 0..1 height of a jump in progress (a short arc), else 0. */
    lift: (id, now = performance.now()) => {
      const t = (now - (jumpAt.get(id) ?? -1e9)) / JUMP_MS;
      return t >= 0 && t < 1 ? Math.sin(t * Math.PI) : 0;
    },
    casting: (id, now = performance.now()) => (castUntil.get(id) ?? 0) > now,
    /** "Pip caught a koi!" for a few seconds after someone else keeps a catch. */
    caughtText: (id, now = performance.now(), ms = 4500) => { const c = caught.get(id); return c && now - c.at < ms ? c.text : null; },
    carrying: (id) => carrying.get(id) ?? null,
  };
}
