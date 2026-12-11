extends SceneTree
## A Godot game server in a shared place (server mode, draft 0010; docs/mmo.md), using ContinuumServerLink:
## join, one player enters and moves, visitors are printed, then it leaves. Your bridge is the same shape:
## start the link, call enter/move/exit from your game state, draw what the signals say.
##
##   godot --headless --path godot --script res://examples/shared_place_server.gd -- --keygen my-mmo
##   godot --headless --path godot --script res://examples/shared_place_server.gd -- \
##     --relay ws://127.0.0.1:8787 --place suikoi/world:the-pond --name my-mmo --key my-mmo.key [--stay 5]
##
## The key file is {"name", "seed", "key"}: from --keygen here, the editor's Project > Tools menu,
## or `node packages/relay/bin/game-server.ts --keygen my-mmo`. Keep it out of client builds.

var link := ContinuumServerLink.new()
var stay := 1.0
var t := 0.0
var done := false


func _initialize() -> void:
	var a := _args()
	if a.has("keygen"):
		var k := ContinuumServer.new_key(a.keygen)
		print(JSON.stringify(k))
		print("place list entry: %s" % JSON.stringify({"name": k.name, "key": k.key}))
		done = true
		return
	var seed: String = a.get("seed", "")
	if a.has("key"):
		seed = ContinuumServer.read_key_file(a.key)
	stay = float(a.get("stay", "1"))
	root.add_child(link)
	link.welcome.connect(func(m): print("joined %s with %s" % [link.place, ", ".join(PackedStringArray(m.get("servers", [])))]))
	link.entered.connect(func(m): print("visitor %s (%s) came in" % [m.player, m.get("handle", "")]))
	link.moved.connect(func(m): print("visitor %s moved to %s" % [m.player, JSON.stringify(m.get("at"))]))
	link.acted.connect(func(m): print("%s: %s" % [m.player, m.verb]))
	link.exited.connect(func(m): print("visitor %s left" % m.player))
	link.relay_error.connect(func(m): printerr("relay says %s" % str(m.get("error")).left(80)))
	link.disconnected.connect(_on_closed)
	if not link.start(a.get("relay", "ws://127.0.0.1:8787"), a.get("place", "suikoi/world:the-pond"), a.get("name", "godot-mmo"), seed, ["wave", "jump"]):
		printerr("need --key <file> or --seed <base64url> (make one with --keygen)")
		done = true
		return
	link.enter("p1", "Godot player", {"shape": "round", "colors": ["#4a7bd0"]})
	link.move("p1", "dock", Vector2(0.4, 0.5))


func _process(delta: float) -> bool:
	if done:
		return true
	if link.joined:
		t += delta
		if t > stay:
			link.exit("p1")
			link.stop()
	return false


func _on_closed(code: int) -> void:
	print("closed (%d)" % code)
	if t > stay:
		done = true   # we left; otherwise the link retries with backoff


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
