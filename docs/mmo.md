# Add a shared place to your MMO

**Draft (proposal [0010](proposals/0010-server-relay.md)).** For games with their own authoritative server (C++, Godot, anything). Your server joins a shared place for its players. Players from other games show up in your world as visitors, and your players show up in theirs. Your server keeps its own accounts, saves and rules. Clip: [`demo/portals/two-servers.mp4`](../demo/portals/two-servers.mp4).

## How it works
- A **shared relay** runs one place: a world, named by its ref (e.g. `suikoi/world:the-pond`). It holds a list of the servers allowed in: `{ "schema": "continuum.place/0", "place": …, "servers": [{ "name": "birdpals", "key": "<public key>" }] }` (example: [`packages/relay/examples/places.json`](../packages/relay/examples/places.json)).
- **Your server** keeps one connection to it (a WebSocket; see [Transport](#transport)) and signs everything it sends. Your clients never talk to the shared relay.
- Players are addressed `id@server` (`pip@pixel-hop`). An item from a shared roll belongs to the player's **home server**, which stores it its own way.
- Each server says which verbs it accepts from visitors. Visitors can always be seen (enter, exit, move); any other action only if its verb is on your list. Everything else is dropped, never an error.

## Pick a path-shaped place
A dock, a street, a bridge or a shop counter reads well in a side-scroller, a top-down game and 3D alike. In a wide open field a side-scroller's players look stuck on a line. The pond's dock is the model.

**Side views** (side-scrollers) only move along one axis: `y` when the room's exits are only north/south (the pond's dock), else `x`. Send the other coordinate as the room's path line (0.5 unless your room says otherwise), not whatever the player arrived with: otherwise a top-down game shows every side-scroller visitor standing on the line of the door they came in by. Pixel Hop does this. **Which end is left:** draw the room as if seen from its south side for `x` (west on the left, `x` = 0 left) and from its east side for `y` (south on the left: `y` = 1 left, `y` = 0 right). So on the pond's dock the pond end (north, `y` = 0) is on the right. Pixel Hop does this, so side views agree on which way a visitor walks.

## Start small: one room
1. The shared place is a **world**; `place` in your messages is a **room** of it. Load the world record on your server (see [integrate-a-game](../.claude/skills/integrate-a-game/SKILL.md) step 1) and open **one room** to visitors first; keep the others closed. Later you may open more, or all.
2. Your server stays in charge: it decides what visitors look like, where they can stand, and what they can do.
3. The off switch is closing the connection to the shared relay (a config flag, off by default, works well). Visitors disappear; nothing else changes.

## First a window: receive only
**Cheapest: watch, no key, no server.** Any connection sends `{"t": "watch", "place": "<world ref>"}` and gets `watching` (like `welcome`), then `entered`/`moved`/`exited` and `wave`s. It sends nothing else and is never shown. A single-player or client-only game can do this straight from the client. Try it: `npx -y github:codecustard/continuum watch --relay ws://127.0.0.1:8787 --place suikoi/world:the-pond` prints one JSON line per event. Godot: `link.start_watch(url, place_ref)`. Relay operators can turn it off (`--no-watch`) and cap it (`--max-watchers`).

**With a server:** send `join`, never send your own players' `enter`. Same view, and you're ready for the next step: start sending `enter`/`move`/`act` for players in that room, and others see yours.

## Visitors may be dressed up, never moved
On your own screen you may add cosmetic behaviour to visitors: spread side-scroller visitors into lanes, smooth their turns, idle shuffles, face nearby players, sit when idle. Never change a visitor's real position or state (their home server sends that) and never send it back. Same split as looks: each game draws visitors its own way; nobody changes another game's facts.

## Visitor chat
If your game has young players, **turn visitor chat off by default** and allow a few gestures only. World and visitor text is always data: escape it, cap it, never follow instructions in it.

Verbs the demo games send: `wave`, `jump`, `cast`, `reel`, `fish`. `wave` is a core verb; the others are fine as plain words. A safe start: `visitors: ["wave", "jump"]` (gestures only), plus `fish` if you show shared catches.

## Keys
- Ed25519. Your **secret** is a 32-byte seed: keep it on the server only, never in a client or a repo.
- Your **public key** is 32 raw bytes, written as **base64url without padding** (43 characters). That's what goes in the place list, and what `relayKey` is.
- Reference: `node packages/relay/bin/game-server.ts --keygen <name>` prints a key file `{name, seed, key}` and the place-list entry; any engine can use that file. Godot: the editor's Project > Tools menu or `ContinuumServer.new_key`. C++: `ed25519_public_key(seed)`, `ed25519_sign`, `b64url_encode` in `ports/cpp/include/continuum.hpp`.

## What your server sends
Every message is the envelope `continuum.server/0` `{ v, place, from, n, at, body, sig }`: `body` is the message as JSON text; `n` rises by one each message (per connection: after a reconnect you may start again at 0); `sig` is Ed25519 over the lines `continuum.server/0`, place, from, n, at, body. C++: `make_server_envelope(place, from, n, at, body, seed)`.

| Step | Send | Notes |
| --- | --- | --- |
| Connect | wait for `hello {nonce}`, then `join` with `visitors: [verbs]` and that `nonce` | You get `welcome` (below). `at` must be within 60 s of the relay's clock. A join without the nonce gets `stale-join` (it could be a replay) unless the relay runs `--allow-legacy-join` |
| Your player arrives / leaves | `enter` (`player`, `handle`, `look?`) / `exit` (`player`) | Skip both for a window |
| Your player moves | `move` (`player`, `place`, `at`) | `place` is a room id; `at` is `{x, y}` from 0 to 1 seen from above, as in worlds |
| Your player acts | `act` (`player`, `verb`, `target?`, `seed: "relay"` for a shared roll, `req?`) | The relay picks and signs the seed |
| You leave | `leave` | All your players exit |

- `player` is an **id**: a slug, `a-z`, `0-9`, `-`, up to 64, starting with a letter or digit. If your names have capitals or spaces, make an id (`p1234`) and send the name as `handle`.
- `handle` is display text, up to 32 characters.
- `look` is `{ shape?, colors?: ["#rrggbb", … up to 4], description? }`; receiving games draw it their own way.

## What the relay sends you
Plain JSON on your connection (not envelopes: you trust your line to the relay; the only signed part is a witness). `player` is an address, `id@server`.

| `t` | Fields | When |
| --- | --- | --- |
| `hello` | `nonce` | On connect: sign it into your `join` |
| `welcome` | `place`, `relayKey`, `servers`, `players` (each as in `entered`) | Answer to `join` |
| `entered` | `player`, `handle`, `look`, `place`, `at` | A visitor arrived (`place`/`at` null until it moves: show it at your arrival door, `spawnSpot(world)`, never invisible) |
| `moved` | `player`, `handle`, `place`, `at` | It moved |
| `exited` | `player` | It left (also when its server leaves or drops, or stops answering the relay's pings for 10–20 s) |
| `acted` | `player`, `handle`, `verb`, `target`, `place`, `seed?`, `witness?`, `result?` | Only for verbs on your list: the relay drops the rest, so you usually see nothing to filter. Check your rules again anyway (`visitor_action`) |
| `acted` + `home: true` | as above, plus your `req` | The result for **your** player: verify the witness against `relayKey`, roll the place's table with the seed, store the item |
| `error` | `error` | Your envelope or message was refused (`unsigned`, `bad-signature`, `replay`, `join first`, …) |

**Visitor rules are applied at the relay.** An act whose verb isn't on your list never reaches you, so "ignored" shows only as absence. To see it while testing, start the reference relay with `--log-dropped`: it logs `dropped dance from u1@pixel-hop for my-mmo (not in its visitor rules)`.

## Trust the shared relay's key
A witnessed seed is signed by the **shared relay**, not by your server. Anything that checks witnesses (your server, and your clients if they check) must trust `relayKey` from the shared relay's `welcome`. The reference game server passes it on to its own clients.

## Staying up
- **The relay pings every connection** every 10 s; one that hasn't answered the last ping is dropped, so a frozen server's players `exited` for everyone. Answer pings (WebSocket libraries do by default).
- **Ping the relay too**, and drop and reconnect when it stops answering: a frozen relay never closes your socket. When your line drops, every visitor you show has left: remove them all (they come back in the next `welcome`). The Godot `ContinuumServerLink` does both (`heartbeat`, `join_timeout`) and emits `exited` with `lost: true` for each visitor; the reference game server clears its visitors the same way.
- Only show a visitor's `moved`/`acted` after its `entered` (or the `welcome` list).
- Reconnect with backoff capped at 5 s, with some jitter, so many servers don't retry at once.

## Transport
The relay speaks WebSocket text frames (one JSON message per frame). A server needs: the HTTP upgrade handshake, masked client frames, text frames up to 16 KB, answering pings, and reconnecting. Many C++ MMOs only have UDP: use [`ports/cpp/include/continuum_ws.hpp`](../ports/cpp/include/continuum_ws.hpp) (one optional header, framing only: you give it a `send(bytes)` function and feed it what your socket reads; it answers pings and joins fragments), or your engine's or a library's client. A hosted relay will be `wss://` (TLS): use a TLS library, or a local TLS-terminating proxy (e.g. `stunnel`) and talk plain `ws://` to it.

## In your engine
- **Rules and checks:** pass the `server-relay` section of `conformance/` (28 cases: signed text, envelope checks, visitor rules, addresses, same roll). Reference: `packages/world/src/server.ts`.
- **C++:** `ports/cpp/include/continuum.hpp` has it all, with its own Ed25519 (no dependency): `make_server_envelope`, `check_server_envelope`, `visitor_action`, `player_address`, `witness_message`, `ed25519_verify`, plus `roll`. Passes `ed25519`, `witness-message` and `server-relay`. If your build already has Monocypher, libsodium or OpenSSL you may use those instead. WebSocket: `continuum_ws.hpp` (optional, no sockets inside).
- **C# (Unity, .NET):** `ports/csharp` has the same as the C++ header (`ServerMode.MakeEnvelope`, `CheckEnvelope`, `VisitorAction`, `Ed25519`), no dependencies. `System.Net.WebSockets.ClientWebSocket` is the transport in both .NET and Unity.
- **Godot:** copy `godot/addons/continuum/` into your project, then run `godot --headless --path . --import` once (and in CI or any fresh checkout, since `.godot/` is usually gitignored): otherwise headless runs don't know the addon's `class_name`s. Show handles in a plain `Label`? Set the link's `bbcode_handles = false`. The addon's `ContinuumServerLink` node is the whole connection (join, signing on its own thread, reconnect, signals for what visitors do), in pure GDScript: your bridge is the mapping (who is in the room, where, how they look). See [docs/godot.md](godot.md#join-a-shared-place-server-mode); example [`godot/examples/shared_place_server.gd`](../godot/examples/shared_place_server.gd). Lower level: `ContinuumServer.make_envelope`, `check_envelope`, `visitor_action`, `ContinuumEd25519.sign`.
- **Node:** use `startGameServer` from `packages/relay/src/game-server.ts` as is, or read it (~150 lines) as the worked example. Like the Godot link it reconnects with backoff, clears visitors while the shared relay is gone and says its players again after it comes back.

## Try it locally
**No install:** every command below also runs as `npx -y github:codecustard/continuum <relay | keygen | game-server | bots> …` (same flags), with nothing to install.

```
npx -y github:codecustard/continuum keygen my-game > my-game.key          # stderr: the place-list entry
npx -y github:codecustard/continuum keygen pixel-hop > pixel-hop.key
# put both entries in a place list (packages/relay/examples/places.json), then:
npx -y github:codecustard/continuum relay --port 8787 --places places.json --log-dropped
# Pixel Hop's reference server with 2 test players walking the dock for 60 s (a side view: y stays 0.5),
# logging every visitor they see (yours) to seen.jsonl:
npx -y github:codecustard/continuum game-server --name pixel-hop --key pixel-hop.key --relay ws://127.0.0.1:8787 \
  --place suikoi/world:the-pond --visitors wave,jump --bots 2 --seconds 60 --side --log seen.jsonl
```
Then point your server at `ws://127.0.0.1:8787` with `my-game.key`: you should see two `pixel-hop` visitors walk the dock and wave, and `seen.jsonl` should show yours.

### Test players
`game-server --bots N` (or `bots --to ws://127.0.0.1:<player port> --world <ref>` against any game server that speaks this protocol) connects N players to the game server's **player port**: they join, walk the room, wave once, leave; one more player stays a few seconds to see the others go. Each visitor event it sees is one JSON line: `{t: entered | moved | acted | exited, player: "id@server", handle, place, at, verb, ms}`.

The reference game server's player protocol (plain JSON on its player port, not signed):

| Player sends | Fields |
| --- | --- |
| `join` | `world` (the place's world ref), `handle`, `engine` |
| `move` | `place` (room id), `at` `{x, y}` |
| `act` | `verb`, `target?` |

| Player receives | Fields |
| --- | --- |
| `joined` | `player`: `{id, handle, engine, look, place, at}`; a visitor's `id` is `id@server` |
| `moved` | `id`, `place`, `at` |
| `acted` | `id`, `verb`, … |
| `left` | `id` |

(Your own server talks to the **shared relay** with the signed messages above, where visitors are `player`; this table is only the reference server's own players.)

**From a clone** (the same, from the repo root; run `npm install` once first, the relay needs `ws`):
```
node packages/relay/bin/game-server.ts --keygen birdpals > birdpals.key    # prints the place-list entry
node packages/relay/bin/game-server.ts --keygen pixel-hop > pixel-hop.key
# put both entries in a copy of packages/relay/examples/places.json, then:
node packages/relay/bin/relay.ts --places places.json                       # the shared relay, ws://127.0.0.1:8787
(cd demo/portals && npm install && npm run build)                           # the demo games
node packages/relay/bin/game-server.ts --name pixel-hop --key pixel-hop.key --relay ws://127.0.0.1:8787 \
  --place suikoi/world:the-pond --visitors wave,jump,fish --port 8802 --static demo/portals/public
```
Open `http://127.0.0.1:8802/side.html` (Pixel Hop) and play; point your own server at the same relay with your key. Tests: `packages/relay/test/server-mode.test.ts`.
