extends SceneTree
## Runs the conformance kit (../conformance) against the Godot addon.
##   godot --headless --path godot --script res://tests/conformance.gd
## Sections: hash, roll, caps, envelope, world-validate, thing-validate, encounter-validate, chunk-validate, credit, place-like, picture, ed25519, witness-message, takeout, license, layout, server-relay.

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

	var V = load("res://addons/continuum/validate.gd")
	var mine := {"bytes": V.BYTES, "slug": V.SLUG, "id": V.ID, "author": V.AUTHOR, "ref": V.REF, "hintText": V.HINT_TEXT, "palette": V.PALETTE, "assets": V.ASSETS, "assetName": V.ASSET_NAME,
		"places": V.PLACES, "thingsPerPlace": V.THINGS_PER_PLACE, "exitsPerPlace": V.EXITS_PER_PLACE, "doors": V.DOORS,
		"entriesPerTable": V.ENTRIES_PER_TABLE, "description": V.DESCRIPTION, "name": V.NAME, "components": V.COMPONENTS, "componentBytes": V.COMPONENT_BYTES}
	res = []
	for c in _load("cases/caps.json").cases:
		res.append(mine.get(c.input, -1) == int(c.expect))
	_report("caps", res)
	res = []
	for c in _load("cases/envelope.json").cases:
		res.append(V.envelope(_load(c.input.record)).ok == c.expect.ok)
	_report("envelope", res)
	res = []
	for c in _load("cases/world-validate.json").cases:
		var v: Dictionary = V.world(_load(c.input.world))
		if v.ok != c.expect.ok:
			printerr("  world-validate %s: got ok=%s %s" % [c.name, v.ok, v.errors.slice(0, 1)])
		res.append(v.ok == c.expect.ok)
	_report("world-validate", res)
	res = []
	for c in _load("cases/thing-validate.json").cases:
		res.append(V.thing_record(_load(c.input.record)).ok == c.expect.ok)
	_report("thing-validate", res)
	res = []
	for c in _load("cases/encounter-validate.json").cases:
		var v = V.encounter_record(_load(c.input.record))
		if v.ok != c.expect.ok:
			printerr("  encounter-validate %s: got ok=%s %s" % [c.name, v.ok, v.errors.slice(0, 1)])
		res.append(v.ok == c.expect.ok)
	_report("encounter-validate", res)
	res = []
	for c in _load("cases/chunk-validate.json").cases:
		res.append(V.chunk(_load(c.input.record), _load(c.input.world)).ok == c.expect.ok)
	_report("chunk-validate", res)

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

	res = []
	for c in _load("cases/layout.json").cases:
		var got: Dictionary = ContinuumLayout.of(c.input)
		var ok := _same(got, c.expect)
		if not ok:
			printerr("  layout %s differs" % c.name)
		res.append(ok)
	_report("layout", res)

	res = []
	for c in _load("cases/credit.json").cases:
		var ok: bool = V.thing_record(c.input.record).ok == c.expect.ok
		if not ok:
			printerr("  credit %s differs" % c.name)
		res.append(ok)
	_report("credit", res)

	res = []
	for c in _load("cases/place-like.json").cases:
		var settings := []
		for pl in c.input.record.body.places:
			settings.append(V.place_setting(pl))
		var ok: bool = V.world(c.input.record).ok == c.expect.ok and _same(settings, c.expect.settings)
		if not ok:
			printerr("  place-like %s differs" % c.name)
		res.append(ok)
	_report("place-like", res)

	res = []
	for c in _load("cases/picture.json").cases:
		var r: Dictionary = V.thing_record(_load(c.input.record))
		var usable := true
		for w in r.warnings:
			if "[\"picture\"]" in w.path:
				usable = false
		var ok: bool = r.ok == c.expect.ok and usable == c.expect.picture_usable
		if not ok:
			printerr("  picture %s differs" % c.name)
		res.append(ok)
	_report("picture", res)

	res = []
	for c in _load("cases/meaning.json").cases:
		var m: Dictionary = ContinuumMeaning.of(c.input.item, c.input.get("world"))
		var ok := true
		for k in c.expect:
			if not _same(m.get(k), c.expect[k]):
				ok = false
				printerr("  meaning %s: %s is %s, want %s" % [c.name, k, m.get(k), c.expect[k]])
		res.append(ok)
	_report("meaning", res)

	var S = load("res://addons/continuum/server.gd")
	res = []
	var sr: Dictionary = _load("cases/server-relay.json")
	for c in sr.cases:
		var i = c.input
		var e = c.expect
		var ok := false
		match c.group:
			"message":
				ok = S.message(i.place, i.from, int(i.n), i.at, i.body) == e
			"envelope":
				var r: Dictionary = S.check_envelope(i.envelope, sr.place, int(i.last_n) if i.get("last_n") != null else -1)
				ok = r.ok == e.ok and (r.get("t") == e.t if r.ok else r.error == e.error)
			"visitor":
				ok = S.visitor_action(S.visitor_rules(i.rules), i.message) == e
			"address":
				ok = S.player_address(i.id, i.server) == ("" if e == null else e)
			"home":
				ok = S.home_server(i) == ("" if e == null else e)
			"join":
				var r: Dictionary = S.check_join(i.body, i.at, i.nonce, S.unix_time(i.now), i.legacy)
				ok = r.ok == e.ok and r.get("error") == e.get("error")
			"travel":
				ok = S.can_travel(i.link, i.opens) == e
			"same-roll":
				var w = _load(i.world)
				ok = true
				for _s in i.servers:
					var o: Dictionary = R.roll(w, i.table, i.seed)
					var size = o.size.value if o.has("size") else null
					ok = ok and o.entry == int(e.entry) and ((size == null and e.size == null) or (size != null and e.size != null and size == int(e.size)))
		if not ok:
			printerr("  server-relay %s: %s" % [c.group, c.name])
		res.append(ok)
	_report("server-relay", res)
	quit(1 if fail > 0 else 0)


## JSON-equal: numbers compared as numbers, key order ignored, array order kept; a missing key equals null.
func _same(a, b) -> bool:
	if (typeof(a) == TYPE_INT or typeof(a) == TYPE_FLOAT) and (typeof(b) == TYPE_INT or typeof(b) == TYPE_FLOAT):
		return float(a) == float(b)
	if typeof(a) == TYPE_DICTIONARY and typeof(b) == TYPE_DICTIONARY:
		for k in a.keys() + b.keys():
			if not _same(a.get(k), b.get(k)):
				return false
		return true
	if typeof(a) == TYPE_ARRAY and typeof(b) == TYPE_ARRAY:
		if a.size() != b.size():
			return false
		for i in a.size():
			if not _same(a[i], b[i]):
				return false
		return true
	return a == b


func _load(rel: String):
	return JSON.parse_string(FileAccess.get_file_as_string(kit.path_join(rel)))


func _report(section: String, results: Array) -> void:
	var bad := results.count(false)
	fail += bad
	print("%s  %s: %d/%d" % ["FAIL" if bad else "pass", section, results.size() - bad, results.size()])
