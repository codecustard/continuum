extends SceneTree
## Runs the conformance kit (../conformance) against the Godot addon.
##   godot --headless --path godot --script res://tests/conformance.gd
## Sections: hash, roll, ed25519, witness-message, takeout, license. world-validate: not in the addon yet.

var kit := ""
var fail := 0


func _initialize() -> void:
	kit = ProjectSettings.globalize_path("res://").path_join("../conformance").simplify_path()
	var R = load("res://addons/continuum/roll.gd")
	var E = load("res://addons/continuum/ed25519.gd")
	var T = load("res://addons/continuum/takeout.gd")
	var L = load("res://addons/continuum/license.gd")

	var res := []
	for c in _load("cases/hash.json").cases:
		res.append(R.fnv1a32(c.input) == int(c.expect))
	_report("hash", res)

	res = []
	var worlds := {}
	for c in _load("cases/roll.json").cases:
		var wp: String = c.input.world
		if not worlds.has(wp):
			worlds[wp] = _load(wp)
		var o: Dictionary = R.roll(worlds[wp], c.input.table, c.input.seed)
		var e: Dictionary = c.expect
		var size = o.size.value if o.has("size") else null
		var size_ok: bool = (size == null and e.size == null) or (size != null and e.size != null and size == int(e.size))
		res.append(not o.is_empty() and o.entry == int(e.entry) and o.nothing == e.nothing and size_ok and o.get("variant") == e.variant)
	_report("roll", res)

	print("skip  world-validate: not in the Godot addon yet")

	res = []
	for c in _load("cases/ed25519.json").cases:
		res.append(E.verify(c.input.msg.hex_decode(), c.input.sig.hex_decode(), c.input.pub.hex_decode()) == c.expect)
	_report("ed25519", res)

	res = []
	for c in _load("cases/witness-message.json").cases:
		var i: Dictionary = c.input
		res.append(T.witness_message(i.world, i.handle, i.verb, i.target, i.seed, i.at) == c.expect)
	_report("witness-message", res)

	res = []
	for c in _load("cases/takeout.json").cases:
		var i: Dictionary = c.input
		var w: Dictionary = {} if i.world == null else _load(i.world)
		var r: Dictionary = T.check(i.record, w, i.known_refs)
		var wit: Dictionary = T.verify_witness_of(i.record, [] if i.trusted == null else i.trusted)
		var ok: bool = r.ok == c.expect.ok and r.checked == c.expect.checked and wit.ok == c.expect.witness
		if not ok:
			printerr("  takeout %s: got ok=%s checked=%s witness=%s (%s)" % [c.name, r.ok, r.checked, wit.ok, r.reason])
		res.append(ok)
	_report("takeout", res)

	res = []
	for c in _load("cases/license.json").cases:
		res.append(L.is_license(c.input) == c.expect.valid and L.reuse_of(c.input) == c.expect.reuse)
	_report("license", res)
	quit(1 if fail > 0 else 0)


func _load(rel: String):
	return JSON.parse_string(FileAccess.get_file_as_string(kit.path_join(rel)))


func _report(section: String, results: Array) -> void:
	var bad := results.count(false)
	fail += bad
	print("%s  %s: %d/%d" % ["FAIL" if bad else "pass", section, results.size() - bad, results.size()])
