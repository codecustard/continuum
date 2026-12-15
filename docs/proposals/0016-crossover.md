# 0016: Crossover: who you are and what travels

Status: **draft** (proposal and the reference: `packages/world/src/crossover.ts`, used by `packages/link-portal` and its demo) · Author: codecustard · Games that need it: any two games joined by a [link portal](../link-portals.md) or a relay portal that want to greet a visitor by name, or let them bring something home

> **In plain words:** A player could carry who they are from one game to another, and bring home what they won, without a shared account.

## Problem

A [link portal](../link-portals.md) can say `username=pip`, but anyone can type that. The receiving game can't tell whether this pip is the one from the pond, so it can't keep a save for them, greet them by their home name, or trust what they bring back. A visitor's catch from another world is a valid record, but nothing says that world's game made it.

The obvious fix, a shared account, is the thing to avoid: no central login, no game writing another game's save.

## Change

**The rule:** each game keeps its own save; only records travel. Identity is federated, like email: a player is `name@game`, and that game's key vouches for them.

| Stays at home | Travels |
| --- | --- |
| Save, level, currency, progress | **Identity:** a signed pass |
| | **Looks:** the avatar description (name, colour, speed, shape: the link-portal parameters) |
| | **Things brought or won:** records, by ref |

### 1. The game key, in the game manifest

A game names its Ed25519 public key in its [game manifest](../games.md) (`continuum.game/0`, served at `/.well-known/continuum.game.json`):

```json
{ "manifest": "continuum.game/0", "game": "pond", "name": "The pond", "key": "<raw Ed25519 public key, base64url, 43 characters>", "eats": [ … ], "check": { … } }
```

- Same key format as server mode's `--keygen` (raw, base64url); one key may serve both.
- Optional: a manifest without `key` still validates. A wrong-looking `key` is an error.
- The private half stays on the game's server. A game that signs in the browser has no real key.

### 2. The pass

A short signed claim, made by the player's home game for one trip:

```json
{ "v": "continuum.pass/0", "who": "pip@pond", "from": "pond", "to": "meadow",
  "carry": "walrus:QeBp…", "at": 1765713600, "exp": 1765713660, "nonce": "rT1x…", "sig": "…" }
```

| Field | Meaning |
| --- | --- |
| `who` | `name@game`; the part after `@` must equal `from` |
| `from` | The home game's id (its manifest's `game`) |
| `to` | The game it's for: its id or its origin (`https://meadow.example`) |
| `carry` | Optional: the record ref the player is carrying, bound to this trip |
| `at`, `exp` | Unix seconds; `exp - at` at most 120 |
| `nonce` | Random, base64url, at most 32 characters |
| `sig` | Ed25519 by the home game's key over these lines joined by `\n`: `continuum.pass/0`, `who`, `from`, `to`, `carry` (or empty), `at`, `exp`, `nonce` |

On a link portal it travels as one parameter, `pass` (the JSON, base64url, at most 1024 characters).

**The receiver** checks, in order: it parses (`malformed`), `from` is a game it accepts (`not-allowed`), `to` is one of its own names (`not-for-us`), it hasn't expired and isn't from the future beyond 30 s (`expired`), the sender's manifest can be found (`no-manifest`; by default `<origin of ref>/.well-known/continuum.game.json`, or the receiver's own list) and names a key (`no-key`), the signature verifies (`bad-signature`), and the nonce hasn't been seen before (`replayed`; spent only after the signature checks out). **Anything but a pass that checks out means the visitor is an anonymous guest, never an error.**

**The pass proves who sent you, not what you own.** `carry` in a pass means "the pond says pip left with this", nothing more; the record is still fetched and checked as [link-portals.md](../link-portals.md#carrying-a-record) says.

### 3. Relay portals and MMOs

Server mode ([0010](0010-server-relay.md)) already signs for its players: a player there is `id@server`, the same `name@game` identity, and the server's key in a place list is the game key in its manifest. MMOs sign their own players in however they like.

### 4. Guest saves (guidance, not spec)

A receiving game may keep a small save for a visitor, keyed by a verified `name@game` (what they built, where they stood). Without a pass that checks out, keep nothing for them. The guest save is the receiving game's own data and never goes back.

### 5. Bring-back

What a visitor wins becomes a [take-out](../takeout.md) record, as today. The world's game now also signs it: `body.derive.signed = { "game": "pond", "sig": "…" }`, Ed25519 by that game's key over `continuum.takeout-sig/0`, the game id, and the record's canonical JSON without `signed` (keys sorted at every level, no spaces; RFC 8785 for the values records use). It sits next to the relay witness that exists today and credits the world (`derive.from`) as before.

- The home game checks it with `verifyTakeoutSigner` against the signing game's manifest key, and decides what it means in its own game (like a figure that unlocks something different in each game).
- **Never trust an unsigned bring-back.** Older take-outs stay valid records; they just carry no game signature.

### 6. Signing in is per game

Each game signs players in however it likes, including keys the player holds. The pass is the only shared piece. Linking identities across games is the player's choice.

### 7. Allowlist

Each game chooses which games' passes and bring-backs it accepts: the same list as its portal list.

## Compatibility

- Records: nothing changes. `body.derive.signed` is a new optional field; readers that don't know it ignore it.
- Game manifests: `key` is optional.
- Link portals: `pass` is a new optional parameter; games that don't read it ignore it. It isn't sent back on return (a pass is for one trip).

## Conformance

Not yet: reference tests only (`packages/world/test/crossover.test.ts`: good pass, expired, wrong `to`, replayed nonce, wrong key, tampered field, unknown game, missing manifest key, not allowed; signed, tampered, unsigned and other-key take-outs). Cases join the kit with the Godot and C# versions (web exports, later).

## Open

- **Key rotation and revocation:** a manifest names one key today; passes signed with an old key fail after it changes. A `keys` list with dates, later.
- **Copies:** non-scarce things can be copied freely (a pass or take-out doesn't make them scarce). **Scarce things** (one per player, tradable) need an ownership layer: later, after two games take things in.
- **Several games on one origin** can't each serve `/.well-known/continuum.game.json`; the receiver's own list of manifests covers it (the demo does this).
- **Canonical JSON** in other languages: they need the same key sorting and number format.

## Alternatives

- **A shared account service:** a single point of failure and control, and every game writes to it. No.
- **Trusting `username`:** anyone can type it.
- **Signing the whole URL:** breaks the browser-jam convention for games that don't know Continuum; one extra parameter keeps them compatible.
