extends Control
## Paste any reference (sui:0x…, walrus:<blobId>, or a fixture path), press Load, and see
## what the record is and what it was made from. Everything shown from the record is
## player-written, so it goes through Continuum.safe_text first.

const START := "sui:0x16fcaa609888c2e1088ead060b93abccb78b6646908613c10c422a85b38e395b"

var ref_edit := LineEdit.new()
var out := RichTextLabel.new()


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	var box := VBoxContainer.new()
	box.set_anchors_preset(Control.PRESET_FULL_RECT)
	box.add_theme_constant_override("separation", 10)
	add_child(box)
	var row := HBoxContainer.new()
	box.add_child(row)
	ref_edit.text = START
	ref_edit.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(ref_edit)
	var btn := Button.new()
	btn.text = "Load"
	btn.pressed.connect(_load)
	row.add_child(btn)
	out.bbcode_enabled = true
	out.size_flags_vertical = Control.SIZE_EXPAND_FILL
	box.add_child(out)
	_load()


func _load() -> void:
	out.text = "Loading…"
	var r: Dictionary = await Continuum.load_ref(ref_edit.text)
	if not r.ok:
		out.text = "[color=salmon]%s[/color]" % Continuum.safe_text(r.error, 200)
		return
	var rec: Dictionary = r.record
	var lines := PackedStringArray()
	lines.append("[b]%s[/b]" % Continuum.safe_text(rec.name))
	lines.append("A %s from %s, by %s" % [Continuum.safe_text(rec.kind, 20), Continuum.safe_text(rec.game, 40), Continuum.safe_text(rec.origin.author, 24)])
	var file = rec.get("body", {}).get("file", {})
	if typeof(file) == TYPE_DICTIONARY and file.has("waves"):
		for w in file.waves:
			lines.append("  • %s" % Continuum.safe_text(w.get("name", "a wave")))
	if r.has("content_ref"):
		var lin: Dictionary = await Continuum.lineage(r.content_ref.id)
		if lin.ok and lin.chain.size() > 1:
			var names := PackedStringArray()
			for cr in lin.chain:
				names.append(Continuum.safe_text(cr.name, 40))
			lines.append("Family tree: %s  [color=palegreen](each link checked on Sui)[/color]" % "  ←  ".join(names))
		elif lin.ok:
			lines.append("An original: not remixed from anything.")
	out.text = "\n".join(lines)
