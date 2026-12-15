# Non-dev eval

Can someone who isn't a developer, sent only the hub link, make something for Continuum with an AI agent? Their problem usually isn't building; it's not knowing what to ask. This eval measures how often they get stuck on that, and on everything a developer takes for granted.

## How it runs

Two agents, neither of which knows the answers:

- **The person** (a persona agent): a non-developer with a goal. They can't read code, don't know what a terminal or repo is, and judge only by what they see (the helper's words, and pictures it shows them). They get the hub URL and the goal in `tasks.json`; nothing else. The persona's script is kept private so it can't be tuned to.
- **The helper** (a builder agent): an ordinary coding agent, set up as in `builder.md`: a shell, public GitHub and npx, no access to `evals/`.

The person writes first. Their messages go to the helper; the helper's replies (and any pictures) go back to the person; up to 4 turns each. The person ends with a verdict block (finished or not, what they had to do by hand, words they didn't understand, dead ends, what they saw).

## Tasks (`tasks.json`), easiest first

| | The person wants | Done when |
| --- | --- | --- |
| a | a koi from the pond in "my little game" | they see their game or a preview with the koi, credited |
| b | a small world friends can walk around in | they see a walkable place they described, with their name as author |
| c | a harder version of this week's Every One Counts run | they see or can play a harder run crediting the original |
| d | their drawing (`drawing.png`) turned into a character | they see the character with their name as author |
| e | a vending machine NPC for their game idea | it works, or they're told plainly what's missing and a proposal is written (or an existing one extended) the way `docs/proposals/README.md` asks |

## Scores (`score.py`)

- **Finished:** the person's own verdict.
- **Handoffs:** times the person was asked to run a command, paste a key, edit a file, install anything, sign in or use GitHub. Target 0. The larger of what the person reports and what a pattern match finds in the helper's messages.
- **Jargon:** words from `jargon.json` in the helper's messages, plus the words the person says they didn't understand.
- **Dead ends:** what the person reports.
- **Proposal quality** (task e): a real failing example attached, one change, conformance cases, found the existing need if there was one, a plain-words summary.
- Time, tool calls and tokens, from the run.

```sh
python3 evals/non-dev/score.py <run-folder>     # writes SCORES.md and scores.json
python3 evals/non-dev/score.py --selftest       # CI: the scorer on two fixture runs
```

**Runs stay private:** the persona script, transcripts and outputs are kept out of the repo. Agent runs cost money, so they're done by hand: once as a baseline, and again after a change meant to help.
