# The improve loop

Outside-style tasks, done by fresh agents that only see the repo, graded by hidden checks. Failures and friction reports point at what to fix in the docs, skills or spec. Run it by hand, on demand: no API key, no schedule.

| Task | The user says | Passes when |
|---|---|---|
| `l1-show-the-pond` | "Add Continuum to this game… when I run `/continuum pond`, the pond should show up." | It builds; the world has water, a dock, lights, plants, fish; its `build.json` passes `expect --check` with layout; the report matches the blocks; a `continuum-report.md` (What just happened) with all five lines; a friction report exists. |
| `l2-share-a-sculpture` | "…players share their sculptures so other games can show them." | A valid `kind: thing` record in `shared/` with a license, the player credited, and a `model` pointing at a real `.vox` with the right scale; a `continuum-report.md` naming it and its credit; a friction report exists. |

The game is `fixtures/blockgame/` (Plotblock: C++17, no dependencies, prints its world to `world.dump`). Each task has `TASK.md` (what the user types), `check.mjs` (hidden from the agent) and `reference/` (proves the checks can pass).

```sh
python3 evals/loop/loop.py --reference        # every check passes on the reference solutions (CI)
python3 evals/loop/loop.py --empty            # an untouched game fails (CI)
python3 evals/loop/loop.py --prepare /tmp/loop --trials 2
#   give each /tmp/loop/<task>/t<n>/PROMPT.md to a fresh agent working in that folder
python3 evals/loop/loop.py --grade /tmp/loop  # table + /tmp/loop/summary.json (incl. each FRICTION.md)
```

The whole procedure, including fixing and rerunning: [.claude/skills/run-the-loop/SKILL.md](../../.claude/skills/run-the-loop/SKILL.md).

## Saved runs

`runs/` keeps every outside run worth learning from (who, goal, what happened, friction, what it became). A new outside friction report → a new file here → often a new task.

## Adding a task

`tasks/<id>/TASK.md` in the user's words (no hints a real user wouldn't give), `check.mjs` (prints `{passed,total,checks}` as its last line; see `lib.mjs`), and a `reference/apply.sh` that makes it pass. Both `--reference` and `--empty` must come out right.
