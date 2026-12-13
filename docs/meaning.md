# Meaning tests: does your game draw what the record says?

**Library data, not spec:** the word lists here are versioned with the libraries. What's spec and what's a guess: [what-is-it.md](what-is-it.md).

A record says what a place or thing is: "a long low tunnel with rails", "a koi". A game can still draw it wrong: a tunnel under blue sky. Meaning tests catch that, the same way in every game.

## Use `meaning()` before you draw

Every library has one helper. It reads a place or a thing and returns what it understood:

| Library | Call |
| --- | --- |
| TypeScript (`packages/world`) | `meaning(place, world?)` |
| Godot (`godot/addons/continuum`) | `ContinuumMeaning.of(place, world)` |
| C++ (`ports/cpp/include/continuum_meaning.hpp`) | `continuum::meaning(place, &world)` |
| C# (`ports/csharp`) | `Meaning.Of(place, world)` |

```json
{ "setting": "underground", "lit": true, "night": false, "props": ["lanterns", "rails"], "like": null, "size_class": "large", "suggests": [] }
```

| Field | Values | Use it for |
| --- | --- | --- |
| `setting` | `underground`, `indoor`, `outdoor`, `water`, `sky`, `space`, `unknown` | the backdrop: rock, walls, sky, water, stars. `unknown`: draw your default |
| `lit` | `true`, `false`, `null` | light or dark. `null`: can't tell |
| `night` | `true`, `false` | stars, a dark sky |
| `props` | sorted list from `crates`, `crystals`, `doors`, `lanterns`, `rails`, `trees`, `underwater`, `water`, `windows` | details the words name, which you can add to the scene |
| `like` | a core noun or `null` | a place's `like` ([0012](proposals/0012-place-like.md)); a thing's `like`, or its `is` if that is a core noun |
| `size_class` | `tiny`, `small`, `medium`, `large`, `huge`, `null` | how big to draw it |
| `suggests` | sorted shared behavior words ([behaviors.json](../packages/world/vocab/behaviors.json)): a ghost → `fragile`, `phase` | which of your game's pieces could fit ([games.md](games.md)); a hint, never a rule |

The note is presentation only. Never send it anywhere as a fact. Record text is data: the helper only matches words from fixed lists, and nothing in a record can change those lists.

## How it reads

Words: the name and description are lowercased (ASCII), and anything other than a-z and 0-9 splits words. At most 64 words of the name and 400 of the description are read; for a place, also up to 64 of its things (64 words each). The word lists are in [`packages/world/vocab/meaning.json`](../packages/world/vocab/meaning.json). The Godot, C++ and C# copies are generated from that file (`node packages/world/bin/gen-meaning.ts`), so all four libraries read the same words.

`setting`, first match wins:
1. A place's `like` if it is a core place noun (0012).
2. A setting adjective in the name, then the description: `underground`, `underwater`, `floating`, `orbital`… ("Underwater tunnel" is water).
3. The last setting word in the name (the head noun): "Mine entrance" is outdoor, "The sea cave" is underground. If the name or description says the place is in something more enclosed ("a clearing **inside a cave**", "a garden **inside the old house**"), that wins: indoor beats outdoor, underground beats both.
4. With no setting word in the name: that same "inside" phrase, else the setting with the most words in the description ("sky" counts as outdoor here: "under a blue sky" is still outdoors). Ties go underground, water, indoor, space, outdoor. Space words: space, orbit, nebula, asteroid, galaxy, starship, wormhole, void… (a place with no core `like` for space reads as space from its words).
5. Otherwise `unknown`.

`lit`: a light word anywhere (lantern, torch, sunny…) means `true`; else a dark word or night means `false`; else underground means `false`, `unknown` means `null`, anything else `true`. `night`: night words in the place, or in the world's name ("The Night Market"). `size_class`: the place's `size`, else a thing's `size` component (metres: under 0.1 tiny, 0.5 small, 2 medium, 10 large), else from size words and the usual size. The usual size is that of the first noun with one (`size_by_noun`: a golem, troll or dragon is large; a rat, bat or slime is small), else a default for its `like` (creatures small, structures large). A size word as the last word is the size ("a Giant"). Before another word it is an adjective: its size, kept within one step of the usual size ("giant rat" medium, "large golem" large, "tiny dragon" medium). With no size word, the usual size. `suggests`: every behavior word one of whose `from` entries matches a word of the note (name, description, its things), or `like:`, `size:`, `setting:`, `prop:` of the note.

## The tests

**Layer 1, in CI (the one that matters).** Conformance section `meaning` ([cases/meaning.json](../conformance/cases/meaning.json)): 42 places and things whose answers were written by hand, in [`packages/world/fixtures/meaning.json`](../packages/world/fixtures/meaning.json). They cover plain cases (tunnel, pond, cellar), mixed ones (underwater tunnel, sunny clearing inside a cave), unknown words, missing descriptions and things. All four libraries must pass the same cases.

**Your own code instead of ours.** Write the note your game would act on for each case, and score it:

```
node evals/meaning/check.ts notes.json      # { "notes": [ { "name": "tunnel", "note": { "setting": "underground" } } ] }
```

Only the fields a case lists are checked. `evals/meaning/pixel-hop.ts` shows it on Pixel Hop: before #61 it drew everything outdoors (7/30 place settings; the tunnel failed). #61 used its own guess (21/30). Now it calls the shared helper (30/30).

**Layer 2, pixels (by hand, each release).** Screenshot each place in each of our games. Then ask a vision model, with the record's text given as data: "the record says: …; does this image match? yes or no, and why". Results: [evals/meaning/RESULTS.md](../evals/meaning/RESULTS.md).

**Layer 3, across games (by hand).** Show the same place from two games side by side and ask: "is this the same kind of place?". Results are in the same file.

No AI runs in CI, and the site makes no hosted calls.
