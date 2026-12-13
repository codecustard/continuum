---
name: add-an-open-data-source
description: Turn a game's public data (an API or published data files) into Continuum records with a continuum.source/0 mapping, so games and agents can read a game that never joined Continuum. Use when asked to "add <game> as an open-data source", "map <game>'s data to Continuum", or "make <game>'s items readable as records".
---

# Add an open-data source

Goal: one `<game>.source.json` mapping that the shared runner turns into valid `thing` records, with the right license and credit. Format and rules: [`packages/source/README.md`](https://raw.githubusercontent.com/codecustard/continuum/main/packages/source/README.md). Worked example: [`examples/sources/lantern-shop.source.json`](https://raw.githubusercontent.com/codecustard/continuum/main/examples/sources/lantern-shop.source.json). Work from a clone of this repo.

## 1. Find the data and its license (stop if either is unclear)
- Public, read-only, the game's own: an open API, or data files the game publishes (e.g. JSON in its public repo). Not game-client files, not anything behind a login, no player names or ids.
- Find the data license. Open license (CC-BY, CC-BY-SA, CC0, MIT…): use its SPDX id; descriptions may come from the data. No license: `LicenseRef-<Game>-facts`, facts only (names, numbers), write your own descriptions, no art.
- Write down the credit line: game, maker, license, and "not affiliated with or endorsed by <maker>" if the maker didn't join.

## 2. Look at a few rows
Fetch one page or file, and note: the list path, paging, a stable id field, the name field, a category field, and 3–6 useful numbers. Pick a small slice first (one category or one file).

## 3. Write the mapping
- `id_from` stable and lowercase; `is` namespaced (`<game>/<category|slug>`); `like` a core noun via a value map (items `item`, buildings `structure`, monsters/animals `creature`, people `npc`, ore/stone `rock`, plants `plant`).
- `description`: one plain sentence from facts. `components`: the numbers, namespaced (`<game>/stats`), units in field names (`weight_g`, `volume_ml`).
- `link`: the exact URL of the row's source.
- `like` is required (a core noun). Anything the mapping can't say (decoding, graphs, worlds): a hook module passed with `--hooks`. Keep it the exception.

## 4. Run and check, until clean
```
node packages/source/bin/source.ts <game>.source.json --check
node packages/source/bin/source.ts <game>.source.json --out out/<game> --sample 20
node packages/world/bin/validate.ts out/<game>
```
Read some records yourself: names right, descriptions true, numbers in the right fields, `like` sensible. Then run without `--sample`. Every record must validate; "left out" rows need a reason.

## 5. Try it as a user
`npx -y github:codecustard/continuum search <words> --catalog out/<game>/catalog.json`, and `add` one record into a scratch folder (it will stop for "ask" licenses: that's correct).

## 6. Report
Mapping path, record counts per feed, validate result, license + credit, what didn't fit (no core noun, no license, data the mapping couldn't express), and time spent. Keep it private: publishing records made from someone else's game is the human's decision about its IP and license.
