# Outside collections (index mode)

The hub can list collections from games that never joined Continuum, the way a search engine lists pages: each item's name, its picture linked from the maker's site, the maker's short description, and a link back. That's all.

- **Cheap, and still current.** Where a source can be read from the browser: Pages draw from the source's saved list (`site/hub/outside/<source>.json`, rebuilt daily). Once per visit the browser asks the source only for items newer than that list (query calls only; usually one call that returns nothing) and adds them. The result is kept for the visit, so paging and search make no calls. Edits to existing items appear after the next daily rebuild. If the check fails, the hub says the list may be out of date.
- **Nothing is copied.** Pictures are links to the maker's site. The snapshot (`site/hub/outside/<source>.json`, rebuilt daily) keeps only names, short descriptions and picture addresses.
- **Nothing is offered for reuse.** No Play, Remix, take-out, 3D walk, agent prompt or record page. Each source says "Ask the maker before using."
- **Nothing is a Continuum record.** Outside items aren't in `catalog.json`, and `add`/MCP don't see them.
- **Words.** Names or descriptions that use certain words aren't shown; the filter is `site/hub/src/outside-words.js`, applied when the page draws live text and when the snapshot is built.
- **Opt-out.** A maker can open an issue and the item comes off: add its id to the source's `exclude`. Set `"hidden": true` on a source to take all of it off in one change.

## Adding a source

A source is one entry in `site/hub/outside.json` plus an adapter in `site/hub/src/outside.js`. An adapter has one job:

```js
list({ page, query }) → { items: [{ id, name, what, image, link }], total, live, more, fetched? }
```

There are two adapters. `list` reads a list built daily, for sources a browser can't read directly (their server doesn't allow it); the builder kind `erc721-types` makes one entry per type by picking random existing items through a public RPC and reading their public metadata, stopping once a long run of picks finds no new type. `icrc7` (an ICP collection read with `icrc7_tokens` and `icrc7_token_metadata`). The saved list records `last_id`, the newest item number it scanned, so the check starts after it. The snapshot builder (`site/hub/outside-snapshot.mjs`) reads the same source. This is presentation for the hub, not part of the spec.

Check: `node site/hub/outside-check.mjs` (CI: shape, wording, no picture copies in the site) and `node --test site/hub/outside.test.mjs` (the word filter).
