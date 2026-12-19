# Deploying the hub index (Cloudflare Worker)

The hub index runs as a Cloudflare Worker on the free plan, with a D1 database and a Cron Trigger. It answers `https://hub.suikoi.life`. It's read-only: public RPC and metadata reads, no keys, no transactions.

Run these from `services/hub-index/` on a machine with the repo, Node 22 and `npm ci` done at the repo root (for the ICP reader); `npx wrangler@4` fetches wrangler. You need to be signed in to the Cloudflare account that has the `suikoi.life` zone (`npx wrangler@4 login`).

## 1. Config (once)
```sh
cp wrangler.example.toml wrangler.toml       # wrangler.toml is git-ignored; don't commit it
npx wrangler@4 d1 create hub-index             # prints a database_id
```
Paste that `database_id` into `wrangler.toml`. Nothing else needs to change. The custom domain `hub.suikoi.life` and the cron (every 15 minutes) are already in it.

## 2. Database (once)
```sh
npx wrangler@4 d1 migrations apply hub-index --remote
node seed.mjs --sql > seed.sql               # the Hub's built lists: World of Goblox, Wild Forest (~3,450 rows)
npx wrangler@4 d1 execute hub-index --remote --file seed.sql
```

## 3. Deploy
```sh
npx wrangler@4 deploy
```
Cloudflare creates the DNS record and certificate for `hub.suikoi.life`. Wait a minute or two for the certificate.

## 4. Check
```sh
curl -s https://hub.suikoi.life/health                       # {"ok":true}
curl -s "https://hub.suikoi.life/search?q=knight" | head -c 300
curl -s "https://hub.suikoi.life/search?q=0xa038c593115f6fcd673f6833e15462b475994879" | head -c 300
npx wrangler@4 tail                                            # live logs, incl. the cron
```

## 5. Turn it on in the Hub
Set `"index_url": "https://hub.suikoi.life"` in `site/hub/outside.json` and push to main (Pages redeploys). If the Worker is down, the Hub uses the lists built into the site. To turn it off, set `index_url` back to `""`.

## Updating
Pull, then `npx wrangler@4 deploy`. New schema files in `migrations/`: `npx wrangler@4 d1 migrations apply hub-index --remote` first.

## Local
```sh
npx wrangler@4 d1 migrations apply hub-index --local
npx wrangler@4 d1 execute hub-index --local --file seed.sql
npx wrangler@4 dev --local --test-scheduled      # cron: curl localhost:8787/cdn-cgi/handler/scheduled
```
Or without Cloudflare: `node node.mjs` (JSON files, a timer instead of the cron). Tests, from the repo root: `node --test services/hub-index/test/*.test.mjs` (add `LIVE=1` to read real Ronin and ICP collections).

## Free-plan fit
- **Calls:** at most 45 outside calls per request or cron run (the free plan allows 50).
  - A new collection's first look reads 15 items and probes it: about 26 calls on Ronin, about 3 on ICP.
  - Each cron run continues collections being indexed, then checks finished ones for new items once a day.
- **Batches:** public Ronin RPCs take at most 3 calls per batch, so reads go in threes.
- **CPU:** about 10 ms per request on the free plan. `ICP_VERIFY = "0"` skips checking ICP node signatures to stay inside it. The data is display-only, and the reads use query calls.
- **D1:** each request writes one rate-limit counter. That's well within the free plan's 100k writes a day.
- **Limits** (in `[vars]` if you want to change them; defaults in `config.mjs`):
  - per IP: 60 requests a minute and 6 new lookups an hour;
  - overall: 25 new collections a day;
  - per collection: 2,000 reads a day and 5,000 items at most.

## Behaviour
- **Endpoints:**
  - `GET /index.json`, `GET /source/<id>?page=N`, `GET /health`.
  - `GET /search?q=` takes names, or a Ronin `0x…` contract or ICP canister id to add a collection.
- **What gets indexed:** one entry per design where the collection has a type field. Sets with no names or pictures, and numbered profile-picture sets with no game data, are skipped with the reason.
- **Outside calls:** https only, never local or private addresses, with a timeout and size cap each. It only fetches the RPC endpoints in its settings and the metadata/picture URLs a collection returns.
- **Backups:** none yet (later). The seeded collections can always be reloaded with step 2.
