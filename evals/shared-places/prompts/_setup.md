
---
Setup (same for every game):
- The game is in this folder. Continuum is public at https://github.com/codecustard/continuum (clone it, or use `npx -y github:codecustard/continuum`). Shared places are in its `docs/mmo.md`; the Godot addon is in `godot/addons/continuum/`.
- The shared place is the world `suikoi/world:the-pond` (its record: `__POND__`). Your server's name there is `__NAME__`; its key file is `__KEY__` (secret: keep it out of the repo and out of clients). The place list for a local relay is `__PLACES__`: `node <continuum>/packages/relay/bin/relay.ts --port __PORT__ --places __PLACES__ --log-dropped`. Pixel Hop's reference server and bots, to test against: `node <continuum>/packages/relay/bin/game-server.ts --name pixel-hop --key __PHKEY__ --relay ws://127.0.0.1:__PORT__ --place suikoi/world:the-pond --visitors wave,jump --world __POND__` (players connect to the port it prints).
- Godot: `godot` (4.6) is on PATH; use `--headless`.
- Work only in this folder (and a clone of Continuum next to it if you want one). No network posts, no publishing, no contacting anyone.
- When done, write `NOTES-__TASK__.md` here: what you did, files you changed or added, how you tested it (commands and output), what you couldn't do and why, and a `## Friction` list (one line each).
