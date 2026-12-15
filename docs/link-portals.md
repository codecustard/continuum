# Link portals

There are two kinds of portal in Continuum:

- A **link portal** sends the player's browser to another game's URL with a few query parameters. No relay and no server. This page.
- A **relay portal** keeps you in your own game; the other world and its players come to you over the relay ([relay.md](relay.md), [portals demo](portals-demo.md)).

A link portal carries a player's look and, optionally, one record. It doesn't carry live players: nobody else is there with you, and nothing is shared after you arrive. For a place where players from different games meet, use a relay portal.

Reference: [`packages/link-portal`](../packages/link-portal) (TypeScript, plus a drop-in browser script `dist/link-portal.js`). Demo: [`demo/link-portals`](../demo/link-portals).

## The parameters

Link portals read the portal parameters that browser game jams already use (the Vibe Jam portal convention), unchanged, so games built for that convention work as they are. Continuum adds one parameter, `carry`.

| Parameter | Meaning | What the reference does with it |
| --- | --- | --- |
| `portal` | `true` when the player came through a portal | Read as a yes/no |
| `ref` | The URL of the game the player came from | Kept only if it's `http:` or `https:`, with no user name or password, up to 512 characters. Used for the return portal |
| `username` | The player's name | Control characters removed, cut to 32 characters. Show it as text, never as HTML |
| `color` | The player's colour: hex (`ff8800`, `#f80`) or a name (`red`, `green`, `yellow`, …) | Hex becomes `#rrggbb`; names from a short list; anything else is dropped |
| `speed` | Metres per second | A number, clamped to 0–100 |
| `avatar_url` | A picture of the player | Kept only if it's `https:` (same rules as `ref`). Loading it is your choice: a URL can track who loads it |
| `team` | Team or faction | Like `username` |
| `hp` | Health | Clamped to 1–100 |
| `speed_x`, `speed_y`, `speed_z` | Velocity, metres per second | Clamped to −100–100 |
| `rotation_x`, `rotation_y`, `rotation_z` | Rotation, radians | Clamped to −2π–2π |
| `carry` | **Continuum:** a record the player brings | See [Carrying a record](#carrying-a-record) |
| `pass` | **Continuum (draft [0016](proposals/0016-crossover.md)):** who sent you, signed by your home game | base64url, at most 1024 characters; checked with `verifyPass`. Never sent back on return |

Other parameters ride along so the way back can return them all: up to 16, names of letters, digits and `_`, values cut to 128 characters. Don't act on them.

No parameter is required. A game must work with none of them.

## Arriving

When a page loads with `portal=true`:

1. **Spawn right away.** No start screen, no name prompt: the player walked in, so put them in the game.
2. **Use what they brought.** Their name, colour and speed, if your game has those.
3. **Put a return portal where they arrive**, when there's a `ref`. Walking into it goes back to `ref` with every parameter returned, and with `ref` set to your own URL, so they can come back again.

```js
import { readPortal, returnUrl, exitUrl, loadCarry } from './link-portal.js';
const here = location.origin + location.pathname;
const arrived = readPortal(location.search);        // sanitized; never throws
const back = returnUrl(arrived, here);               // null if they didn't come through a portal
// walking into your own exit:
location.href = exitUrl('https://other.example/play', { username: 'pip', color: '#ff8800', carry: 'walrus:…' }, here);
```

## Carrying a record

`carry` holds a record ref: `walrus:<blob id>`, `sui:0x…` (a ContentRef), or `https://…`, using only the [safe ref characters](content.md#refs-and-urls-safe-characters). It may end in a pin, `#sha256-<hash>` ([0015](proposals/0015-pinned-refs.md)): the hash of the record's exact bytes.

The receiving game must never trust the URL alone:

1. Fetch the record through the normal fetch path (`loadCarry` does this; [content.md](content.md#reading-a-record)).
2. Refuse it if the answer is over the size cap, if a pin doesn't match the bytes, or if it isn't a valid record.
3. If it's good, show it **with its credit**: the author, the license, and `origin.credit`.
4. If anything fails, the player arrives empty-handed. Never an error screen.

A carried record proves only that the record exists and is valid. It doesn't prove the player owns it or won it: treat it as "they're showing you this". What your game does with it (show it, let them keep a copy, ignore it) is up to you and the record's license.

## Who sent you: the pass

`username` is whatever the URL says. To greet a visitor as `pip@pond` for real, the pond's server signs a **pass** for the trip (draft [0016](proposals/0016-crossover.md)): who, from which game, to which game, what they carry, valid for at most 120 seconds, usable once. The receiver checks it against the pond's game key (named in its [game manifest](games.md)). Anything that doesn't check out means an anonymous guest, never an error. A pass proves who sent you, not what you own.

```js
import { verifyPass, NonceCache, manifestUrl } from './link-portal.js';
const seen = new NonceCache();
const who = await verifyPass(arrived.pass, { self: ['meadow', location.origin], seen, allow: ['pond'],
  manifestFor: async (game) => (await fetch(manifestUrl(arrived.ref))).json() });
// who.ok ? greet who.who : treat as a guest
```

## Safety

- Every parameter is untrusted: show text as text, clamp numbers, and never put a parameter into HTML, a script or a shell.
- Only follow `ref` back to `http:`/`https:`. `javascript:`, `data:` and relative URLs are dropped.
- Your own exits: link only to games you choose (an allowlist), the same way you'd choose relay portals.

## What's not here yet

- Engine versions (Godot, Unity, C#) for web exports are planned.
- A hosted list of games that link to each other isn't part of this.
