# Task: meet someone at the dock

Read `docs/world.md` ("Live play: the relay") in `docs/`.

Write `client.mjs` (Node ≥ 22, no npm packages; Node has a global `WebSocket`): `node client.mjs <relay ws url> <handle>` joins the world `suikoi/world:the-pond` as engine `agent-engine` with that handle, moves to the dock at x 0.4, y 0.8, says `hello from the agent`, waits until it sees another player in the dock (or 5 seconds pass), prints that player's handle, then leaves and exits 0.
