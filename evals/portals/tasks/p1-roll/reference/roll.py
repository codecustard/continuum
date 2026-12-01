"""continuum.roll/0 in Python (docs/world.md "Outcome tables"). Integers only."""

def fnv1a32(s: str) -> int:
    h = 0x811C9DC5
    for b in s.encode("utf-8"):
        h ^= b
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h


def roll_table(world_ref: str, table_id: str, table: dict, seed: str) -> dict:
    key = f"{world_ref}|{table_id}|{seed}"
    h = lambda i: fnv1a32(f"{key}#{i}")
    entries = table["entries"]
    r = h(0) % sum(e["weight"] for e in entries)
    idx = 0
    while idx < len(entries) and r >= entries[idx]["weight"]:
        r -= entries[idx]["weight"]
        idx += 1
    e = entries[idx]
    out = {"entry": idx, "nothing": e.get("nothing") is True, "size": None, "variant": None, "thing": e.get("thing")}
    if "size" in e:
        out["size"] = e["size"]["min"] + h(1) % (e["size"]["max"] - e["size"]["min"] + 1)
    if e.get("variants"):
        out["variant"] = e["variants"][h(2) % len(e["variants"])]
    return out


def roll(world: dict, table_id: str, seed: str) -> dict:
    return roll_table(f"{world['game']}/world:{world['id']}", table_id, world["body"]["tables"][table_id], seed)
