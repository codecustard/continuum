---
name: run-the-loop
description: Improve Continuum from evidence - run the loop's outside-style tasks with fresh agents that only see the repo, grade them, read their friction reports, fix the docs/skills/spec on a branch, rerun, and report before/after. Use when asked to "run the loop", "improve the repo", or after a new outside friction report.
---

# Run the loop

Goal: find where an outside agent gets stuck using Continuum, fix the cause in this repo, and prove the fix helps. Read `evals/loop/README.md` first.

1. **Check the harness.** `python3 evals/loop/loop.py --reference` and `--empty` must both say `ok`. If not, fix the harness first.
2. **Fold in new outside runs.** For each new friction report or outside run (Discord, issue, PR), add `evals/loop/runs/<date>-<game>-<goal>.md`. If it shows a kind of task the loop lacks, add one (README "Adding a task").
3. **Baseline.** `python3 evals/loop/loop.py --prepare /tmp/loop-base --trials 2` on main. For each `PROMPT.md`, start a **fresh** agent (a subagent with no conversation context; never yourself) with: "Work only inside `<that t<n> folder>`. Do what PROMPT.md there says." Run them in parallel and wait for all. Then `--grade /tmp/loop-base`.
4. **Diagnose.** For each failed check and each friction line, name the cause as a file and section in this repo (`AGENTS.md#…`, `docs/layout.md#…`, a skill, `ports/cpp`). Prefer causes that show up in more than one trial or task. A failure that's the agent's own slip, with nothing in the repo that would have prevented it, is not a fix target.
5. **Fix on a branch** (`loop/<date>`): the smallest change to docs, skills, ports or spec that removes each cause. Never edit `evals/loop/tasks/*/check.mjs` to make a trial pass. Spec behavior changes go through a proposal (skill: propose-a-spec-change). Run the repo's checks (AGENTS.md "Checks").
6. **Rerun** the failed tasks from the branch (commit first: `--prepare` takes `HEAD`) with the same number of fresh trials, and grade.
7. **Report** to the user, short:
   - before → after per task (`l1 1/2 → 2/2`), the checks that changed;
   - each fix: file, what changed, which failure or friction line it answers;
   - friction left open, and anything that needs their decision.
   Open a PR from the branch; the user merges. Add a line to the run's file in `evals/loop/runs/` if it came from outside.

Costs the user's plan usage: about one agent per trial. Default 2 trials per task; ask before going above 4.
