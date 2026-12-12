@tool
extends VBoxContainer
## The "Continuum" editor dock: search the catalog, see what a record is, its license and credit, and add it to
## this project. "Add" runs the same `continuum add` as the CLI and agents (license check, pinned hash, assets,
## a picture from a 3D model, meaning, continuum-credits.json + CREDITS.md, a mapping stub), so there is one
## implementation to trust. It needs Node 22.18+ on PATH; without it the panel shows the command to run.
## Record text is player-written data: shown escaped and capped, never acted on.

const CATALOG := "https://codecustard.github.io/continuum/catalog.json"
const ROLES := ["(guess)", "foe", "hero", "prop", "place", "npc", "scenery", "level"]

var _http: HTTPRequest
var _records: Array = []
var _shown: Array = []
var _q: LineEdit
var _usable: CheckBox
var _list: ItemList
var _info: RichTextLabel
var _role: OptionButton
var _add: Button
var _status: Label
var _thread: Thread


func _ready() -> void:
	name = "Continuum"
	var row := HBoxContainer.new()
	_q = LineEdit.new()
	_q.placeholder_text = "creature, wolf, pond…"
	_q.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_q.text_submitted.connect(func(_t): _filter())
	row.add_child(_q)
	_usable = CheckBox.new()
	_usable.text = "Usable"
	_usable.tooltip_text = "Hide records you'd have to ask the author for"
	_usable.button_pressed = true
	_usable.toggled.connect(func(_b): _filter())
	row.add_child(_usable)
	add_child(row)
	_list = ItemList.new()
	_list.custom_minimum_size = Vector2(0, 220)
	_list.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_list.item_selected.connect(_show)
	add_child(_list)
	_info = RichTextLabel.new()
	_info.bbcode_enabled = true
	_info.fit_content = true
	_info.custom_minimum_size = Vector2(0, 120)
	add_child(_info)
	var row2 := HBoxContainer.new()
	_role = OptionButton.new()
	for r in ROLES:
		_role.add_item(r)
	row2.add_child(_role)
	_add = Button.new()
	_add.text = "Add to project"
	_add.disabled = true
	_add.pressed.connect(_on_add)
	row2.add_child(_add)
	add_child(row2)
	_status = Label.new()
	_status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	add_child(_status)
	_http = HTTPRequest.new()
	add_child(_http)
	_http.request_completed.connect(_on_catalog)
	_status.text = "Loading the catalog…"
	_http.request(CATALOG)


func _on_catalog(result: int, code: int, _h, body: PackedByteArray) -> void:
	var c = JSON.parse_string(body.get_string_from_utf8()) if result == HTTPRequest.RESULT_SUCCESS and code == 200 else null
	if typeof(c) != TYPE_DICTIONARY or c.get("catalog") != "continuum.catalog/0":
		_status.text = "Couldn't load the catalog (%s)." % CATALOG
		return
	_records = c.records.filter(func(r): return r.get("latest", true) and not r.has("chunk_of"))
	_status.text = "%d records." % _records.size()
	_filter()


func _filter() -> void:
	var terms := _q.text.to_lower().split(" ", false)
	_shown = []
	_list.clear()
	for r in _records:
		if _usable.button_pressed and r.get("reuse") == "ask":
			continue
		var hay := " ".join([r.get("name", ""), r.get("summary", ""), r.get("game", ""), r.get("kind", ""), " ".join(r.get("words", []))]).to_lower()
		var ok := true
		for t in terms:
			if not hay.contains(t):
				ok = false
		if ok:
			_shown.append(r)
			_list.add_item("%s  ·  %s from %s" % [ContinuumRecords.safe_text(r.get("name"), 50), r.get("kind", "?"), ContinuumRecords.safe_text(r.get("game"), 30)])
	_add.disabled = true
	_info.text = ""


func _show(i: int) -> void:
	var r: Dictionary = _shown[i]
	var reuse := {"free": "free to use", "credit": "free to use with credit", "share-alike": "use with credit, same license", "ask": "ask the author first"}
	_info.text = "[b]%s[/b]\n%s\n\nLicense: %s (%s)\nBy %s%s\nRef: %s" % [
		ContinuumRecords.safe_text(r.get("name"), 80), ContinuumRecords.safe_text(r.get("summary", ""), 280),
		ContinuumRecords.safe_text(r.get("license", "none"), 40), reuse.get(r.get("reuse"), "?"),
		ContinuumRecords.safe_text(r.get("author", "?"), 60), (" · listed by " + ContinuumRecords.safe_text(r.publisher, 60)) if r.get("publisher") else " · unverified name",
		ContinuumRecords.safe_text(r.get("ref"), 120)]
	_add.disabled = r.get("reuse") == "ask"


## The characters a ref may use (content.md#refs-and-urls): a ref that has anything else is never run.
const SAFE_REF := "^[A-Za-z0-9._~:/#-]{1,2048}$"


static func safe_ref(ref: String) -> bool:
	var re := RegEx.new()
	re.compile(SAFE_REF)
	return re.search(ref) != null


## The command the dock runs (also what you'd type in a terminal). Empty if the ref isn't safe to pass on.
static func command_for(ref: String, role: String, project := "") -> PackedStringArray:
	if not safe_ref(ref):
		return PackedStringArray()
	var args := PackedStringArray(["-y", "github:codecustard/continuum", "add", ref, "--to", "continuum"])
	if project != "":
		args.append_array(["--project", project])
	if role != "" and role != "(guess)":
		args.append_array(["--as", role])
	return args


func _on_add() -> void:
	var r: Dictionary = _shown[_list.get_selected_items()[0]]
	var args := command_for(str(r.ref), _role.get_item_text(_role.selected), ProjectSettings.globalize_path("res://"))
	if args.is_empty():
		_status.text = "Not added: that record's ref has characters refs may not use."
		return
	_add.disabled = true
	_status.text = "Adding %s…" % ContinuumRecords.safe_text(r.get("name"), 60)
	_thread = Thread.new()
	_thread.start(_run.bind(args))


## npx runs with an argument list, never through a shell: nothing in a ref is ever read as a command.
## (Godot's OS.execute goes through /bin/sh on Linux and macOS, even with an argument list, so it isn't used.)
## `--project` tells `add` where the game is, so no `cd` is needed.
func _run(args: PackedStringArray) -> void:
	var r := run_no_shell("npx.cmd" if OS.get_name() == "Windows" else "npx", args)
	call_deferred("_done", r[0], r[1], args)


## Run a program with an argument list and no shell; returns [exit code, stdout + stderr]. -1 if it can't start.
static func run_no_shell(path: String, args: PackedStringArray) -> Array:
	var p := OS.execute_with_pipe(path, args)
	if p.is_empty():
		return [-1, ""]
	var out := PackedStringArray()
	for key in ["stdio", "stderr"]:
		var io: FileAccess = p[key]
		while true:
			var line := io.get_line()
			if io.get_error() != OK:
				if line != "":
					out.append(line)
				break
			out.append(line)
	while OS.is_process_running(p.pid):
		OS.delay_msec(10)
	return [OS.get_process_exit_code(p.pid), "\n".join(out)]


func _done(code: int, out: String, args: PackedStringArray) -> void:
	_thread.wait_to_finish()
	_add.disabled = false
	if code == 0:
		_status.text = ContinuumRecords.safe_text(out, 600)
		EditorInterface.get_resource_filesystem().scan()
	elif code == -1 or out.contains("not found"):
		_status.text = "Node isn't on PATH here. Run this in the project folder:\nnpx " + " ".join(args)
	else:
		_status.text = "Not added: " + ContinuumRecords.safe_text(out, 600)
