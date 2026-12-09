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
- `n` counts up per server; a relay drops an envelope whose `n` isn't above the last one it accepted from that server.
- `sig` signs these lines joined by `\n` (`serverMessage`):

```
continuum.server/0
<place>
<from>
<n>
<at>
<body>
```

A relay (and any server receiving relayed messages) checks in this order and stops at the first failure: **malformed** (shape, body over 8 KB) · **unsigned** · **wrong-place** · **unknown-server** (not in the place list) · **bad-signature** · **replay** · **bad-body** (not a JSON object with a string `t`). Reference: `checkServerEnvelope` in `packages/world`.

### Messages (bodies)

From a server, about its own players (ids are local: `pip`):

| `t` | Fields | Meaning |
| --- | --- | --- |
| `join` | `visitors` (verbs) | This server is here, and these are the verbs it accepts from visitors. |
| `enter` / `exit` | `player`, `handle`, `look?` | One of its players arrives in / leaves the shared place. |
| `move` | `player`, `place`, `at` | As in client mode. |
| `act` | `player`, `verb`, `target`, `seed?`, `result?` | As in client mode; `seed: "relay"` asks for a witnessed seed. |
| `leave` | — | The server leaves (all its players exit). |

From the relay, to every server in the place: the same messages with `player` as an **address**, `pip@birdpals` (`playerAddress`). A relay-picked seed is witnessed exactly as today ([relay witness](../relay.md#relay-witness)), with the address as the handle.

### Results go home

The item from a witnessed result belongs to the player's **home server** (`homeServer("pip@birdpals")` → `birdpals`), which stores it its own way. Every server can re-roll the witnessed seed with the world's table and gets the same outcome, so all of them show the same catch.

### Visitor rules

Each server says which verbs it accepts from visitors (`visitors` in `join`; at most 32). For a message about a visitor (`visitorAction`):

- `enter`, `exit`, `move` always **apply**: visitors can always be seen.
- `act` **applies** only if its verb is listed. Not listed: **ignore** (e.g. `attack`, `birdpals/trade`).
- Anything else: **ignore**. Never an error.

The relay doesn't forward an `act` to a server whose rules don't list its verb, and a server applies its own rules again on what it receives.

## Compatibility

- Client mode is unchanged; a relay may run both. A server-mode envelope sent to a client-mode relay is rejected as an unknown message.
- A server that doesn't know a verb or message ignores it.
- Records are unchanged: this is live play only. Nothing is written to Walrus or Sui.

## Conformance

New section `server-relay` (28 cases, generated from the reference): the signed text, each envelope check (including unsigned, unknown server, wrong key, changed body, replay), visitor rules (a verb outside them is ignored), addresses and home servers, and the same seed rolling the same outcome for two servers. Passes: reference (`packages/world`). Second implementation: wanted (C++ or Godot, for an MMO server).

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
