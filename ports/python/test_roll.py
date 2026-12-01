import json, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from continuum_roll import fnv1a32, roll

root = pathlib.Path(__file__).resolve().parents[2]
pond = json.loads((root / "packages/world/fixtures/pond.world.json").read_text())
golden = json.loads((root / "packages/world/test/golden/pond-catch.json").read_text())

assert fnv1a32("") == 0x811C9DC5 and fnv1a32("a") == 0xE40C292C and fnv1a32("foobar") == 0xBF9CF968
bad = 0
for c in golden["cases"]:
    o = roll(pond, golden["table"], c["seed"])
    if (o["entry"], o["size"], o["variant"]) != (c["entry"], c["size"], c["variant"]):
        bad += 1
        print("MISMATCH", repr(c["seed"][:30]), o["entry"], o["size"], o["variant"], "expected", c["entry"], c["size"], c["variant"])
print(f"python: {len(golden['cases']) - bad}/{len(golden['cases'])} golden cases match")
sys.exit(1 if bad else 0)
