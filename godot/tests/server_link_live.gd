extends SceneTree
## ContinuumServerLink against the reference relay (run by tests/server_link_live.sh, which starts the relay,
## makes two keys and restarts the relay when this script writes its marker file).
## Two links, "gd-a" and "gd-b", in one place. Checks: join, enter/move/act reach the other server in order
## (out-of-order signing would be refused as a replay), visitor rules (gd-b allows only "wave"), the relay
## restarting (both reconnect and gd-a's player is sent again), and a clean leave.

var a := ContinuumServerLink.new()
var b := ContinuumServerLink.new()
var w := ContinuumServerLink.new()   # a watcher: no key, read-only
var args := {}
var t := 0.0
var phase := "start"
var fails := 0
var seen := {"a_welcome": 0, "b_welcome": 0, "b_entered": 0, "b_moved": 0, "b_last_at": {}, "b_waves": 0, "b_jumps": 0, "errors": [], "a_home": 0, "a_closed": -2, "a_lost": 0, "b_lost": 0, "b_exited_lost": 0, "w_entered": 0, "w_moved": 0, "w_waves": 0, "w_jumps": 0, "unplaced": 0}


func check(ok: bool, what: String) -> void:
	print(("ok   " if ok else "FAIL ") + what)
	if not ok:
		fails += 1


func _initialize() -> void:
	var u := OS.get_cmdline_user_args()
	for i in range(0, u.size() - 1, 2):
		args[u[i].trim_prefix("--")] = u[i + 1]
	for l in [a, b]:
		l.reconnect_min = 0.5
		l.move_min_step = 0.0
		l.heartbeat = 1.0   # a frozen relay is noticed in about two seconds
		root.add_child(l)
	a.welcome.connect(func(_m): seen.a_welcome += 1)
	b.welcome.connect(func(_m): seen.b_welcome += 1)
	b.entered.connect(_b_entered)
	b.moved.connect(_b_moved)
	b.acted.connect(_b_acted)
	a.acted.connect(_a_acted)
	a.relay_error.connect(func(m): seen.errors.append(m.error))
	b.relay_error.connect(func(m): seen.errors.append(m.error))
	a.disconnected.connect(func(c): seen.a_closed = c; seen.a_lost += 1)
	b.disconnected.connect(func(_c): seen.b_lost += 1)
	b.exited.connect(func(m): seen.b_exited_lost += 1 if m.get("lost", false) else 0)
	w.reconnect_min = 0.5
	root.add_child(w)
	w.bbcode_handles = false   # a plain Label: cleaned, not BBCode-escaped
	w.entered.connect(func(m):
		if m.player == "p1@gd-a":
			seen.w_entered += 1
			check(m.handle == "Rook [b]", "bbcode_handles = false: the handle arrives plain (%s)" % m.handle))
	w.moved.connect(func(m):
		if m.player == "p1@gd-a":
			seen.w_moved += 1
			if seen.w_moved == 1:
				check(m.get("handle") == "Rook [b]", "moved carries the handle (%s)" % str(m.get("handle"))))
	w.acted.connect(func(m): seen.w_waves += 1 if m.verb == "wave" else 0; seen.w_jumps += 1 if m.verb == "jump" else 0)
	b.spawn_room = "dock"
	var place: String = args.get("place", "suikoi/world:the-pond")
	check(w.start_watch(args.relay, place), "a watcher starts with no key")
	check(a.start(args.relay, place, "gd-a", ContinuumServer.read_key_file(args["key-a"]), ["wave", "jump"]), "link a starts")
	check(b.start(args.relay, place, "gd-b", ContinuumServer.read_key_file(args["key-b"]), ["wave"]), "link b starts (visitors may only wave)")
	var c := ContinuumServerLink.new()
	check(not c.start(args.relay, place, "gd-c", "not-a-seed"), "a bad seed is refused")
	c.free()
	check(not a.start(args.relay, place, "gd-a", ContinuumServer.read_key_file(args["key-a"])), "starting twice is refused")
	a.enter("p1", "Rook [b]", {"shape": "knight"})   # before joining: sent once joined


func _b_entered(m: Dictionary) -> void:
	if m.player == "p1@gd-a":
		seen.b_entered += 1
		if m.get("unplaced", false):
			seen.unplaced += 1
			check(m.place == "dock" and is_equal_approx(float(m.at.y), 0.9), "a visitor with no place yet is shown at the spawn (dock door), never invisible")
		check(m.handle == "Rook [lb]b]", "visitor handles arrive escaped (no BBCode): %s" % m.handle)


