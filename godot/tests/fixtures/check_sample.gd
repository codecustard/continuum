extends "res://addons/continuum/check.gd"
## A sample game check for run_tests: needs the Continuum autoload (only in the tree after the first frame).
## A config {"hp": n} passes if 1 <= hp <= 40; {"hang": true} never returns (the timeout answers).

func _init() -> void:
	timeout_s = 2.0

func check(config: Variant) -> Dictionary:
	if root.get_node_or_null("Continuum") == null:
		return {"ok": false, "problems": [{"path": "", "why": "autoload not ready"}]}
	if config is Dictionary and config.get("hang", false):
		await create_timer(30.0).timeout
	print("noise from the game")  # games print; the result must still be the last line
	var hp = config.get("hp", 0) if config is Dictionary else 0
	var ok: bool = hp is float and hp >= 1 and hp <= 40
	return {"ok": ok, "problems": [] if ok else [{"path": "$.hp", "why": "1 to 40"}], "metrics": {"hp": hp}}
