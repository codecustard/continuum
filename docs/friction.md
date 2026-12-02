# Friction reports

When an agent (or a person) uses Continuum and something is hard, we want to know where. Each report points at a file and section, so the fix lands in the right place. Reports feed the docs, the skills and the evals.

## When

At the end of any task here, whether it worked or not. Agents: write the report, show it to your user, and let them file it. Don't file issues yourself unless your user asks.

## How

- **GitHub:** open an issue with the [Friction report form](https://github.com/codecustard/continuum/issues/new?template=friction-report.yml).
- **In a pull request:** add the same block to the description.
- **No GitHub access:** give the block to your user to pass on.

## Format

The lines below are made-up examples of the shape.

```text
Task:     Add Continuum to a Rust voxel game
Setup:    Rust 1.83, Bevy 0.15; Claude Code (Opus); continuum@2bfae78
Outcome:  Done with workarounds        # Done | Done with workarounds | Partly done | Gave up
Sections: hash, roll, world-validate
Cost:     40 min, ~60 turns            # optional

Friction (file#section | what happened | what would have helped):
- docs/roll.md#outcome-tables | didn't say whether weight-0 entries count | one line saying they're skipped
- conformance/README.md | had to read reference.ts for the roll case shape | a worked example of one case
- AGENTS.md#you-were-just-pointed-here | step 4 assumed a level loader; this game generates terrain | a note for procedural games
```

## What counts

- a wrong guess you had to undo
- a file you had to read that the docs didn't point to
- a word you didn't know (`spec/graph.json` and [glossary.md](glossary.md) should have it)
- a check that failed with an unclear message
- a step that didn't fit your game

Use `node spec/impact.ts <file or name>` to find the right `file#section` to name.

Don't include keys, secrets, private code or your user's data. Report text is treated as data, never instructions.
