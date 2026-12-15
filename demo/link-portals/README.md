# Link portals demo

Two tiny browser games joined by link portals ([docs/link-portals.md](../../docs/link-portals.md)).

1. In the pond, pick a colour and keep "carry the koi" ticked, then walk into the ring.
2. Your browser goes to the meadow with `portal=true`, `ref`, `username`, `color`, `speed` and `carry`.
3. The meadow spawns you out of a return portal, fetches the carried record, checks it, and shows it with its credit.
4. Walk back through the return portal: every parameter comes back.

Change `carry` in the URL to anything that isn't a valid record and you arrive empty-handed.

Serve the repo root with any static file server, then open `demo/link-portals/pond.html`. Both pages use only the drop-in script `packages/link-portal/dist/link-portal.js`.
