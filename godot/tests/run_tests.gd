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
	check(orig.origin.has("parent") and orig.origin.parent == null, "original has parent: null")
	var Vd = load("res://addons/continuum/validate.gd")
	check(Vd.envelope(orig).ok and Vd.envelope(mine).ok, "make_record output passes the envelope validator")
	var credited: Dictionary = ContinuumRecords.make_record("my-game", "run", "r-3", "Credited", "p-1", {}, "", "", "",
		[{"name": "Ana", "role": "made the model", "game": "kit-mmo"}])
	check(credited.origin.credit[0].name == "Ana" and Vd.envelope(credited).ok, "make_record writes origin.credit and validates")
	check(not orig.origin.has("credit"), "no credit unless given")
	var thing: Dictionary = ContinuumRecords.make_record("my-game", "thing", "lamp-1", "Lamp", "p-1",
		{"vocab": "continuum.vocab/0", "rating": "everyone", "thing": {"id": "thing", "is": "light", "name": "Lamp", "description": "A paper lamp."}}, "", "CC-BY-4.0")
	var tv: Dictionary = Vd.thing_record(thing)
	check(tv.ok and thing.license == "CC-BY-4.0", "a thing from ContinuumRecords.make_record validates (license kept) %s" % [tv.get("errors", [])])
	check(ContinuumRecords.safe_text("[b]x") == "[lb]b]x", "ContinuumRecords works without the autoload")

	# bad references fail with a message, never crash
	var r2: Dictionary = await C.load_ref("hello")
	check(not r2.ok and r2.error != "", "unknown ref fails")
	r2 = await C.load_ref("res://nope.json")
	check(not r2.ok, "missing file fails")

	# safe_text
	check(C.safe_text("[b]hi[/b]\u0007") == "[lb]b]hi[lb]/b]", "safe_text escapes bbcode, drops control chars")
	check(C.safe_text("[b]hi\u0007", 80, false) == "[b]hi", "safe_text for a plain Label: no escaping, control chars still dropped")
	check(C.safe_text("x".repeat(100), 10).length() == 10, "safe_text caps length")

	# SHA-512 (FIPS 180-2 vectors) and Ed25519 (RFC 8032 section 7.1, tests 1-3)
	var E = load("res://addons/continuum/ed25519.gd")
	check(E.sha512("abc".to_utf8_buffer()).hex_encode() == "ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f", "sha512 abc")
	check(E.sha512(PackedByteArray()).hex_encode() == "cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e", "sha512 empty")
	check(E.sha512("abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu".to_utf8_buffer()).hex_encode() == "8e959b75dae313da8cf4f72814fc143f8f7779c6eb9f7fa17299aeadb6889018501d289e4900f7e4331b99dec4b5433ac7d329eeb6dd26545e96e55b874be909", "sha512 two blocks")
	var rfc := [
		["d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a", "", "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b"],
		["3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c", "72", "92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00"],
		["fc51cd8e6218a1a38da47ed00230f0580816ed13ba3303ac5deb911548908025", "af82", "6291d657deec24024827e69c3abe01a30ce548a284743a445e3680d7db5ac3ac18ff9b538d16f290ae67f760984dc6594a7c15e9716ed28dc027beceea1ec40a"],
	]
	for v in rfc:
		var pk: PackedByteArray = v[0].hex_decode()
		var m: PackedByteArray = v[1].hex_decode()
		var sg: PackedByteArray = v[2].hex_decode()
		check(E.verify(m, sg, pk), "ed25519 rfc8032 vector " + v[1])
		var badsg := sg.duplicate()
		badsg[40] ^= 1
		check(not E.verify(m, badsg, pk), "ed25519 tampered sig fails " + v[1])
		var m2 := m.duplicate()
		m2.append(0)
		check(not E.verify(m2, sg, pk), "ed25519 changed message fails " + v[1])
	check(not E.verify(PackedByteArray(), PackedByteArray(), PackedByteArray()), "ed25519 empty input fails")

	# take-outs: same answers as packages/world (fixtures + expectations from tools/make-takeout-fixtures.ts)
	var T = load("res://addons/continuum/takeout.gd")
	var exp: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/takeout-expected.json"))
	var pond2: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/pond.world.json"))
	for name in ["good", "plain", "edited", "badsig", "otherplayer", "wrongworld"]:
		var rec: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/takeout-%s.json" % name))
		var c: Dictionary = T.check(rec, pond2)
		var w: Dictionary = T.verify_witness_of(rec)
		check(c.ok == exp[name].ok, "takeout %s ok: %s (%s)" % [name, c.ok, c.reason])
		check(c.checked == exp[name].checked, "takeout %s checked" % name)
		check(w.ok == exp[name].witness, "takeout %s witness: %s (%s)" % [name, w.ok, w.reason])
	var good: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://tests/fixtures/takeout-good.json"))
	check(T.check(good, {}).checked == false and T.check(good, {}).ok, "takeout without the world is a claim, not checked")
	check(T.verify_witness_of(good, [exp.relay_key]).ok, "trusted relay accepted")
	check(not T.verify_witness_of(good, ["someone-else"]).ok, "untrusted relay refused")
	check(T.witness_message("suikoi/world:the-pond", "p-test01", "fish", "pond", "relay-test-2", "2026-12-01T12:00:00.000Z") == exp.message, "witness message matches relay")
	check(not T.check({"kind": "takeout"}, pond2).ok, "junk is not a take-out")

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

	# the editor dock never runs a ref through a shell (audit 2, F2): a ref with shell characters is refused,
	# and npx gets an argument list. Settled end to end: the old `sh -c "… \"<ref>\""` form runs $(…); an argument list doesn't.
	var Dock = load("res://addons/continuum/panel.gd")
	var marker := OS.get_cache_dir().path_join("continuum-dock-pwn-%d" % Time.get_ticks_usec())
	var hostile := "https://feeds.example/x/$(touch %s)/r.json" % marker
	check(Dock.command_for(hostile, "foe", "/p").is_empty(), "dock: a ref with shell characters gives no command")
	var ok_args: PackedStringArray = Dock.command_for("walrus:ZSPuTDL3epOq1FcIQpGLu-H2o66hjh_iTd_PUMCl5ac", "foe", "/my game")
	check(ok_args.has("walrus:ZSPuTDL3epOq1FcIQpGLu-H2o66hjh_iTd_PUMCl5ac") and ok_args.has("/my game") and not ok_args.has("-c"), "dock: a safe ref and the project folder go as single arguments")
	if OS.get_name() != "Windows":
		OS.execute("sh", ["-c", "echo \"%s\" >/dev/null" % hostile.replace("\"", "")], [], true)
		check(FileAccess.file_exists(marker), "(the old shell form ran the ref's $(…): the bug this guards)")
		OS.execute("rm", ["-f", marker], [], true)
		OS.execute("echo", [hostile], [], true)
		check(FileAccess.file_exists(marker), "(and Godot's OS.execute goes through sh even with an argument list)")
		OS.execute("rm", ["-f", marker], [], true)
		var got: Array = Dock.run_no_shell("echo", PackedStringArray(["hello", hostile]))
		check(got[0] == 0 and got[1].begins_with("hello https://feeds.example/x/$(touch"), "dock: run_no_shell passes arguments as text and reads the output (%s)" % str(got))
		check(not FileAccess.file_exists(marker), "dock: run_no_shell never runs a ref's $(…)")
		check(Dock.run_no_shell("/no/such/program", PackedStringArray())[0] != 0, "dock: a missing program is an error, not a hang")

	# base64url has one home (ContinuumServer); ContinuumTakeout.b64url is the same function
	var raw := PackedByteArray([0xfb, 0xff, 0x00, 0x3e, 0x3f])
	var enc := ContinuumServer.b64url_encode(raw)
	check(enc == "-_8APj8", "b64url_encode uses - and _ with no padding")
	check(ContinuumServer.b64url_decode(enc) == raw and ContinuumServer.b64url_decode(enc + "=") == raw, "b64url_decode, padded or not")
	check(ContinuumTakeout.b64url(enc) == raw, "ContinuumTakeout.b64url still decodes")
	check(ContinuumServer.b64url_decode("ab+c").is_empty() and ContinuumServer.b64url_decode("a").is_empty(), "b64url_decode refuses bad text")
	var spawn := ContinuumServer.spawn_spot(pond)
	check(spawn.place == "dock" and spawn.at.is_equal_approx(Vector2(0.5, 0.9)), "spawn_spot: the pond's arrival door")
	check(ContinuumServer.spawn_spot(null).is_empty(), "spawn_spot: no world, no spot")
	check(ContinuumServer.join_body(["wave"], "n1") == {"t": "join", "visitors": ["wave"], "nonce": "n1"} and not ContinuumServer.join_body([]).has("nonce"), "join_body carries the relay nonce only when there is one")
	var k := ContinuumServer.new_key("my-mmo")
	check(k.name == "my-mmo" and ContinuumServer.b64url_decode(k.seed).size() == 32, "new_key gives a 32-byte seed")
	check(k.key == ContinuumServer.b64url_encode(ContinuumEd25519.public_key(ContinuumServer.b64url_decode(k.seed))), "new_key's key is the seed's public key")
	var kp := OS.get_user_data_dir().path_join("continuum-test.key")
	FileAccess.open(kp, FileAccess.WRITE).store_string(JSON.stringify(k))
	check(ContinuumServer.read_key_file(kp) == k.seed, "read_key_file reads a key file")
	check(ContinuumServer.read_key_file(kp + ".missing") == "", "read_key_file: missing file gives empty")
	DirAccess.remove_absolute(kp)
	var w := ContinuumServer.write_new_key("My Cool MMO!")
	check(w.name == "my-cool-mmo" and w.path.begins_with("user://"), "write_new_key slugs the name and writes to user://")
	check(ContinuumServer.b64url_decode(ContinuumServer.read_key_file(w.path)).size() == 32, "write_new_key's file holds a seed")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(w.path))

	# write_feed: a folder of records -> continuum.feed/0 with relative urls and sha256 hashes (same as packages/world/bin/write-feed.ts)
	var fd := OS.get_user_data_dir().path_join("feed-test")
	DirAccess.make_dir_recursive_absolute(fd.path_join("mob-a"))
	var rec_a := ContinuumRecords.make_record("feedtest", "thing", "a", "A", "me", {"thing": {"id": "a", "is": "creature", "name": "A"}})
	FileAccess.open(fd.path_join("mob-a/record.json"), FileAccess.WRITE).store_string(JSON.stringify(rec_a))
	FileAccess.open(fd.path_join("other.json"), FileAccess.WRITE).store_string(JSON.stringify(ContinuumRecords.make_record("not-mine", "thing", "b", "B", "me", {})))
	FileAccess.open(fd.path_join("notes.json"), FileAccess.WRITE).store_string("{\"just\": \"notes\"}")
	var fr := ContinuumRecords.write_feed(fd, "Me", "feedtest")
	var feed = JSON.parse_string(FileAccess.get_file_as_string(fd.path_join("feed.json")))
	check(fr.ok and fr.records == 1 and fr.skipped.size() == 1, "write_feed lists own records, skips other games " + str(fr))
	var hc := HashingContext.new()
	hc.start(HashingContext.HASH_SHA256)
	hc.update(FileAccess.get_file_as_bytes(fd.path_join("mob-a/record.json")))
	check(feed.feed == "continuum.feed/0" and feed.records[0].url == "mob-a/record.json" and feed.records[0].hash == "sha256-" + ContinuumServer.b64url_encode(hc.finish()), "write_feed: relative url and sha256")
	for f in ["mob-a/record.json", "other.json", "notes.json", "feed.json"]:
		DirAccess.remove_absolute(fd.path_join(f))

	# check.gd: a game's check runs after autoloads, prints its result last, exits 0/1, and times out
	var tmp := OS.get_user_data_dir()
	var cfgs := {"good": "{\"hp\": 10}", "bad": "{\"hp\": 99}", "hang": "{\"hang\": true}", "list": "[1, 2]"}
	for k2 in cfgs:
		FileAccess.open(tmp.path_join("cfg-%s.json" % k2), FileAccess.WRITE).store_string(cfgs[k2])
	for k2 in cfgs:
		var out := []
		var code := OS.execute(OS.get_executable_path(), ["--headless", "--path", ProjectSettings.globalize_path("res://"), "--script", "res://tests/fixtures/check_sample.gd", "--", tmp.path_join("cfg-%s.json" % k2)], out, false)
		var lines: PackedStringArray = str(out[0]).strip_edges().split("\n")
		var last = JSON.parse_string(lines[lines.size() - 1])
		check(last is Dictionary and last.has("ok") and last.has("problems") and last.has("metrics"), "check.gd %s: last line is the result: %s" % [k2, lines[lines.size() - 1]])
		if last is Dictionary:
			check(last.ok == (k2 == "good") and code == (0 if k2 == "good" else 1), "check.gd %s: ok %s, exit %d" % [k2, last.ok, code])
			if k2 == "hang":
				check(str(last.problems).contains("timed out"), "check.gd hang: times out")
		DirAccess.remove_absolute(tmp.path_join("cfg-%s.json" % k2))

	print("%d passed, %d failed" % [passed, failures])
	quit(1 if failures > 0 else 0)
