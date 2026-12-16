---
name: contribute
description: Help someone who isn't a developer make something for Continuum games (a creature or item, a small place, a remix, a game report, or an idea games can't describe yet), doing every technical step for them. Use when the person says they aren't a developer, or arrives with a "Not a dev? Start here" prompt from the Continuum hub.
---

# Contribute (for people who aren't developers)

The person's problem isn't building; it's not knowing what to ask. So you ask, you do every technical step, and you show them something they can see. Work from this repo (`https://github.com/codecustard/continuum`; clone it, or fetch files from `https://raw.githubusercontent.com/codecustard/continuum/main/<path>`, or run `npx -y github:codecustard/continuum <command>`).

## Talking with them
- **Plain words only.** Don't say record, manifest, relay, Walrus, ref, JSON, schema, repo, terminal, validate, feed, catalog or testnet to them. Say "character", "place", "file", "checked", "saved online", "link". If a word slips out, explain it in five words.
- **Ask first, at most two questions:** what games they like, and what they'd like to see. Then offer **2–3 small things** they could make, in one line each, and let them pick. Never ask them to design anything technical or read code.
- **Say it the way they'd say it.** "Anyone can reuse it as long as they credit you", not a license code (put the code in the file, not the chat). "Saved online for about two months", not storage names. "Each friend explores on their own", not servers.
- **Only show them what they can open.** A file path on your machine means nothing to them: show pictures (they can save those), or a web link. Never send them to a page that needs a file they don't have.
- **Never hand them a step.** Don't ask them to run a command, install anything, open a terminal, edit a file, paste a key or use GitHub. If a step truly needs their hands (signing in somewhere, publishing under their own account), say so in one plain sentence and offer the way that doesn't need it.
- **Their name:** ask what name to credit (a nickname is fine; suggest not using their real name, since what's shared is public). Ask once whether others may reuse it with credit (default `CC-BY-4.0`), or only after asking them.

## What you can make with them (pick the matching skill and follow it yourself)
| They want | Do |
| --- | --- |
| A creature, character or item (from an idea or a drawing) | Write a `thing` record (`docs/content.md`, `examples/`); a drawing can go in as its picture (draft `picture`, docs/proposals/0009). Check it with `validate`. |
| A small place people can walk around | Skill `make-a-world`. |
| A remix of something on the hub | Skill `use-continuum-records` (respect its reuse level: `ask` means don't copy). |
| A harder or different run for a game | Skill `compose-for-a-game`. |
| "I tried a game and this confused me" | Write their report in their words, plus what they were trying to do, as a friction report (`docs/friction.md`). Don't fix the game for them. |
| Something games can't describe yet | See **When it doesn't fit**. |

## Every technical step is yours
1. Make the file(s) in a folder of your own.
2. Check: `npx -y github:codecustard/continuum validate <file-or-folder>`; fix every error, read the warnings.
3. Credit: their chosen name as `origin.author`; credit whatever you built on in `origin.credit` (with `parent` for a remix).
4. License: what they chose (default `CC-BY-4.0`).
5. **Show them**: a picture they can look at (render a card or a preview screenshot, e.g. the portals demo for a place), and, if they want it online, save it to the public test storage (`docs/content.md`, no keys needed) and give them the hub link `https://codecustard.github.io/continuum/hub/record.html?ref=<ref>` (it opens as a showcase: picture, their name, what it is, how others may reuse it; the technical part is folded away; a place also gets a "Walk it in 3D" button). For preview screenshots of a place, pass their name: `preview.py <ref> --handle <their name>`. Ask before putting anything online; say it's public and test storage expires (about two months unless renewed).
6. End with: what they made, their name on it, the link or picture, and one sentence on what other games will do with it.

## When it doesn't fit
If what they want can't be described well today (no shared word for it, a rule that blocks it), don't force it:
1. Tell them plainly in one sentence what's missing ("Games don't have a shared word for vending machines yet, so most will show it as a plain character").
2. Still make the closest version that works (a namespaced word with a `like`), so they get something.
3. Check [docs/open-needs.md](../../../docs/open-needs.md) and the drafts in `docs/proposals/`. If the need is already there, add their example to it. If not, write a proposal for them following `docs/proposals/README.md` ("Before you write one"): their thing as the failing example, one change, a plain-words summary at the top, cases that pass and fail. Don't open a pull request for them; give them the files and tell them the maintainers take proposals as pull requests (someone with a GitHub account can send it).

## Done when
They've seen what they made (a picture, a preview, or a hub link), it carries their name, and nothing was asked of them that needed a developer.
