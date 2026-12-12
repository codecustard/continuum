# Evals

Checks that Continuum is easy to use correctly, by people and by AI coding agents. Agents that run them are cold: they see only the public repo and `npx`, never this folder.

| Eval | Question it answers | Needs |
| --- | --- | --- |
| [loop/](loop/README.md) | Can an outside agent connect a real game (C++ block game: show the pond, share a sculpture), and what should we fix when it can't? | Node, Python 3, a C++17 compiler |
| [integration/](integration/README.md) | Can an agent make real open-source games composable (manifest, bring records in, put records out, round trip), fast and correctly? | Node, Python 3; Godot 4.6 for live runs |
| [shared-places/](shared-places/run.py) | Can two real games' servers share a place through the relay, each drawing the other's players? | Node, Python 3, Godot 4.6 |
| [portals/](portals/run.py) | From the docs alone, can an agent port the roll, load worlds safely, make a take-out, and meet someone at the dock? | Node 22.18+, Python 3 |
| [meaning/](meaning/RESULTS.md) | Does `meaning()` read places and things the way a person would? | Node, Python 3 |

Archived in [`archive/`](archive/) (the Sui-first tasks they tested are optional now): `agent/` (Move integration) and `docs-qa/` (newcomer questions).

A failure usually points at the docs or the API, not the agent. Fix those first.

## How we run evals

Following [Anthropic's guide to agent evals](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents):

- **Several trials per task.** Agents vary run to run; one result says little. Default 5.
- **Clean start every trial.** Fresh temp folder; nothing carries over.
- **Grade the result, not the path.** Hidden tests and checks look at what was built, not how.
- **Code graders first.** Tests, schema and static checks; a model judge only for free-text answers.
- **Prove each task is solvable** (reference solutions pass) **and graders catch mistakes** (empty or broken solutions fail).
- **Read transcripts.** A score isn't trusted until a few failures and passes have been read. A failure can be the grader's fault.
- **0% over many trials means a broken task or grader,** not a weak agent. Check that first.
- **Compare like with like.** Same model, label and trial count; the summary records the commit.
- **Regression vs capability.** Reference and broken runs are regression checks and must stay at 100% / 0%. Agent runs are capability checks; a task that agents always pass can become a regression check.
- **Agents shouldn't see the answers.** With `--dangerously-skip-permissions` an agent can read the whole disk, including `tasks/*/reference` and `hidden`. For scores that count, run the agent in a container or on a machine without this repo checked out, and check transcripts for peeking.

## When to run

- Loop and integration: after a change to the docs, skills, CLI or libraries that outside agents use. Run on request, not on a schedule.
- Shared places: after a change to the relay, server mode or a library's server link.
- Portals: after a change to rolls, take-outs, world validation or the relay's peer mode.
- Meaning: after a change to the meaning word lists.
- Integration and shared-places run outputs are not committed.
