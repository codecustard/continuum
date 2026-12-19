# Deploying the hub index (Cloudflare Worker)

The hub index runs as a Cloudflare Worker on the free plan, with a D1 database (`hub-index`) and a Cron Trigger. It answers `https://hub.suikoi.life`. It's read-only: public RPC and metadata reads, no keys, no transactions. Cloudflare Workers Builds deploys it from this repo on every push to main.

## What's set up (Dec 18)
- Cloudflare Worker **`hub-index`**, connected to `codecustard/continuum` with Workers Builds: every push to `main` builds and deploys from `services/hub-index` (build `npm ci`, deploy `npm run deploy`).
- Build API token: **"hub-index build token"** (it has D1 edit for the migrations).
- D1 database **`hub-index`**; custom domain **`hub.suikoi.life`**; Cron Trigger every 15 minutes.
- **Build logs:** Workers & Pages → `hub-index` → Deployments (each build's log). **Runtime and cron logs:** the Worker's Logs tab (or `npx wrangler tail hub-index`). **`/health`** shows the last cron run (time, outside calls used, errors).
- The Hub's `site/hub/outside.json` has `index_url: https://hub.suikoi.life`. Opening `https://hub.suikoi.life/` in a browser goes to the Hub page.

## Workers Builds (how it was set up)
Once, in the Cloudflare dashboard of the account that has `suikoi.life`:
1. **Workers & Pages → Create → Import a repository →** `codecustard/continuum`.
2. **Project name:** `hub-index` (must match `name` in `wrangler.toml`).
3. **Production branch:** `main`.
4. **Root directory:** `services/hub-index`.
5. **Build command:** `npm ci`.
6. **Deploy command:** `npm run deploy`.
7. Save and deploy.

`npm run deploy` (`deploy.mjs`) does three things:
- applies the D1 migrations (idempotent);
- loads the starting index from the Hub's built lists (World of Goblox, Wild Forest, ~3,450 rows), only if the database is empty, so re-deploys never duplicate or wipe anything;
- runs `wrangler deploy`.

`wrangler.toml` holds the D1 binding, the `hub.suikoi.life` custom domain, the 15-minute cron and the vars. Cloudflare creates the DNS record and certificate on the first deploy.

If the migration step fails with an authorization error, give the build's API token **D1: Edit** (Workers Builds → Settings → Build → API token).

## Check
```sh
curl -s https://hub.suikoi.life/health                       # {"ok":true}
curl -s "https://hub.suikoi.life/search?q=knight" | head -c 300
curl -s "https://hub.suikoi.life/search?q=0xa038c593115f6fcd673f6833e15462b475994879" | head -c 300
```
Logs, including the cron: the Worker's **Logs** tab, or `npx wrangler tail` locally.

## Turn it on in the Hub
Set `"index_url": "https://hub.suikoi.life"` in `site/hub/outside.json` and push to main (Pages redeploys). If the Worker is down, the Hub uses the lists built into the site. To turn it off, set `index_url` back to `""`.

## Without the dashboard (local wrangler)
From `services/hub-index/`, signed in with `npx wrangler login`: `npm ci && npm run deploy`. Rehearse against a local D1 first with `DEPLOY_LOCAL=1 npm run deploy`, which ends with a dry-run deploy.

## Local
```sh
cd services/hub-index && npm ci
DEPLOY_LOCAL=1 npm run deploy       # local D1: migrations + starting index
npm run dev                          # wrangler dev; cron: curl localhost:8787/cdn-cgi/handler/scheduled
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
