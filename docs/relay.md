# The relay

**Status: draft, version 0.** Optional. Players in different engines meet in the same world through a small WebSocket relay. It has two modes:

- **[Peer mode](#peer-mode):** each player's client joins the relay itself. For single-player and client-only games.
- **[Server mode](#server-mode-draft) (draft):** a game's own authoritative server (an MMO's) joins a shared place and speaks for its players. For games that keep their own accounts and rules. How-to for MMOs: [mmo.md](mmo.md).

Anyone can also [watch](#watch) a place without joining. **An engine can support worlds without the relay:** load, draw, roll and take out all work offline. Part of the [world record](world.md) spec; the roll it seeds: [roll.md](roll.md); take-outs it witnesses: [takeout.md](takeout.md).

Reference: [`packages/relay`](../packages/relay) (Node, `ws`), or the in-browser relay in [`demo/portals`](../demo/portals) for static hosting.

## Peer mode

### Messages

Messages are JSON, one per frame. From the client:

| `t` | Fields | Meaning |
| --- | --- | --- |
| `join` | `world`, `handle`, `engine`, `look` | Enter the world. `look`: avatar descriptor (`shape`, `colors`, `description`); **demo-only, frozen**: engines may ignore it. |
| `move` | `place`, `at` | Now at this place and normalized position. |
| `act` | `verb`, `target`, `seed?`, `result?`, `req?` | Did something. `seed: "relay"` asks the relay to pick and sign the seed (echoed with `req`). Otherwise the player's seed and result, so others can re-check. |
| `say` | `text` | Chat to the place. |
| `mute` / `unmute` | `id` | Stop / start receiving that player's chat and actions (only for you). |
| `report` | `id`, `reason` | Tell the relay's operator. Kept by the relay. |
| `kick` | `id`, `token`, `minutes?` | Moderators only (relay's token): remove a player from the world for a while. |
| `leave` | — | Gone. |

From relay: `welcome` (your id, `relayKey`, a `snapshot`), `joined`, `moved`, `acted` (with `witness` for relay seeds), `said`, `left` (each with the player `id`), `snapshot` (everyone's current place, position, look), `ok`, `error`, `kicked`. Text is plain and escaped by the receiver. Reference: [`packages/relay`](../packages/relay).

Not part of the protocol: the reference relay's `record` / `recorded` messages (and `records` in snapshots) are a demo stand-in for Walrus, on only with `startRelay({ demoRecords: true })`.

Sui and Walrus are not real-time: only results that should last are written there.

### Relay witness

A relay-picked seed comes with `witness: { by, at, sig, target, world, verb }`: `by` is the relay's Ed25519 public key (raw, base64url, also sent in `welcome` as `relayKey`), `sig` is its signature (base64url) over these lines joined by `\n`:

```
continuum.witness/0
<world ref the players joined, e.g. suikoi/world:the-pond>
<player handle>
<verb>
<target thing id>
<seed>
<at, RFC 3339>
```

`verb` is the verb the seed was picked for (the fourth signed line). A witness without `verb` is read as `fish` (older relays only signed catches).

A take-out made from a relay seed copies the witness into `body.derive.witness`. Anyone can verify it (`verifyTakeoutWitness` in `packages/world`, WebCrypto): it proves *that relay* picked *that seed* for *that player*. Whether you trust the relay's key is your call, like an allowlist of portals.

### Trust

A witness proves which relay picked a seed, not that the relay is honest. Proposed for v0: each world names the relay key it trusts in its record (`body.relay: { url, key }`); allowlists later.

## Server mode (draft)

A player in server mode is `id@server`: the same `name@game` identity a link-portal pass carries, and the server's key can be the game key in its manifest ([0016](proposals/0016-crossover.md)). Proposal: [0010](proposals/0010-server-relay.md). In the reference relay behind `places` (`--places places.json`), with a reference game server (`packages/relay/bin/game-server.ts`). Clip: [`demo/portals/two-servers.mp4`](../demo/portals/two-servers.mp4). Step-by-step for your own server, in any engine: [mmo.md](mmo.md).

### How it works
- A **shared relay** runs one place: a world, named by its ref (e.g. `suikoi/world:the-pond`). It holds a list of the servers allowed in: `{ "schema": "continuum.place/0", "place": …, "servers": [{ "name": "birdpals", "key": "<public key>" }] }` (example: [`packages/relay/examples/places.json`](../packages/relay/examples/places.json)). Optional `"watch": false` turns [watching](#watch) off for that place.
- **Your server** keeps one connection to it (a WebSocket; see [Transport](#transport)) and signs everything it sends. Your clients never talk to the shared relay.
- Players are addressed `id@server` (`pip@pixel-hop`). An item from a shared roll belongs to the player's **home server**, which stores it its own way.
- Each server says which verbs it accepts from visitors. Visitors can always be seen (enter, exit, move); any other action only if its verb is on your list. Everything else is dropped, never an error.

### Keys
- Ed25519. Your **secret** is a 32-byte seed: keep it on the server only, never in a client or a repo.
- Your **public key** is 32 raw bytes, written as **base64url without padding** (43 characters). That's what goes in the place list, and what `relayKey` is.
- Reference: `node packages/relay/bin/game-server.ts --keygen <name>` prints a key file `{name, seed, key}` and the place-list entry; any engine can use that file. Godot: the editor's Project > Tools menu or `ContinuumServer.new_key`. C++: `ed25519_public_key(seed)`, `ed25519_sign`, `b64url_encode` in `ports/cpp/include/continuum.hpp`.

### What your server sends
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

### What the relay sends you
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

### Trust the shared relay's key
A witnessed seed is signed by the **shared relay**, not by your server. Anything that checks witnesses (your server, and your clients if they check) must trust `relayKey` from the shared relay's `welcome`. The reference game server passes it on to its own clients.

### Staying up
- **The relay pings every connection** every 10 s; one that hasn't answered the last ping is dropped, so a frozen server's players `exited` for everyone. Answer pings (WebSocket libraries do by default).
- **Ping the relay too**, and drop and reconnect when it stops answering: a frozen relay never closes your socket. When your line drops, every visitor you show has left: remove them all (they come back in the next `welcome`). The Godot `ContinuumServerLink` does both (`heartbeat`, `join_timeout`) and emits `exited` with `lost: true` for each visitor; the reference game server clears its visitors the same way.
- Only show a visitor's `moved`/`acted` after its `entered` (or the `welcome` list).
- Reconnect with backoff capped at 5 s, with some jitter, so many servers don't retry at once.

### Transport
The relay speaks WebSocket text frames (one JSON message per frame). A server needs: the HTTP upgrade handshake, masked client frames, text frames up to 16 KB, answering pings, and reconnecting. Many C++ MMOs only have UDP: use [`ports/cpp/include/continuum_ws.hpp`](../ports/cpp/include/continuum_ws.hpp) (one optional header, framing only: you give it a `send(bytes)` function and feed it what your socket reads; it answers pings and joins fragments), or your engine's or a library's client. A hosted relay will be `wss://` (TLS): use a TLS library, or a local TLS-terminating proxy (e.g. `stunnel`) and talk plain `ws://` to it.

## Watch

Watching needs no key and no server. Any connection sends `{"t": "watch", "place": "<world ref>"}` and gets `watching` (like `welcome`), then `entered`/`moved`/`exited` and `wave`s. It sends nothing else and is never shown. A single-player or client-only game can do this straight from the client. Try it: `npx -y github:codecustard/continuum watch --relay ws://127.0.0.1:8787 --place suikoi/world:the-pond` prints one JSON line per event. Godot: `link.start_watch(url, place_ref)`. MCP: `watch_place`.

**Watchers are anonymous and see every handle.** Nobody in the place can tell who is watching or how many. A watcher sees each player's address (`id@server`), handle, look and position, and every wave: treat that as public. A game whose players shouldn't be seen by strangers keeps watching off for its place.

Turning it off and capping it:
- **For one place:** its place list says `"watch": false`. Watch requests get `watching is off for this place`.
- **For the whole relay:** `--no-watch` (`watch: false`).
- **Caps:** at most 64 watchers per place (`--max-watchers`) and 4 per network address across all places (`--max-watchers-per-address`). Behind a proxy all watchers share its address: raise the cap or cap them in the proxy.

