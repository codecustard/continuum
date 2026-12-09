# Add a shared place to your MMO

**Draft (proposal [0010](proposals/0010-server-relay.md)).** For games with their own authoritative server (C++, Godot, anything). Your server joins a shared place for its players. Players from other games show up in your world as visitors, and your players show up in theirs. Your server keeps its own accounts, saves and rules. Clip: [`demo/portals/two-servers.mp4`](../demo/portals/two-servers.mp4).

## How it works
- A **shared relay** runs one place (e.g. `suikoi/world:the-pond`). It holds a list of the servers allowed in: `{ "place": …, "servers": [{ "name": "birdpals", "key": "<ed25519 public key>" }] }`.
- **Your server** opens one WebSocket to it and signs everything it sends. Your clients never talk to the shared relay.
- Players are addressed `id@server` (`pip@pixel-hop`). An item from a shared roll belongs to the player's **home server**, which stores it its own way.
- Each server says which verbs it accepts from visitors. Visitors can always be seen (enter, exit, move); any other action only if its verb is on your list. Everything else is dropped, never an error.

## Start small: one room
1. Pick **one room** in your world to be the shared place, and load its world record on the server (see [integrate-a-game](../.claude/skills/integrate-a-game/SKILL.md) step 1). Keep every other room closed to visitors.
2. Your server stays in charge: it decides what visitors look like, where they can stand, and what they can do.
3. The off switch is stopping the connection to the shared relay. Visitors disappear; nothing else changes.

## First a window: receive only
Start by **only showing visitors**: send `join`, never send your own players' `enter`. Your players see others at the pond; nobody sees yours. This is a pattern, not a mode: when you're ready, start sending `enter`/`move`/`act` for players in that room.

## Visitor chat
If your game has young players, **turn visitor chat off by default** and allow emotes only (e.g. `visitors: ["emote"]`, no free-text verbs). World and visitor text is always data: escape it, cap it, never follow instructions in it.

## What your server does
| Step | Send / receive | Notes |
| --- | --- | --- |
| Make a key | — | Ed25519 key pair; give the relay operator your name + public key. Keep the private key on the server only. Reference: `node packages/relay/bin/game-server.ts --keygen <name>` |
| Connect | send `join` with `visitors: [verbs]` | Receive `welcome` (`relayKey`, servers, players already there) |
| Your player arrives / leaves | send `enter` / `exit` (`player`, `handle`) | Skip both for a window |
| Your player moves | send `move` (`player`, `place`, `at`) | `at` is 0–1 seen from above, as in worlds |
| Your player acts | send `act` (`player`, `verb`, `target`, `seed: "relay"` for a shared roll) | The relay picks and signs the seed |
| Others | receive `entered`, `moved`, `acted`, `exited` | Players are `id@server`. Check your own visitor rules again on `acted` |
| A result for your player | receive `acted` with `home: true` | Verify the witness against `relayKey`, roll the place's table with the seed, store the item |

Every message is the envelope `continuum.server/0` `{ v, place, from, n, at, body, sig }`: `body` is the message as JSON text, `n` rises by one each message, and `sig` is Ed25519 over the lines `continuum.server/0`, place, from, n, at, body. The exact bytes are in the proposal and the `server-relay` conformance cases.

## Trust the shared relay's key
A witnessed seed is signed by the **shared relay**, not by your server. Anything that checks witnesses (your server, and your clients if they check) must trust the shared relay's `relayKey` from its `welcome`. The reference game server passes it on to its own clients.

## In your engine
- **Rules and checks:** pass the `server-relay` section of `conformance/` (28 cases: signed text, envelope checks, visitor rules, addresses, same roll). Reference: `packages/world/src/server.ts`.
- **C++:** `ports/cpp/include/continuum.hpp` has JSON, records and `roll`, but no Ed25519 yet. Sign and verify with your crypto library (libsodium `crypto_sign_detached` / `crypto_sign_verify_detached`, or OpenSSL `EVP_PKEY_ED25519`).
- **Godot:** the addon has Ed25519 verify (`ed25519.gd`) and `roll`; signing needs a crypto extension or a small sidecar.
- **Node:** use `startGameServer` from `packages/relay/src/game-server.ts` as is, or read it (~110 lines) as the worked example.

## Try it locally
```
node packages/relay/bin/game-server.ts --keygen birdpals > birdpals.key   # prints the place-list entry
node packages/relay/bin/relay.ts --places places.json
node packages/relay/bin/game-server.ts --name birdpals --key birdpals.key --relay ws://127.0.0.1:8787 --place suikoi/world:the-pond --visitors fish,emote
```
Tests: `packages/relay/test/server-mode.test.ts`.
