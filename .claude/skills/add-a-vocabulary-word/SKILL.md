---
name: add-a-vocabulary-word
description: Add or promote a shared noun, verb or component in Continuum's vocabulary (continuum.vocab), following the grow-from-use rule. Use when a game needs a word other games should understand, or several games already use the same namespaced word.
---

# Add a vocabulary word

Rules are in `docs/vocabulary.md` ("Rules" and "Versioning"). The key one: **a word is promoted to the core when three unrelated games use the same extension word for the same idea.** Until then, use it namespaced (`yourgame/word`); that works today with no change here.

## Is it ready?
- Three unrelated games (different authors) ship the same namespaced word with the same meaning. Link each (record, repo or world on Walrus).
- It describes **meaning** ("water", "seat", "holdable"), not presentation or one game's mechanic.
- It doesn't overlap an existing word. Check `packages/world/vocab/continuum.vocab.0.json`; if it's close to one, use `like` instead.

## Steps
1. Add the word to `packages/world/vocab/continuum.vocab.0.json` (additions only within `/0`) with a one-line meaning; for a component, its data shape.
2. Add it to the right table in `docs/vocabulary.md` and a dated line under "Changes".
3. Tests in `packages/world/test/`: a world using the bare word validates; the namespaced forms keep validating.
4. Regenerate the conformance kit (`node conformance/generate.ts`) if any case changes, and run `node conformance/runners/reference.ts`.
5. PR description: the three games and links. Mention any engine you updated to map the new word.

Not ready yet? Keep the namespaced word, and list your game as a user in an issue so the count is visible.
