# What is it? Spec words and library guesses

A record says what a thing or place is in a few words. Some of those words are **spec**: every Continuum reader agrees on them, and the conformance kit checks them. The rest is **library data**: word lists the libraries ship to guess more from the text. Library data is versioned with the libraries, not the spec, and can change without a proposal.

| Layer | Fields or data | Where it's defined | Changes by |
| --- | --- | --- | --- |
| Spec | thing `is`, thing `like` (13 core nouns), place `like` (21 core places) | [vocabulary.md](vocabulary.md), [world.md](world.md), `continuum.vocab/0` | a proposal |
| Library data | `meaning()` word lists (settings, light, props, sizes) | `packages/world/vocab/meaning.json`, generated into every library | a library release |
| Library data | shared behaviour words and `suggests` | `packages/world/vocab/behaviors.json` | a library release |
| Tool data | `add` roles (`foe`, `npc`, `scenery`, `prop`) | `packages/add` | a tool release |

A game manifest's `suits` ([games.md](games.md)) names behaviour words, so it follows the library's list.

## The ladder

Read a thing or place from the top down; stop at the first step your game can use.

1. **`is`**: the exact word (`suikoi/koi`). If your game knows it, draw your own piece for it.
2. **`like`**: the closest core noun (`creature`) or core place (`dock`). Every game can draw these.
3. **`meaning()` guesses**: setting, light, props and size, read from the name and description. A guess, the same in every library.
4. **`suggests` hints**: behaviour words (`fly`, `swim`, `glow`) a composer may map onto a game's pieces. A hint, never a rule.

Only steps 1 and 2 are promises a record makes. Steps 3 and 4 are how a library reads the rest of its text.

## Three size scales

| Scale | Values | Where | Spec? |
| --- | --- | --- | --- |
| Place `size` | `small`, `medium`, `large` | each place in a world ([world.md](world.md)) | yes: a hint for scale, not a measurement |
| `size` component | `{ "value": 31, "unit": "cm" }` | a thing's components ([vocabulary.md](vocabulary.md#components)) | yes: a measurement |
| `size_class` | `tiny`, `small`, `medium`, `large`, `huge` | what `meaning()` returns ([meaning.md](meaning.md)) | no: library data |

How they map, as `meaning()` reads them:

| `size_class` | From a place `size` | From a `size` component (metres) |
| --- | --- | --- |
| `tiny` | | under 0.1 |
| `small` | `small` | 0.1 to under 0.5 |
| `medium` | `medium` | 0.5 to under 2 |
| `large` | `large` | 2 to under 10 |
| `huge` | | 10 or more |

With neither, `meaning()` guesses from size words and the usual size of the noun ([meaning.md](meaning.md)).
