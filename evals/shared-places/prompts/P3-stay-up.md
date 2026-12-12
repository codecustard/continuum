Make our shared dock hold up when things go wrong.

If the shared relay goes down and comes back, our server should reconnect by itself and everyone should see each other again. When a visitor leaves, or their server drops, they must disappear (no frozen visitors). Visitors must not be able to do anything we didn't allow, and messages that aren't really from the server they claim must be ignored.

Keep `continuum-portal.json` (its `command` and `capture`) working (it's how we test).