func _b_moved(m: Dictionary) -> void:
	if m.player == "p1@gd-a":
		seen.b_moved += 1
		seen.b_last_at = m.at


func _b_acted(m: Dictionary) -> void:
	if m.verb == "wave":
		seen.b_waves += 1
	elif m.verb == "jump":
		seen.b_jumps += 1


func _a_acted(m: Dictionary) -> void:
	if m.get("home") == true:
		seen.a_home += 1


func _process(delta: float) -> bool:
	t += delta
	match phase:
		"start":
			if a.joined and b.joined and seen.b_entered >= 1:
				for i in 20:   # 20 moves queued in one frame: signed on the thread, sent in order
					a.move("p1", "dock", Vector2(i / 20.0, 0.5))
				a.act("p1", "wave")
				a.act("p1", "jump")
				phase = "moved"
				t = 0.0
		"moved":
			if seen.b_moved >= 20 and seen.b_waves >= 1 and seen.a_home >= 2 or t > 8.0:
				check(seen.b_moved == 20, "b saw all 20 moves (%d)" % seen.b_moved)
				check(is_equal_approx(float(seen.b_last_at.get("x", -1)), 0.95), "the last move arrived last")
				check(seen.b_waves == 1, "b saw the wave")
				check(seen.b_jumps == 0 and b.dropped_acts == 0, "b never saw the jump (the relay dropped it)")
				check(seen.a_home == 2, "a got both results home")
				check(seen.errors.is_empty(), "no relay errors (none out of order): %s" % str(seen.errors))
				check(seen.unplaced >= 1, "b was told about a's player before its first move")
				check(seen.w_entered >= 1 and seen.w_moved == 20 and seen.w_waves == 1 and seen.w_jumps == 0, "the watcher saw entered, 20 moves, the wave, not the jump (%d, %d, %d, %d)" % [seen.w_entered, seen.w_moved, seen.w_waves, seen.w_jumps])
				check(not w.act("p1", "wave") and w.players().is_empty(), "a watcher sends nothing")
				FileAccess.open(args.marker, FileAccess.WRITE).store_string("restart")
				phase = "restart"
				t = 0.0
		"restart":
			if seen.a_welcome >= 2 and seen.b_welcome >= 2 and seen.b_entered >= 2 or t > 20.0:
				check(seen.a_welcome == 2 and seen.b_welcome == 2, "both links reconnected after the relay restarted")
				check(seen.b_entered >= 2, "a's player was sent again after the reconnect")
				seen.a_lost = 0
				seen.b_lost = 0
				FileAccess.open(args.marker + "-freeze", FileAccess.WRITE).store_string("freeze")
				phase = "freeze"
				t = 0.0
		"freeze":   # the relay is stopped (SIGSTOP): it never closes, it just stops answering
			if seen.a_lost >= 1 and seen.b_lost >= 1 and seen.b_exited_lost >= 1 or t > 15.0:
				check(seen.a_lost == 1 and seen.b_lost == 1, "both links noticed the frozen relay, and said so once (%d, %d)" % [seen.a_lost, seen.b_lost])
				check(seen.b_exited_lost >= 1, "b's visitor from a left when the line was lost (no frozen visitor)")
				FileAccess.open(args.marker + "-thaw", FileAccess.WRITE).store_string("thaw")
				phase = "thaw"
				t = 0.0
		"thaw":
			if seen.a_welcome >= 3 and seen.b_welcome >= 3 or t > 25.0:
				check(seen.a_welcome == 3 and seen.b_welcome == 3, "both links came back after the relay thawed (%d, %d)" % [seen.a_welcome, seen.b_welcome])
				seen.a_closed = -2
				a.stop()
				phase = "stop"
				t = 0.0
		"stop":
			if seen.a_closed != -2 or t > 5.0:
				check(seen.a_closed == 1000, "a left and closed cleanly (%d)" % seen.a_closed)
				check(not a.joined and a.players() == ["p1"], "after stop: not joined, players kept for the next start")
				b.stop()
				w.stop()
				print("%d failed" % fails)
				quit(1 if fails else 0)
	if t > 40.0:
		check(false, "timed out in phase " + phase)
		quit(1)
	return false
