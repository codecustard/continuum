# Link portals demo

Two tiny browser games joined by link portals ([docs/link-portals.md](../../docs/link-portals.md)).

1. In the pond, pick a colour and keep "carry the koi" ticked, then walk into the ring.
2. Your browser goes to the meadow with `portal=true`, `ref`, `username`, `color`, `speed` and `carry`.
3. The meadow spawns you out of a return portal, fetches the carried record, checks it, and shows it with its credit.
4. Walk back through the return portal: every parameter comes back.

Change `carry` in the URL to anything that isn't a valid record and you arrive empty-handed.

**Passes (draft [0016](../../docs/proposals/0016-crossover.md)).** The pond also signs a pass for the trip, so the meadow greets you as `pip@pond`, verified by the pond's game key. Reload the same meadow URL and the pass is refused (`replayed`); change anything in it and you're an anonymous guest (`bad-signature`); drop it and you're a guest (`no-pass`). Back home, the pond knows its own player without a pass. Demo only: both games share one page origin, so each makes its key in the browser and `demo-keys.js` stands in for the manifest fetch. A real game signs passes on its server and publishes its key at `/.well-known/continuum.game.json`.

Serve the repo root with any static file server, then open `demo/link-portals/pond.html`. Both pages use only the drop-in script `packages/link-portal/dist/link-portal.js`. Serve it over `https` or `localhost`: signing needs a secure context.
