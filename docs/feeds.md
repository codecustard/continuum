# Feeds

A **feed** is one small JSON file that lists your game's published records. Put it next to them, register its URL once, and the [catalog](catalog.md) (and the hub) picks up every new or changed record each day, with no pull request per record.

## The file

`feed.json`, next to your records:

```json
{ "feed": "continuum.feed/0", "publisher": "Your name", "game": "your-game",
  "records": [ { "url": "beasts/wolf.json", "hash": "sha256-…" }, { "walrus": "<blobId>" }, { "ref": "sui:0x…" } ] }
```

- **Entries:** each one has exactly one of these:
  - `url`: https, or a path relative to the feed
  - `walrus`: a Walrus blob id
  - `ref`: `walrus:…` or `sui:…`
- **`hash`:** the sha256 of the record's exact bytes (base64url). **Required on every `url` entry** (what's behind a URL can change; the hash pins the version you listed), optional on `walrus` and `ref` entries. The writers below fill it in. A `url` entry without one, or a record whose bytes don't match it, is skipped.
- **Your game only:** every record must have the feed's `game`.
- **Limits:** 500 records and 1 MB per feed. Each record has the usual [limits](content.md#limits) (512 KB).

## Write one

Every writer below makes the same bytes for the same folder. Each one lists every `continuum.content/0` file under the folder, by relative path, with its hash:

| Where | Call |
|---|---|
| No install (Node) | `npx -y github:codecustard/continuum feed <folder> --publisher "Your name" --game your-game` |
| TypeScript (this repo) | `node packages/world/bin/write-feed.ts <folder> --publisher "Your name" --game your-game` |
| Godot | `ContinuumRecords.write_feed(folder, "Your name", "your-game")` |
| C++ | `continuum::write_feed(folder, "Your name", "your-game")` (`continuum_feed.hpp`) |
| C# | `Feed.Write(folder, "Your name", "your-game")` |

Write it again whenever records change: the hashes must match the files you publish.

## Check it

These check every record, feed and game manifest in a folder, and the feed's hashes against the files next to it:

- **Command line, no clone:** `npx -y github:codecustard/continuum validate <folder or files>`
- **Browser, nothing to run:** open the [record page](https://codecustard.github.io/continuum/hub/record.html) and drop the folder on it (or use "or a folder"). It runs the same check in the page, and nothing is uploaded.
- **In your engine:** the TS, Godot, C++ and C# record checks (`validate_thing_record`, `validate_world`, `validate_envelope`…) pass the same Reader and Publisher [conformance sections](../conformance/README.md#who-passes-what) as the reference, `credit` and `place-like` included. If you keep your own copy, run those cases against it, so your check and Continuum's can't drift apart.

## Get listed

1. Publish the folder (records and `feed.json`) anywhere with https: GitHub Pages, raw files, your site. Walrus works too.
2. Open one pull request that adds `{ "id": "your-game", "url": "https://…/feed.json", "publisher": "Your name", "game": "your-game" }` to [`catalog/feeds.json`](../catalog/feeds.json). This is the only review step.
3. After that, the daily pull fetches your feed and validates each record. It keeps the last good copy of anything that breaks later. Details: [catalog.md](catalog.md#get-listed).

**Publisher:** this is whoever hosts the feed. Name a game's original makers in each record's `origin.credit`, never as the publisher ([content.md](content.md)).
