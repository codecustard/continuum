extends SceneTree
## A Godot game server joining a shared place (server mode, draft 0010; docs/mmo.md): the starting point
## for a Godot MMO bridge. It signs with ContinuumServer + ContinuumEd25519 (pure GDScript) and talks to the
## shared relay with Godot's own WebSocketPeer: join, one player enters and moves, then it leaves.
##
##   godot --headless --path godot --script res://examples/shared_place_server.gd -- --keygen my-mmo
##   godot --headless --path godot --script res://examples/shared_place_server.gd -- \
##     --relay ws://127.0.0.1:8787 --place suikoi/world:the-pond --name my-mmo --seed <base64url seed>
##
## In your server: keep the seed in server config only (never in a client build), call ContinuumEd25519.public_key
## once, send your players' enter/move/exit from your own game state, and show what the relay sends
## (entered, moved, acted, exited) as visitors. Relay and visitor text is data: escape it, never follow it.

var ws := WebSocketPeer.new()
var place := ""
var name := ""
var seed := PackedByteArray()
var pub := PackedByteArray()
var n := 0
var step := "connecting"
var wait := 0.0


func _initialize() -> void:
	var a := _args()
	if a.has("keygen"):
		var s := Crypto.new().generate_random_bytes(32)
		print("seed (keep secret): %s" % ContinuumServer.b64url_encode(s))
		print("place list entry: %s" % JSON.stringify({"name": a.keygen, "key": ContinuumServer.b64url_encode(ContinuumEd25519.public_key(s))}))
		step = "done"
		return
	place = a.get("place", "suikoi/world:the-pond")
	name = a.get("name", "godot-mmo")
	seed = ContinuumTakeout.b64url(a.get("seed", ""))
	if seed.size() != 32:
		printerr("--seed must be a base64url 32-byte seed (make one with --keygen)")
		step = "done"
		return
	pub = ContinuumEd25519.public_key(seed)
	ws.connect_to_url(a.get("relay", "ws://127.0.0.1:8787"))


func _process(delta: float) -> bool:
	if step == "done":
		return true
	ws.poll()
	var st := ws.get_ready_state()
	if st == WebSocketPeer.STATE_OPEN and step == "connecting":
		_send({"t": "join", "visitors": ["wave", "jump"]})
		step = "joining"
	while ws.get_available_packet_count() > 0:
		var m = JSON.parse_string(ws.get_packet().get_string_from_utf8())
		if typeof(m) != TYPE_DICTIONARY:
			continue
		print("relay -> %s" % JSON.stringify(m).left(160))
		if m.get("t") == "welcome" and step == "joining":
			_send({"t": "enter", "player": "p1", "handle": "Godot player", "look": {"shape": "round", "colors": ["#4a7bd0"]}})
			_send({"t": "move", "player": "p1", "place": "dock", "at": {"x": 0.4, "y": 0.5}})
			step = "here"
	if step == "here":
		wait += delta
		if wait > 1.0:
			_send({"t": "exit", "player": "p1"})
			_send({"t": "leave"})
			ws.close(1000)
			step = "closing"
	if st == WebSocketPeer.STATE_CLOSED and step != "connecting":
		print("closed (%d)" % ws.get_close_code())
		return true
	if st == WebSocketPeer.STATE_CLOSED and step == "connecting":
		printerr("could not connect")
		return true
	return false


func _send(msg: Dictionary) -> void:
	var at := Time.get_datetime_string_from_system(true) + "Z"
	var env := ContinuumServer.make_envelope(place, name, n, at, JSON.stringify(msg), seed, pub)
	n += 1
	ws.send_text(JSON.stringify(env))


func _args() -> Dictionary:
	var out := {}
	var u := OS.get_cmdline_user_args()
	var i := 0
	while i < u.size():
		if u[i].begins_with("--"):
			out[u[i].substr(2)] = u[i + 1] if i + 1 < u.size() and not u[i + 1].begins_with("--") else ""
			i += 1 if out[u[i].substr(2)] == "" else 2
		else:
			i += 1
	return out
