# 0010: Server mode for the relay

Status: **draft** (proposal, conformance, and the reference: `packages/relay` with `places`, plus a reference game server) · Author: codecustard · Games that need it: MMOs and virtual worlds with their own authoritative server (a C++ voxel MMO already on Continuum; MMO kits)

## Problem

Today's [relay](../relay.md) has each player's **client** connect to it. A real MMO won't allow that: its server is the authority, and its clients don't talk to outside servers. So an MMO can load other games' worlds and things, but its players can't meet players from other games in a shared place.

## Change

The relay also accepts **game servers**. A game server joins a shared place and speaks for many of its players, the way mail servers carry mail for their users. Clients never connect to the relay in this mode; the existing client mode stays for web demos.

### Who may join: the place list

A shared place has a list of the servers allowed in it:

```json
{ "schema": "continuum.place/0", "place": "suikoi/world:the-pond",
  "servers": [ { "name": "birdpals", "key": "<Ed25519 public key, raw, base64url>" },
               { "name": "pixel-hop", "key": "…" } ] }
```

The relay operator loads it. (Later the world record can name it, the parked "world names its relay key" idea; this is its smallest form.) `name` is a slug; it is how players from that server are addressed.

### Every message is signed

A server sends one envelope per message:

```json
{ "v": "continuum.server/0", "place": "suikoi/world:the-pond", "from": "birdpals", "n": 12,
  "at": "2026-12-08T20:00:00Z", "body": "{\"t\":\"move\",\"player\":\"pip\",\"place\":\"dock\",\"at\":{\"x\":0.5,\"y\":0.6}}",
  "sig": "<Ed25519 signature, base64url>" }
```

- `body` is the message as JSON **text**, signed as sent, so nobody has to agree on how to re-serialize JSON.
- `n` counts up per server, per connection: a relay drops an envelope whose `n` isn't above the last one it accepted on that connection. A server that reconnects (or restarts) may start again at 0.
- `sig` signs these lines joined by `\n` (`serverMessage`):

```
continuum.server/0
<place>
<from>
<n>
<at>
<body>
```

A relay checks every envelope it receives in this order and stops at the first failure: **malformed** (shape, body over 8 KB) · **unsigned** · **wrong-place** · **unknown-server** (not in the place list) · **bad-signature** · **replay** · **bad-body** (not a JSON object with a string `t`). Reference: `checkServerEnvelope` in `packages/world`; C++: `check_server_envelope`.

