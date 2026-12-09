# Live play: the relay

**Status: draft, version 0.** Optional. Players in different engines meet in the same world through a small WebSocket relay. **An engine can support worlds without the relay:** load, draw, roll and take out all work offline. Part of the [world record](world.md) spec; the roll it seeds: [roll.md](roll.md); take-outs it witnesses: [takeout.md](takeout.md).

Reference: [`packages/relay`](../packages/relay) (Node, `ws`), or the in-browser relay in [`demo/portals`](../demo/portals) for static hosting.

## Messages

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

## Relay witness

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

## Trust

A witness proves which relay picked a seed, not that the relay is honest. Proposed for v0: each world names the relay key it trusts in its record (`body.relay: { url, key }`); allowlists later.

## Server mode (draft)

For games with their own authoritative server (MMOs): the server, not each client, joins a shared place and speaks for its players, signing every message; players are addressed as `pip@birdpals`; each server says which verbs it accepts from visitors; results go to the player's home server. Proposal: [0010](proposals/0010-server-relay.md). In the reference relay behind `places` (`--places places.json`), with a reference game server (`packages/relay/bin/game-server.ts`). Guide for your own server: [mmo.md](mmo.md).
