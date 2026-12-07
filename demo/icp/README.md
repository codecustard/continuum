# Records on the Internet Computer (demo)

Shows that a Continuum record doesn't depend on Walrus or Sui: the same bytes, served from an Internet Computer canister, load and validate the same. Uses draft proposal [0001](../../docs/proposals/0001-content-hash-and-bindings.md)'s `icp:<canister-id>/<path>` reference, so readers only accept it when opted in (`CONTINUUM_DRAFTS=0001`).

- `src/main.mo`: a Motoko canister that stores files (`put`, first caller is the owner) and serves them with `http_request` (GET, CORS open).
- `put.py <file> <path>`: stores a file and prints its `icp:…#sha256-…` reference.

Local replica only (no cycles, nothing on mainnet). Needs [dfx](https://github.com/dfinity/sdk/releases) on your PATH.

```sh
cd demo/icp
dfx start --clean --background --pocketic
dfx deploy records
python3 put.py ../../catalog/records/7ObMe79Xh5kZoi1gC6pcLpaeahRCSd1Ivqum78zPirI.json lantern-mine.world.json
curl http://<canister-id>.raw.localhost:4943/lantern-mine.world.json | sha256sum   # same as the Walrus snapshot
```

Readers:
- MCP / reference loader: `CONTINUUM_DRAFTS=0001 CONTINUUM_ICP_GATEWAY='http://{id}.raw.localhost:4943'` (default gateway `https://{id}.raw.icp0.io`). A `#sha256-…` suffix is checked against the bytes.
- Hub: `CONTINUUM_DRAFTS=0001 CONTINUUM_ICP_GATEWAY=… CATALOG_OUT=/tmp/c.json node catalog/build.ts`, then `CATALOG_OUT=/tmp/c.json HUB_OUT=<dir>/hub/hub.json node catalog/hub.ts`. Records listed in `catalog/icp-demo.json` whose canister bytes hash the same as the Walrus snapshot get an "Also on ICP" tag. The public catalog is built without the flag, so it doesn't change.

`*.localhost` names resolve in browsers; for Node, add `127.0.0.1 <canister-id>.raw.localhost` to `/etc/hosts`. The `?canisterId=` form needs certified responses, which this demo doesn't do; use the `raw` name.
