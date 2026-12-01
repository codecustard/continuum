import json, sys, pathlib
sys.path.insert(0, ".")
from roll import roll, fnv1a32
g = json.loads(pathlib.Path(sys.argv[1]).read_text())
w = json.loads(pathlib.Path("world.json").read_text())
assert fnv1a32("foobar") == 0xBF9CF968
bad = [c["seed"] for c in g["cases"] if (lambda o: (o["entry"], o["size"], o["variant"]) != (c["entry"], c["size"], c["variant"]))(roll(w, g["table"], c["seed"]))]
print(f"{len(g['cases']) - len(bad)}/{len(g['cases'])}")
sys.exit(1 if bad else 0)
