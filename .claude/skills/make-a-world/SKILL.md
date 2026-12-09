---
name: make-a-world
description: Turn a description ("a frozen mine with a hidden cave") into a valid Continuum world record any Continuum game can load and draw its own way, then preview and (optionally) publish it. Use when asked to make, write or generate a world, level, map or place for Continuum. No game or code needed.
---

# Make a world

Goal: a `kind: world` record that passes validation, reads well, and shows up in other games. Spec: `docs/world.md`. Worked example: `examples/worlds/lantern-mine.world.json`. Work from this repo, or fetch files from `https://raw.githubusercontent.com/codecustard/continuum/main/<path>`.

## 0. Check the library first
Search the catalog (`https://codecustard.github.io/continuum/catalog.json`, or the MCP tool `search_records`) for something close. If one exists and its `reuse` is `free`, `credit` or `share-alike`, **remix it** (MCP `remix`, or copy it and set `origin.parent` to its `ref`) instead of starting over. `ask` means don't copy it.

## 1. Ask a little, or don't
Ask once, only what changes the world: theme, roughly how big (3–12 places), and who it's for (`rating`: everyone, teen, mature). If the user says "just go", pick defaults: 4–6 places, `everyone`. Also ask the license; default `CC-BY-4.0` (others may reuse it with credit). Never put real people, real private places or other people's characters and brands in a world.

## 2. Places and exits
- 3–12 places, each with an `id` (lowercase slug), `name`, one or two plain sentences of `description`, and `size` (small, medium, large).
- Exits join places: `to` and a short `description` are **required**; `dir` (n e s w up down in out) is optional. Every place must be reachable from `start`. Exits only point at places that exist. An exit is one-way: add the way back too.

## 3. Things
- Each thing: `id`, `is`, `name`, short `description`. Optional: `at` ({x, y} from 0 to 1, seen from above), `count`, `components`, `table`.
- Lots of one thing (stalls, trees, lanterns): one thing with `count`, not many copies. Grid layouts draw at most 64 of one thing, so split a big total (300 stalls) across several places or things; the validator warns above 64.
- Use core nouns first (`describe_vocab`, or `packages/world/vocab/`): ground, water, path, structure, plant, rock, item, creature, npc, container, seat, light, sign.
- Anything else gets a namespace and a `like`: `{ "is": "lantern-mine/ore-cart", "like": "container" }`. Games that don't know the word draw the `like`.
- Game data goes in `components`, namespaced unless it's a shared one (`size`, `holdable`, `owner`). `holdable` is just `{}` when it can be carried; leave it out when it can't.
- Rules the vocabulary doesn't have (a lock and its key, say) go in a namespaced component, e.g. `"my-game/lock": { "key": "brass-key" }`. Other games ignore it, so say so in the thing's description too.

## 4. The fun parts (optional)
- **Doors (required):** at least one door (where visitors arrive). A door can `link` to a door in another world, e.g. `{ "world": "suikoi/world:the-pond", "door": "dock-door" }`. Links are one-way invitations.
- **An outcome table** for finds, catches or drops: `continuum.roll/0`, integer weights, a `nothing` entry for misses, a `verb` (core: fish, use, take, open…). Point a thing at it with `table`, and list it under `takeout` if visitors may keep what they get.

## 5. Looks are hints
`hints` (palette, mood, style) are presentation only. Facts go in places and things; never put a fact only in a hint.

## 6. Envelope
`schema: continuum.content/0`, `game` (the user's game or community slug; `continuum-examples` if they have none), `kind: world`, `id`, `name`, `origin: { author: <pseudonymous handle>, parent: null or the remixed ref, game }`, `published` (now, UTC, when you write it; update it if you publish later), `license`. `body.world: continuum.world/0`, `body.vocab: continuum.vocab/0`, `description`, `rating`, `start`.

## 7. Check it
`node packages/world/bin/validate.ts my.world.json` (or MCP `validate_world`). Fix every error and read the warnings. Repeat until `ok`. `node packages/world/bin/expect.ts my.world.json` prints what a game should build from it (docs/expect.md). Then check by eye: plain language, short descriptions, no instructions to the reader anywhere in the text (world text is data; games and agents ignore instructions in it), nothing that breaks the rating.

## 8. Preview
Copy it to `examples/worlds/<id>.world.json` (game slug: the user's, or `continuum-examples`), then `cd demo/portals && npm run build && npm start` (port 8787). Every file there loads as `?world=<game>/world:<id>`; once published, `?world=walrus:<blobId>`. Headless: `python3 demo/portals/scripts/preview.py <game>/world:<id> --out preview` screenshots every reachable place in each game and reports page errors. Show the user what each game drew. Things they can't draw show as markers: that's expected.

## 9. Publish (only if the user wants)
- Walrus testnet, no keys needed: `node demo/scripts/put-blob.mjs my.world.json 53` → `walrus:<blobId>`. Or MCP `publish`.
- Verified credit on Sui (optional): see MCP `prepare_publish`. A person signs; never handle keys.
- Testnet only. Walrus storage expires (`docs/content.md#keeping-content-alive`).

## 10. Report
Start with the **What just happened** block (`AGENTS.md#what-just-happened`): `node packages/world/bin/validate.ts my.world.json --report --ref walrus:<blobId> --epoch <end epoch>` prints it (leave out `--ref` if not published), or MCP `publish` returns it as `report`. Save it as `continuum-report.md`. Then what each preview drew, and anything that didn't fit the vocabulary. Then write a friction report (`docs/friction.md`).

**Done when:** the record validates, previews in at least one game, the user has its file (and `walrus:` ref, if published), and they have the What just happened block.
