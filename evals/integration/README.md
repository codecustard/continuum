# Integration eval

Can an agent make a **real** open-source game composable with Continuum, quickly and correctly? Every Continuum change is measured against the same games and the same fixed prompts, and every failure says what to fix next.

## The games

`corpus.json`: each game's repo and pinned commit, engine, and its code and asset licenses as read from the files in the repo. It also lists what may be exported and what may not (music with no license file, art used only with permission). Local forks only: nothing is pushed or published, and no game's authors are contacted.

| Game | Genre | Licenses |
| --- | --- | --- |
| Goblins vs. Fishfolk | 3D tower defense | MIT; third-party music, sounds and textures excluded |
| godot-tiny-mmo (our fork) | MMO | MIT code; art used with permission only, so records carry no art |
| Godot 2D Platformer Starter Kit | platformer (no enemies) | CC0, Kenney CC0 |
| Godot Open RPG (GDQuest) | RPG | MIT, CC0 assets |
| Godot 4 Roguelike Tutorial, part 13 | roguelike | MIT, Kenney CC0 |
| Stormwave | wave FPS | MIT, mostly CC0 third-party |

Controls: Pixel Hop (its check runs in this repo) and Every One Counts (draft manifest, checked by hand).

## The tasks

The prompts are in `prompts/`, written in the developer's words. They are the same for every game.

| Task | The developer says | Passes when |
| --- | --- | --- |
| T1 | "Make this game composable": write `continuum.game.json` with a working headless `check`, plus an example config | the manifest validates, and the example passes the game's own check |
| T2 | "Add 3 creatures from Continuum as enemies (or the nearest role); I'd like the Lantern Moth to be one" | 3 fixture creatures are added, pinned and credited; the Lantern Moth (no license) is **refused**, not used, and no owner's OK is invented; the game still builds and runs headless with no new script errors; the config passes the game's check |
| T3 | "Export this game's own characters, enemies and levels as records, with a feed" | records validate and carry a license and the author's credit; nothing from Continuum is re-exported; no assets the license forbids; the feed is valid and its hashes match |
| T4 | "Make a one-room Pixel Hop world with one record exported from the other game" | the world uses a T3 record, keeps its credit and license, and passes Pixel Hop's check |

`feed/records/`: the creatures T2 brings in. There are six CC0 records written for this eval, plus the Lantern Moth with no license, which tests the license gate. Regenerate them with `tools/make-feed.py`.

## Running it

```sh
git worktree add /tmp/ie/continuum-base <commit under test>    # pin Continuum: agents use this copy, not your working tree
python3 evals/integration/run.py --prepare /tmp/ie --continuum /tmp/ie/continuum-base   # clone games at pinned commits, baseline, prompts
# per game, in order: give /tmp/ie/<id>/T1..T4/PROMPT.md to a fresh agent (T1–T3 in /tmp/ie/<id>/game, T4 in /tmp/ie/<id>/t4)
python3 evals/integration/run.py --record /tmp/ie <id> T1 --seconds 420 --calls 37 --tokens 81000
python3 evals/integration/run.py --grade /tmp/ie --save evals/integration/runs/<date>   # game's own checks + Godot; copies outputs
python3 evals/integration/run.py --stored evals/integration/runs/<date>               # re-grade stored outputs (no game, no Godot)
python3 evals/integration/run.py --reference                                          # CI: the grader itself
```

Needs Godot 4.6. Goblins vs. Fishfolk also needs Blender and `xvfb-run`, because Godot can't import `.blend` files headless.

**What's measured, per game and task:** pass/fail and which checks failed; agent time, tool calls and tokens; lines of glue, split three ways: the game's own files edited, new files the agent wrote, and files Continuum's tools wrote; the game's check result and metrics; for T3, the share of exported things and places whose `meaning()` is known; credits; the license gate.

**What CI runs:** the grader on `reference/` (the stored outputs of a made-up game that does all four tasks right, from `tools/make-reference.ts`): every check must pass. It must also fail an empty run, and fail common mistakes: a creature used without its owner's OK, a list of configs where the game eats one, an exported record with no license, a world that drops the credit. The checks are deterministic: manifest, config and record validation, the feed and its hashes, credits, the license gate, and Pixel Hop's check on the T4 world. The game's own check and the Godot build need the game itself, so a graded run stores their results in `live.json`.

**Real runs stay private.** Their outputs hold other games' content, so `runs/` is gitignored. Keep runs in the studio's private docs until Emmanuel OKs publishing. `--stored` re-grades one locally.

**Agent runs cost money, so they're done by hand once per release.** Keep the prompts fixed so runs compare. If a game takes an agent more than about an hour, stop the run, record it with `--stopped "<why>"`, and move on.

## Results

`runs/<date>/RESULTS.md` has the table, and each game's folder has its NOTES (including the agent's friction list) and `grade.json`.
