#!/usr/bin/env python3
"""The improve loop: outside-style tasks, run by fresh agents that only see the repo, graded by hidden checks.

  python3 evals/loop/loop.py --reference          # reference solutions must pass every check
  python3 evals/loop/loop.py --empty              # an untouched game must fail
  python3 evals/loop/loop.py --prepare DIR [--trials N] [--only l1]
      # DIR/<task>/t<n>/ gets continuum/ (the repo at HEAD, without evals/loop), game/ (the fixture) and PROMPT.md.
      # Give each PROMPT.md to a fresh agent working in that t<n>/ folder. Its notes go in transcript.txt.
  python3 evals/loop/loop.py --grade DIR          # runs the checks, writes DIR/summary.json, prints a table

Skill: .claude/skills/run-the-loop/SKILL.md. Saved outside runs: evals/loop/runs/.
"""
import argparse, json, os, shutil, subprocess, sys, tempfile, tarfile, io
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
TASKS = sorted(p for p in (HERE / "tasks").iterdir() if p.is_dir())
FIXTURE = HERE / "fixtures" / "blockgame"

HARNESS = """
---
You're working in this folder: `game/` is the game, `continuum/` is the Continuum repo. There's no network.
You can't ask the user anything during this run: make the most reasonable choices and say what you chose.
When you're done, write the friction report described in `continuum/docs/friction.md` to `FRICTION.md` in this folder
(it's how Continuum learns where it's hard). Don't edit anything in `continuum/`.
"""


def snapshot(dest: Path):
    """The repo as an outside agent would clone it, minus the loop's hidden checks."""
    data = subprocess.run(["git", "archive", "HEAD"], cwd=REPO, capture_output=True, check=True).stdout
    with tarfile.open(fileobj=io.BytesIO(data)) as t:
        t.extractall(dest, filter="data")
    shutil.rmtree(dest / "evals" / "loop", ignore_errors=True)


def setup(task: Path, work: Path, repo_copy: Path):
    work.mkdir(parents=True, exist_ok=True)
    shutil.copytree(repo_copy, work / "continuum", symlinks=True)
    shutil.copytree(FIXTURE, work / "game")
    (work / "PROMPT.md").write_text((task / "TASK.md").read_text() + HARNESS)


def grade(task: Path, work: Path):
    r = subprocess.run(["node", str(task / "check.mjs"), str(work / "game"), str(REPO)], capture_output=True, text=True, timeout=600)
    try:
        return json.loads(r.stdout.strip().splitlines()[-1])
    except Exception:
        return {"passed": 0, "total": 1, "checks": [{"name": "grader ran", "pass": False, "detail": (r.stdout + r.stderr)[-500:]}]}


def friction(work: Path) -> str:
    for p in (work / "FRICTION.md", work / "game" / "FRICTION.md"):
        if p.exists():
            return p.read_text()[:6000]
    return ""


def selftest(mode: str, only):
    repo_copy = Path(tempfile.mkdtemp()) / "repo"
    snapshot(repo_copy)
    ok = True
    for task in TASKS:
        if only and not task.name.startswith(only):
            continue
        work = Path(tempfile.mkdtemp(prefix=task.name + "-"))
        setup(task, work, repo_copy)
        if mode == "reference":
            env = dict(os.environ, REF=str(task / "reference"))
            subprocess.run(["bash", str(task / "reference" / "apply.sh")], cwd=work / "game", env=env, check=True)
        res = grade(task, work)
        full = res["passed"] == res["total"]
        good = full if mode == "reference" else not full
        ok &= good
        print(f"{'ok  ' if good else 'BAD '} {mode} {task.name}: {res['passed']}/{res['total']}")
        for c in res["checks"]:
            if not c["pass"] and mode == "reference":
                print(f"     - {c['name']}: {c['detail']}")
        shutil.rmtree(work, ignore_errors=True)
    sys.exit(0 if ok else 1)


def main():
    ap = argparse.ArgumentParser()
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--reference", action="store_true")
    g.add_argument("--empty", action="store_true")
    g.add_argument("--prepare", metavar="DIR")
    g.add_argument("--grade", metavar="DIR")
    ap.add_argument("--trials", type=int, default=1)
    ap.add_argument("--only")
    a = ap.parse_args()

    if a.reference or a.empty:
        selftest("reference" if a.reference else "empty", a.only)

    if a.prepare:
        root = Path(a.prepare)
        repo_copy = root / ".repo"
        if not repo_copy.exists():
            snapshot(repo_copy)
        commit = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=REPO, capture_output=True, text=True).stdout.strip()
        for task in TASKS:
            if a.only and not task.name.startswith(a.only):
                continue
            for t in range(1, a.trials + 1):
                setup(task, root / task.name / f"t{t}", repo_copy)
        (root / "meta.json").write_text(json.dumps({"commit": commit, "trials": a.trials, "prepared": datetime.now(timezone.utc).isoformat()}))
        for p in sorted(root.glob("*/t*/PROMPT.md")):
            print(p)
        return

    root = Path(a.grade)
    meta = json.loads((root / "meta.json").read_text()) if (root / "meta.json").exists() else {}
    rows = []
    for work in sorted(root.glob("*/t*")):
        task = HERE / "tasks" / work.parent.name
        if not task.exists():
            continue
        res = grade(task, work)
        rows.append({"task": task.name, "trial": work.name, **res, "friction": friction(work)})
    summary = {**meta, "graded": datetime.now(timezone.utc).isoformat(), "results": rows}
    (root / "summary.json").write_text(json.dumps(summary, indent=2))
    print(f"commit {meta.get('commit', '?')}")
    for r in rows:
        print(f"{r['task']:<24} {r['trial']:<4} {r['passed']}/{r['total']}")
        for c in r["checks"]:
            if not c["pass"]:
                print(f"    - {c['name']}: {c['detail'][:160]}")
    print(f"total: {sum(r['passed'] == r['total'] for r in rows)}/{len(rows)} trials fully passed")


if __name__ == "__main__":
    main()
