"""Runs the conformance kit against the Python port (ports/python): sections hash, roll and license.

    python3 conformance/runners/python.py
"""
import json, pathlib, sys

root = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root.parent / "ports/python"))
from continuum_roll import fnv1a32, roll  # noqa: E402
from continuum_license import is_license, reuse_of  # noqa: E402

load = lambda p: json.loads((root / p).read_text(encoding="utf-8"))
fail = 0


def report(section, results):
    global fail
    bad = results.count(False)
    fail += bad
    print(f"{'FAIL' if bad else 'pass'}  {section}: {len(results) - bad}/{len(results)}")


report("hash", [fnv1a32(c["input"]) == c["expect"] for c in load("cases/hash.json")["cases"]])
res = []
for c in load("cases/roll.json")["cases"]:
    o = roll(load(c["input"]["world"]), c["input"]["table"], c["input"]["seed"])
    e = c["expect"]
    res.append(o["entry"] == e["entry"] and o["size"] == e["size"] and o["variant"] == e["variant"])
report("roll", res)
report("license", [is_license(c["input"]) == c["expect"]["valid"] and reuse_of(c["input"]) == c["expect"]["reuse"] for c in load("cases/license.json")["cases"]])
for s in ["world-validate", "ed25519", "witness-message", "takeout"]:
    print(f"skip  {s}: not implemented in this port")
sys.exit(1 if fail else 0)
