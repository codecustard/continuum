"""Store a file in the demo canister: python3 demo/icp/put.py <file> <path-in-canister> [--network local].

Uses dfx (must be on PATH, the canister deployed with `dfx deploy records` from demo/icp).
Prints the icp: reference and the sha256 of the bytes stored.
"""
import argparse, base64, hashlib, os, subprocess, tempfile

ap = argparse.ArgumentParser()
ap.add_argument("file")
ap.add_argument("path")
ap.add_argument("--network", default="local")
a = ap.parse_args()
data = open(a.file, "rb").read()
arg = '("%s", blob "%s")' % (a.path, "".join("\\%02x" % b for b in data))
here = os.path.dirname(os.path.abspath(__file__))
with tempfile.NamedTemporaryFile("w", suffix=".did", delete=False) as f:
    f.write(arg)
subprocess.run(["dfx", "canister", "call", "--network", a.network, "records", "put", "--argument-file", f.name], cwd=here, check=True, capture_output=True)
cid = subprocess.run(["dfx", "canister", "id", "--network", a.network, "records"], cwd=here, check=True, capture_output=True, text=True).stdout.strip()
h = base64.urlsafe_b64encode(hashlib.sha256(data).digest()).rstrip(b"=").decode()
print(f"icp:{cid}/{a.path}#sha256-{h}  ({len(data)} bytes)")
