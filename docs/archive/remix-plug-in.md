# Design note: a Remix portal world that loads a Continuum world

> **Archived (2026-12-03):** a design note from November; no game is building it. Kept for history; not current.

**Status: idea only. Nothing built, nothing scheduled.** How a portal world made on Remix could load a Continuum world record from a game that isn't on Remix. The point: plug in, don't fight. Remix is one "browser" among many.

## The demo, in one line

A Remix portal world (for example a custard savanna) has one portal that leads to *the pond*. The pond isn't a Remix world: it's a Continuum world record published by Suikoi. The Remix world reads it and builds the pond with Remix's own pieces; a player can fish there and keep a koi that credits the pond.

## Why it's interesting

- Remix links Remix worlds. This shows a Remix world linking to a world **outside** Remix, without either side giving anything up.
- Same idea as the local demo (`docs/portals-demo.md`): the world is data; Remix is the engine drawing it.
- For Remix it's more content for its portal shelf; for us it's proof that the protocol plugs into a platform instead of competing with it.

## How it could work

What we know (from `claude/continuum-vs-remix.md`): Remix portal worlds are built in Remix Desktop with an AI agent; how creators link worlds and whether outside games can link in is **not confirmed**. So, three levels, from no help from Remix to full support:

### Level 0: a Remix world that fetches a record itself (no Remix changes)

If a Remix world can run its own code and make network requests:

1. Bundle (or fetch) the pond record. Read-only: a local copy, or a Walrus aggregator URL for the published version.
2. Validate it (port `parseWorld` or ship `packages/world` as a bundled script).
3. Build the pond's places with Remix's primitives: the same mapping as `demo/portals/src/three-view.js` (places → areas sized by `size`, things by core word → `like` → description, exits → portals or arches).
4. Fishing: the `continuum.roll/0` function (a few lines, no dependencies) against the pond's table. Same seed, same catch as Suikoi.
5. Keep a koi: make a take-out record; store it the way the Remix world stores player stuff. Show "from the pond (Suikoi)".

No relay at this level: players in the Remix world see each other through Remix's own multiplayer; they just don't see players in Suikoi.

**Unknowns:** whether Remix worlds can make outside requests; whether the agent in Remix Desktop will write this from a prompt (a good test of the portals guide).

### Level 1: cross-engine presence through the link relay

The Remix world also connects to the pond's relay (WebSocket, `docs/world.md` "Live play"). A Suikoi player at the dock and a Remix player at the dock see each other. Requires outbound WebSockets from a Remix world.

### Level 2: Remix supports Continuum world records natively

Remix's portal format accepts a Continuum world reference as a portal target ("this portal leads to `walrus:…`"), and its engine builds the world from the record. This is the "Google indexes YouTube" step in reverse: Remix reads the open web of worlds. Needs Remix.

## What we'd need to check first

1. remix.gg docs: can a portal world run custom code, fetch URLs, open WebSockets?
2. Whether a Remix portal can target an arbitrary URL or only Remix worlds.
3. Licensing and terms for loading outside content into a Remix world.
4. Rating and moderation: Remix's rules for what a world can show; the pond is rated `everyone`.

## Order, if it ever goes ahead

1. Level 0 with the pond as a bundled local record (no Walrus needed).
2. Record a clip side by side with the local 2D view: same seed, same catch.
3. Publish the pond to Walrus testnet (Emmanuel's call), switch the Remix world to read it from there.
4. Level 1 only if Remix allows WebSockets and the relay is hosted.

## Rules this keeps

- Nothing posted publicly and no outreach to Remix without Emmanuel.
- The pond stays data: the Remix world never executes anything from it.
