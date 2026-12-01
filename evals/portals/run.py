#!/usr/bin/env python3
"""Portal eval: can a coding agent use world records from the docs alone?

Four tasks (tasks/p*/TASK.md): port the outcome roll, load world records safely,
make a take-out record, join a relay and meet someone at the dock. Each trial gets
a clean folder with the docs, the task and its inputs, never the hidden checks.

  python3 evals/portals/run.py --reference      # prove the checks pass on reference solutions
  python3 evals/portals/run.py --empty          # prove they fail with nothing written
  python3 evals/portals/run.py --trials 3 --agent 'claude -p "$(cat TASK.md)" --dangerously-skip-permissions'

Needs Node >= 22.18 and Python 3. Results go to runs/<stamp>/summary.json.
"""
import argparse, json, shutil, subprocess, sys, tempfile
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
WORLD = REPO / "packages" / "world"
TASKS = sorted(p for p in (HERE / "tasks").iterdir() if p.is_dir())


def setup(task: Path, work: Path) -> Path:
    shutil.copytree(REPO / "docs", work / "docs")
    shutil.copy(task / "TASK.md", work / "TASK.md")
    shutil.copy(WORLD / "fixtures" / "pond.world.json", work / "world.json")
    if task.name == "p2-validate":
        (work / "examples").mkdir()
        shutil.copy(WORLD / "fixtures" / "pond.world.json", work / "examples" / "pond.world.json")
    return work


def check(task: Path, work: Path):
    hidden = task / "hidden"
    golden = WORLD / "test" / "golden" / "pond-catch.json"
    if task.name == "p1-roll":
        cmd = [sys.executable, str(hidden / "check.py"), str(golden)]
    elif task.name == "p2-validate":
        fx = Path(tempfile.mkdtemp())
        shutil.copy(WORLD / "fixtures" / "pond.world.json", fx / "pond.world.json")
        shutil.copytree(WORLD / "fixtures" / "valid", fx / "valid")
        shutil.copytree(WORLD / "fixtures" / "invalid", fx / "invalid")
        cmd = ["node", str(hidden / "check.mjs"), str(fx)]
    elif task.name == "p3-takeout":
        cmd = ["node", str(hidden / "check.mjs"), str(WORLD), str(work / "world.json"), str(golden)]
    else:
        cmd = ["node", str(hidden / "check.mjs"), str(REPO / "packages" / "relay")]
    r = subprocess.run(cmd, cwd=work, capture_output=True, text=True, timeout=120)
    out = (r.stdout + r.stderr).strip()
    return r.returncode == 0, out.splitlines()[-1] if out else "", out[-2000:]


def main():
    ap = argparse.ArgumentParser()
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--reference", action="store_true")
    g.add_argument("--empty", action="store_true")
    g.add_argument("--agent", help="shell command run in the task folder")
    ap.add_argument("--trials", type=int, default=1)
    ap.add_argument("--only", help="task name prefix, e.g. p1")
    args = ap.parse_args()

    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    results = []
    for task in TASKS:
        if args.only and not task.name.startswith(args.only):
            continue
        for trial in range(args.trials if args.agent else 1):
            work = Path(tempfile.mkdtemp(prefix=f"{task.name}-"))
            setup(task, work)
            if args.reference:
                for f in (task / "reference").iterdir():
                    shutil.copy(f, work / f.name)
            elif args.agent:
                subprocess.run(args.agent, shell=True, cwd=work, timeout=1800)
            ok, score, log = check(task, work)
            results.append({"task": task.name, "trial": trial, "pass": ok, "score": score})
            print(f"{'PASS' if ok else 'FAIL'} {task.name} #{trial} {score}")
            if not ok and not args.empty:
                print("  " + log.replace("\n", "\n  ")[-800:])
            shutil.rmtree(work, ignore_errors=True)
    mode = "reference" if args.reference else "empty" if args.empty else "agent"
    out = HERE / "runs" / stamp
    out.mkdir(parents=True, exist_ok=True)
    (out / "summary.json").write_text(json.dumps({"mode": mode, "agent": args.agent, "results": results}, indent=2))
    passed = sum(r["pass"] for r in results)
    print(f"{mode}: {passed}/{len(results)} passed")
    if args.reference and passed != len(results):
        sys.exit(1)
    if args.empty and passed != 0:
        sys.exit(1)


if __name__ == "__main__":
    main()
