extends SceneTree
## Headless tests: godot --headless --path godot --script res://tests/run_tests.gd [-- --online]
## Offline by default (fixtures). --online also reads testnet Sui and Walrus.

var failures := 0
var passed := 0


func check(cond: bool, what: String) -> void:
	if cond:
		passed += 1
	else:
		failures += 1
		printerr("FAIL: ", what)


func _initialize() -> void:
	_run.call_deferred()


func _run() -> void:
	var C = load("res://addons/continuum/continuum.gd").new()
	root.add_child(C)
	var R = load("res://addons/continuum/roll.gd")

	# roll: FNV-1a vectors and the shared golden file
	check(R.fnv1a32("") == 0x811c9dc5, "fnv empty")
	check(R.fnv1a32("a") == 0xe40c292c, "fnv a")
	check(R.fnv1a32("foobar") == 0xbf9cf968, "fnv foobar")
	var pond: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/pond.world.json"))
	var golden: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/pond-catch.json"))
	check(golden.cases.size() >= 40, "golden has cases")
	for c in golden.cases:
		var o: Dictionary = R.roll(pond, "pond-catch", c.seed)
		var size = o.size.value if o.has("size") else null
		var variant = o.get("variant", null)
		check(o.entry == int(c.entry), "golden entry %s" % c.seed)
		check((size == null and c.size == null) or (size != null and c.size != null and size == int(c.size)), "golden size %s" % c.seed)
		check(variant == c.variant, "golden variant %s" % c.seed)
		check(R.describe(o) == c.says, "golden says %s: %s vs %s" % [c.seed, R.describe(o), c.says])

	# records: fixtures load and validate
	for f in ["block-party.json", "speedrun.json"]:
		var r: Dictionary = await C.load_ref("res://tests/fixtures/" + f)
		check(r.ok, "load fixture " + f + " " + str(r.get("error", "")))
		check(r.ok and r.record.kind == "run", "fixture is a run " + f)
	var sp: Dictionary = await C.load_ref("res://tests/fixtures/speedrun.json")
	check(sp.record.origin.parent.begins_with("sui:0x47e8"), "speedrun parent is Block Party")
	check(sp.record.body.file.waves.size() == 3, "speedrun has 3 waves")

	# validation rejects bad records with a reason
	check(C.validate_record({}).size() > 0, "empty record rejected")
	check(C.validate_record("x").size() > 0, "non-object rejected")
	var bad: Dictionary = sp.record.duplicate(true)
	bad.game = "Not A Slug"
	check(C.validate_record(bad).size() == 1, "bad slug rejected")
	bad = sp.record.duplicate(true)
	bad.origin.erase("author")
	check("origin.author is required" in C.validate_record(bad), "missing author rejected")

	# make_record builds a valid envelope with the parent
	var mine: Dictionary = C.make_record("my-game", "run", "r-1", "My party", "p-7f3a91", {"waves": []}, "sui:0x47e8")
	check(C.validate_record(mine).is_empty(), "make_record is valid")
	check(mine.origin.parent == "sui:0x47e8", "make_record keeps parent")
	var orig: Dictionary = C.make_record("my-game", "run", "r-2", "Original", "p-1", {})
	check(not orig.origin.has("parent"), "original has no parent")

	# bad references fail with a message, never crash
	var r2: Dictionary = await C.load_ref("hello")
	check(not r2.ok and r2.error != "", "unknown ref fails")
	r2 = await C.load_ref("res://nope.json")
	check(not r2.ok, "missing file fails")

	# safe_text
	check(C.safe_text("[b]hi[/b]\u0007") == "[lb]b]hi[lb]/b]", "safe_text escapes bbcode, drops control chars")
	check(C.safe_text("x".repeat(100), 10).length() == 10, "safe_text caps length")

	if "--online" in OS.get_cmdline_user_args():
		var bp: Dictionary = await C.load_ref("sui:0x47e8725c9a53b2917922c3db5bfac3dfd6743e0889a54fb8c84f73bf2878e1c4")
		check(bp.ok, "online: load Block Party from Sui " + str(bp.get("error", "")))
		check(bp.ok and bp.record.name == "Block Party", "online: name")
		check(bp.ok and bp.content_ref.parent == null, "online: Block Party is an original")
		var lin: Dictionary = await C.lineage("0x16fcaa609888c2e1088ead060b93abccb78b6646908613c10c422a85b38e395b")
		check(lin.ok and lin.chain.size() == 2, "online: Speedrun lineage has 2 items " + str(lin.get("error", lin.get("chain", []).size())))
		check(lin.ok and lin.chain[1].name == "Block Party", "online: root is Block Party")
		var rem: Dictionary = await C.remixes("0x47e8725c9a53b2917922c3db5bfac3dfd6743e0889a54fb8c84f73bf2878e1c4")
		check(rem.ok and rem.remixes.size() >= 2, "online: Block Party has remixes " + str(rem.get("error", rem.get("remixes", []).size())))
		var w: Dictionary = await C.load_ref("walrus:JJA6QOpvSgrEeCu40Cl1XBzuvbHs3VNBT7RX2XkO2lw")
		check(w.ok and w.record.name == "Block Party, Speedrun", "online: load from Walrus")

	print("%d passed, %d failed" % [passed, failures])
	quit(1 if failures > 0 else 0)
