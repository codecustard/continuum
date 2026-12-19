# Deploying the hub index

One small Node process behind Caddy. It serves the Hub's "From other games" (search, pages, the source list) and reads new collections when someone searches their address. Read-only: public RPC and metadata reads, no keys, no transactions. Data is plain JSON files.

Below, `HOST` is the box's public name. Without a domain, use sslip.io: for IP `203.0.113.7` it's `203-0-113-7.sslip.io` (resolves to that IP; no DNS setup). Don't commit the real value anywhere except `index_url` (step 6).

## 1. Once, as root (Emmanuel)
- Node 22 (`node -v` ≥ 22.18), git, and Caddy (https://caddyserver.com/docs/install).
- Open ports 80 and 443 (Caddy needs 80 for the certificate).
- Install the unit from step 3 and the Caddy block from step 4.

## 2. As `claudeagent`
```sh
git clone https://github.com/codecustard/continuum ~/continuum
cd ~/continuum && npm ci
mkdir -p ~/hub-index-data
cat > ~/hub-index.env <<'ENV'
PORT=8787
HOST=127.0.0.1
DATA_DIR=/home/claudeagent/hub-index-data/
ALLOW_ORIGIN=https://codecustard.github.io
TRUST_PROXY=1
ENV
```
Optional settings (defaults in `config.mjs`): `RONIN_RPC`, `ICP_HOST`, `IPFS_GATEWAY`, `OUTSIDE_TIMEOUT_MS`, `OUTSIDE_PAUSE_MS`, `READS_PER_SOURCE_PER_DAY` (2000), `MAX_ITEMS_PER_SOURCE` (5000), `NEW_SOURCES_PER_DAY` (25), `RATE_PER_MINUTE` (60), `LOOKUPS_PER_HOUR` (6).

## 3. systemd (root installs these files)
`/etc/systemd/system/hub-index.service`:
```ini
[Unit]
Description=Continuum hub index
After=network-online.target
Wants=network-online.target

[Service]
User=claudeagent
WorkingDirectory=/home/claudeagent/continuum
EnvironmentFile=/home/claudeagent/hub-index.env
ExecStart=/usr/bin/node services/hub-index/main.mjs
Restart=always
RestartSec=5
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=read-only
ReadWritePaths=/home/claudeagent/hub-index-data
PrivateTmp=true
MemoryMax=512M

[Install]
WantedBy=multi-user.target
```
Daily repo pull, so the box picks up the Hub's refreshed lists (the service re-reads them hourly; code changes need a restart):
`/etc/systemd/system/hub-index-pull.service`:
```ini
[Service]
Type=oneshot
User=claudeagent
WorkingDirectory=/home/claudeagent/continuum
ExecStart=/usr/bin/git pull --ff-only
```
`/etc/systemd/system/hub-index-pull.timer`:
```ini
[Timer]
OnCalendar=*-*-* 08:15:00 UTC
Persistent=true

[Install]
WantedBy=timers.target
```
```sh
systemctl daemon-reload
systemctl enable --now hub-index hub-index-pull.timer
```

## 4. Caddy
Add to `/etc/caddy/Caddyfile`, then `systemctl reload caddy`:
```
HOST {
	encode gzip
	reverse_proxy 127.0.0.1:8787
}
```
Caddy gets the certificate on its own. If it can't for the sslip.io name (Let's Encrypt limits on a shared domain), use a subdomain you control instead (an A record to the box) and put that in the block.

## 5. Check
```sh
curl -s https://HOST/health          # {"ok":true,"sources":2}
curl -s "https://HOST/search?q=knight" | head -c 300
journalctl -u hub-index -n 20
```

## 6. Turn it on in the Hub
Set `"index_url": "https://HOST"` in `site/hub/outside.json` and push to main (Pages redeploys). If the box is down, the Hub falls back to the lists built into the site. To turn it off, set it back to `""`.

## Updating
`git -C ~/continuum pull --ff-only && npm ci --prefix ~/continuum` as `claudeagent`, then `systemctl restart hub-index` (root).

## What it does and doesn't do
- `GET /index.json`, `GET /source/<id>?page=N`, `GET /search?q=` (names, or a Ronin `0x…` / ICP canister id to add a collection), `GET /health`.
- New collections: first 20 items right away, the rest in the background (at most `READS_PER_SOURCE_PER_DAY` reads per collection per day, a pause between calls), one entry per design where the collection has a type field. Sets with no names or pictures, and numbered profile-picture sets with no game data, are skipped with the reason.
- Limits: requests per minute and new lookups per hour per IP, new collections per day overall, a timeout and size cap on every outside call. It only fetches the RPC endpoints in its settings and metadata/picture URLs that a collection returns, https only, never private or local addresses. It never proxies arbitrary URLs.
- Backups: none yet (later). Losing `DATA_DIR` only loses collections added by search; the seeded ones come back from the repo.
