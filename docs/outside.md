# Outside collections (index mode)

The hub can list a collection from a game that never joined Continuum, the way a search engine lists pages: the item's name, its picture linked from the maker's site, the maker's short description, and a link back. That's all.

- **Nothing is copied.** Pictures are links to the maker's site. `site/hub/outside.json` keeps a sha256 of each picture as it looked when listed, only to notice changes.
- **Nothing is offered for reuse.** No Play, Remix, take-out, 3D walk, agent prompt or record page. Each collection says "Ask the maker before using."
- **Nothing is a Continuum record.** Outside items aren't in `catalog.json`, aren't stored anywhere, and `add`/MCP don't see them.
- **Opt-out.** A maker can open an issue and the item comes off. Set `"hidden": true` on a collection to take all of it off in one change.

Check: `node site/hub/outside-check.mjs` (CI: shape, wording, no picture copies in the site). Add `--rehash` to re-fetch the pictures and list any that changed.
