#!/usr/bin/env bash
# ContinuumServerLink against the reference relay: run from the repo root.
#   GODOT=./godot-bin godot/tests/server_link_live.sh
set -euo pipefail
GODOT=${GODOT:-godot}
dir=$(mktemp -d)
port=${PORT:-8797}
key() { "$GODOT" --headless --path godot --script res://examples/shared_place_server.gd -- --keygen "$1" 2>/dev/null | grep '^{.*"seed"'; }
key gd-a > "$dir/a.key"
key gd-b > "$dir/b.key"
node -e '
const [a, b] = process.argv.slice(1).map((f) => JSON.parse(require("fs").readFileSync(f, "utf8")));
console.log(JSON.stringify({ schema: "continuum.place/0", place: "suikoi/world:the-pond", servers: [a, b].map(({ name, key }) => ({ name, key })) }));
' "$dir/a.key" "$dir/b.key" > "$dir/places.json"
relay() { node packages/relay/bin/relay.ts --port "$port" --places "$dir/places.json" --log-dropped >> "$dir/relay.log" 2>&1 & echo $!; }
pid=$(relay)
trap 'kill $pid 2>/dev/null || true; cat "$dir/relay.log"; rm -rf "$dir"' EXIT
sleep 1
"$GODOT" --headless --path godot --script res://tests/server_link_live.gd -- \
  --relay "ws://127.0.0.1:$port" --key-a "$dir/a.key" --key-b "$dir/b.key" --marker "$dir/restart" &
gd=$!
for _ in $(seq 1 300); do [ -f "$dir/restart" ] && break; sleep 0.1; done
kill "$pid"; sleep 1; pid=$(relay)
# then the relay freezes without closing anything (a stuck host), and comes back
for _ in $(seq 1 400); do [ -f "$dir/restart-freeze" ] && break; sleep 0.1; done
kill -STOP "$pid"
for _ in $(seq 1 400); do [ -f "$dir/restart-thaw" ] && break; sleep 0.1; done
kill -CONT "$pid"
wait "$gd"
