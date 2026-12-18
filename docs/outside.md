# Outside collections (index mode)

The hub can list collections from games that never joined Continuum, the way a search engine lists pages: each item's name, its picture linked from the maker's site, the maker's short description, and a link back. That's all.

- **Read live.** The visitor's browser reads each source directly (query calls only), 20 at a time, with search by name. If the source can't be reached, the hub shows its last snapshot and says it may be out of date.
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

Today there's one adapter, `icrc7` (an ICP collection read with `icrc7_tokens` and `icrc7_token_metadata`). The snapshot builder (`site/hub/outside-snapshot.mjs`) reads the same source. This is presentation for the hub, not part of the spec.

Check: `node site/hub/outside-check.mjs` (CI: shape, wording, no picture copies in the site) and `node --test site/hub/outside.test.mjs` (the word filter).
