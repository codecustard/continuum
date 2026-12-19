# Outside collections (index mode)

The hub lists collections from games that never joined Continuum, the way any aggregator or explorer lists public data: each item's name, its picture linked from the source, the source's own short description, and a link back to the game. Names and descriptions show as the source has them.

- **Cheap, and still current.** Where a source can be read from the browser, pages draw from its saved list (`site/hub/outside/<source>.json`, rebuilt daily) and the browser asks once per visit only for items newer than that list (query calls only), then keeps the answer for the visit. Edits to existing items appear after the next daily rebuild. If the check fails, the source says the list may be out of date. Sources a browser can't read are shown from the daily list.
- **Nothing is copied.** Pictures are links to the source. The saved lists keep only names, short descriptions and picture addresses.
- **Nothing is a Continuum record.** Outside items aren't in `catalog.json`, and `add`/MCP don't see them.
- **Takedowns.** The hub footer says where to ask. Add an item's id to the source's `exclude`, or set `"hidden": true` on a source to take all of it off.

## The index service

`services/hub-index/` holds the index: every source, plus collections added because someone pasted their address into the Hub's search (a Ronin `0x…` contract or an ICP canister id). It runs as a Cloudflare Worker with D1 (or with Node for local runs and tests). It reads the first 15 items right then and the rest a little at a time from a 15-minute cron, keeps one entry per design where the collection has a type field, and skips sets with no names or pictures and numbered profile-picture sets with no game data. The Hub uses it when `index_url` in `site/hub/outside.json` is set and the service answers; otherwise it uses the lists built into the site. Setup: `services/hub-index/DEPLOY.md`.

## Cross-links

`site/hub/outside-links.mjs` (daily, after the lists; no network) writes `site/hub/outside/links.json`:
- **Similar in other games:** up to 3 items from other sources whose names match: every word of the shorter name is a word of the longer one (Wild Forest "Knight" ~ World of Goblox "Knight's Torc"; "Tank" doesn't match "Tankard"), skipping blueprints and books, closest first.
- **Could show up in:** our games whose manifests take that kind of thing (`eats[].from` with `like:<noun>`), linked to their hub page.

## Adding a source

A source is one entry in `site/hub/outside.json` plus an adapter in `site/hub/src/outside.js` with one method:

```js
list({ page, query }) → { items: [{ id, name, what, image, link }], total, live, more, fetched? }
```

Two adapters today: `icrc7` (an ICP collection; saved list plus one check per visit) and `list` (a daily list, for sources whose servers don't allow browser reads). The list builder (`site/hub/outside-snapshot.mjs`) has `icrc7` and `erc721-types` (one entry per type: random existing items via a public RPC's `tokenByIndex`, their public metadata, stopping once a long run finds no new type). A source can set `kind` (e.g. `unit`); otherwise the kind is the last word of the description.

Check: `node site/hub/outside-check.mjs` (shape, our own copy, no picture copies in the site), `node --test site/hub/outside.test.mjs`, `node site/hub/outside-links.mjs --check`.
