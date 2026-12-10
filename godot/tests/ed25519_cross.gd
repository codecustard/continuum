extends SceneTree
## Cross-check and timing: sign/verify against keys and signatures made by another implementation.
##   godot --headless --path godot --script res://tests/ed25519_cross.gd -- cases.json
## cases.json: [{seed, msg, pub, sig, bad, nc}] in hex (bad: one bit flipped; nc: S + L, non-canonical).
## The default fixture was made with Node's crypto (12 random seeds and messages).

func _initialize() -> void:
	var args := OS.get_cmdline_user_args()
	var cases = JSON.parse_string(FileAccess.get_file_as_string(args[0] if args.size() > 0 else "res://tests/fixtures/ed25519-cross.json"))
	var same := 0
	var agree := 0
	var t_sign := 0
	var t_verify := 0
	var n_verify := 0
	for c in cases:
		var seed: PackedByteArray = c.seed.hex_decode()
		var msg: PackedByteArray = c.msg.hex_decode()
		var t0 := Time.get_ticks_usec()
		var sig := ContinuumEd25519.sign(msg, seed, c.pub.hex_decode())
		t_sign += Time.get_ticks_usec() - t0
		if ContinuumEd25519.public_key(seed).hex_encode() == c.pub and sig.hex_encode() == c.sig:
			same += 1
		for pair in [[c.sig, true], [c.bad, false], [c.nc, false]]:
			t0 = Time.get_ticks_usec()
			var ok := ContinuumEd25519.verify(msg, pair[0].hex_decode(), c.pub.hex_decode())
			t_verify += Time.get_ticks_usec() - t0
			n_verify += 1
			if ok == pair[1]:
				agree += 1
	print("keys+signatures identical: %d/%d; verify as expected: %d/%d" % [same, cases.size(), agree, n_verify])
	print("sign %.1f ms, verify %.1f ms (mean, this machine)" % [t_sign / 1000.0 / cases.size(), t_verify / 1000.0 / n_verify])
	quit(0 if same == cases.size() and agree == n_verify else 1)