The relay's messages to a server are **not** signed envelopes: they are plain JSON on that server's own connection, which it trusts as its line to the relay. The one signed thing in them is a witness (signed by the relay's key, `relayKey` in `welcome`).

### Messages (bodies)

From a server, about its own players (ids are local: `pip`):

| `t` | Fields | Meaning |
| --- | --- | --- |
| `join` | `visitors` (verbs), `nonce` | This server is here, and these are the verbs it accepts from visitors. `nonce` is the relay's for this connection ([amendment](#amendment-dec-11-accepted-dec-12-watchers-and-fresh-joins)). |
| `enter` / `exit` | `player`, `handle`, `look?` | One of its players arrives in / leaves the shared place. |
| `move` | `player`, `place`, `at` | As in client mode. |
| `act` | `player`, `verb`, `target`, `seed?`, `result?` | As in client mode; `seed: "relay"` asks for a witnessed seed. |
| `leave` | — | The server leaves (all its players exit). |

From the relay to a server (plain JSON on that server's connection; `player` is an **address**, `pip@birdpals`, from `playerAddress`):

| `t` | Fields | When |
| --- | --- | --- |
| `hello` | `nonce` | Sent on connect, before anything else. Sign it into your `join`. |
| `welcome` | `place`, `relayKey` (raw Ed25519 public key, base64url), `servers` (names), `players` (each as in `entered`) | Answer to `join`. |
| `entered` | `player`, `handle`, `look`, `place`, `at` | Another server's player arrived (`place`/`at` are null until it moves). |
| `moved` | `player`, `handle`, `place`, `at` | It moved. |
| `exited` | `player` | It left (also sent for each of a server's players when that server leaves or drops). |
| `acted` | `player`, `handle`, `verb`, `target`, `place`, `seed?`, `witness?`, `result?` | Only if your visitor rules list `verb`. To the home server it also comes back with `home: true` (and its `req`, if the act had one). |
| `error` | `error` | Your envelope was refused (the check names above) or a message was wrong (`join first`, `move needs a player of yours, place and at`, …). |

A relay-picked seed is witnessed exactly as in client mode ([relay witness](../relay.md#relay-witness)), with the address as the handle.

### Results go home

The item from a witnessed result belongs to the player's **home server** (`homeServer("pip@birdpals")` → `birdpals`), which stores it its own way. Every server can re-roll the witnessed seed with the world's table and gets the same outcome, so all of them show the same catch.

### Visitor rules

Each server says which verbs it accepts from visitors (`visitors` in `join`; at most 32). For a message about a visitor (`visitorAction`):

- `enter`, `exit`, `move` always **apply**: visitors can always be seen.
- `act` **applies** only if its verb is listed. Not listed: **ignore** (e.g. `attack`, `birdpals/trade`).
- Anything else: **ignore**. Never an error.

The relay doesn't forward an `act` to a server whose rules don't list its verb, and a server applies its own rules again on what it receives.

## Amendment (Dec 11, accepted Dec 12): watchers and fresh joins

Status: **accepted** (HQ, Dec 12) as the current relay protocol; 0010 as a whole stays a draft standard. `--allow-legacy-join` stays off by default. Reference relay, Godot addon, TS/Godot/C++/C# helpers, conformance cases.

### Watch: listen-only, no key

The cheapest way for a game to show a shared place: a connection **with no key** sends `{t: "watch", place, verbs?}` (plain JSON) and joins that place **read-only**.

- It gets `watching` (as `welcome`: `place`, `relayKey`, `servers`, `players`), then every `entered`, `moved`, `exited`, and `acted` for the verbs it listed (default `["wave"]`). Never a result sent home.
- It can send nothing more: any other message gets `error: "a watcher sends nothing"` and goes nowhere.
- It is **never shown**: not in `welcome.players`, not in `servers`, never `entered`. Servers can't tell it is there.
- The relay operator can turn watching off (`--no-watch`: `error: "watching is off on this relay"`) and caps watchers per place (`--max-watchers`, default 64: `error: "too many watchers"`).
- Added Dec 12 (audit): a place list can turn watching off for its place (`"watch": false`: `error: "watching is off for this place"`), and the relay caps watchers per network address across places (`--max-watchers-per-address`, default 4: `error: "too many watchers from your address"`). Watchers are anonymous and see every handle in the place.
- No per-install keys and no companion server: a single-player or client-only game can show who is in the place. To be **seen**, a game still needs a game server and a key.

### Fresh joins: a nonce per connection

Without this, a captured `join` envelope could be replayed on a new connection (counters restart per connection).

- On connect the relay sends `{t: "hello", nonce}` (16 random bytes, base64url).
- The server's `join` body carries that `nonce` (`joinBody(visitors, nonce)`), and the envelope's `at` must be within **60 s** of the relay's clock.
- Otherwise the relay answers `error: "stale-join"` and forgets the connection's counter (`checkJoin`).
- **Old servers** (no `nonce`): refused unless the relay runs with `--allow-legacy-join` (off by default). A server waits up to ~1.5 s for `hello` and joins without a nonce if none comes, so it still works with an old relay.

### Also in this amendment (library behavior, not wire format)

- Reconnect backoff caps at **5 s** (was 30 s), with ±20% jitter.
- A visitor that enters before its first move (`place: null`) is shown at the world's arrival door (`spawnSpot`: the first unlinked door in the start place) until it moves, never invisible.
- `canTravel(link, opens)`: true only if the game declared it can open that world (exact refs, `<game>/*`, `walrus:*`, `sui:*`, `*`); otherwise draw the door as a sign ([world.md](../world.md#links-portals)).

Conformance: `server-relay` groups `join` (9 cases: window edges, another connection's nonce, legacy) and `travel` (10 cases). Tests: `packages/relay/test/server-mode.test.ts` (a replayed join on a fresh socket is refused; legacy flag; watch sees but is never shown, can't send, off and capped), `godot/tests/server_link_live.gd` (a Godot watcher; the unplaced visitor).

## Compatibility

- Client mode is unchanged; a relay may run both. A server-mode envelope sent to a client-mode relay is rejected as an unknown message.
- A server that doesn't know a verb or message ignores it.
- Records are unchanged: this is live play only. Nothing is written to Walrus or Sui.

## Conformance

New section `server-relay` (28 cases, generated from the reference): the signed text, each envelope check (including unsigned, unknown server, wrong key, changed body, replay), visitor rules (a verb outside them is ignored), addresses and home servers, and the same seed rolling the same outcome for two servers. Passes: reference (`packages/world`), the C++ header (`ports/cpp`), the C# library (`ports/csharp`) and the Godot addon (pure GDScript), each with its own Ed25519.

## Reference

- **Shared relay:** `startRelay({ places: [placeList] })` (`node packages/relay/bin/relay.ts --places places.json`). Checks every envelope, forwards presence to all servers, forwards an `act` only to servers whose visitor rules list its verb, and sends the result home (`home: true`, with the server's `req`).
- **Reference game server:** `startGameServer` in `packages/relay/src/game-server.ts` (`node packages/relay/bin/game-server.ts --keygen <name>` makes its key and place-list entry). Its own players connect to it with the ordinary client protocol (so the web demos work unchanged); it signs and forwards them to the shared place, shows other servers' players as visitors (`<id>@<server>`), checks its visitor rules again, and stores a witnessed result for its own player (rolled with the place's table) at home.
- Clip: [`demo/portals/two-servers.mp4`](../../demo/portals/two-servers.mp4) (27 s): three processes (the shared relay and two game servers, one running Cozy Island, the other Pixel Hop); Pip, on Pixel Hop's server, shows up in Cozy Island as a visitor; one relay-signed catch is seen in both games, checked by both servers, and stored at Pip's home server. Made with `demo/portals/scripts/render-two-servers.py`.
- Guide: [`docs/mmo.md`](../mmo.md).
- Tests: `packages/relay/test/server-mode.test.ts` (two servers meet; an `emote` outside one server's rules never reaches it; one witnessed catch seen by both, verified, stored only at home; unsigned, unknown and replayed messages refused).

## Not in this proposal

A hosted relay, accounts, cross-server trading, anything on chain, and relay-to-relay links.

## Alternatives

- **Let clients connect anyway** (today's mode). Fine for web games; MMOs won't open their clients to an outside server.
- **Sign canonical JSON** instead of JSON text: needs every language to agree on serialization. Signing the text as sent is simpler.
- **Mutual TLS** between servers and relay: proves the connection, not each message, and doesn't help a server check what the relay forwarded.
