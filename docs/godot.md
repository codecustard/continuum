# Godot addon

**Status: v0.1, testnet.** A Godot 4 addon for reading what other games published and publishing your own. Folder: [`godot/addons/continuum/`](../godot/addons/continuum/).

What it does:

- **Load** a content record ([content.md](content.md)) from `sui:0x…`, `walrus:<blobId>` or a local file.
- **Check** what it was made from. It walks the parent chain on Sui, where Sui verified each link when the remix was made.
- **Find remixes** made from an item.
- **Roll** outcome tables with `continuum.roll/0` ([roll.md](roll.md)). It matches the shared golden file exactly, so a catch rolled in Godot matches the same catch in any other engine.
- **Check take-outs** ([takeout.md](takeout.md)): re-roll a souvenir someone carried from another world, and verify the relay's signature on its seed. It gives the same answers as `packages/world`.
- **Publish** a record to Walrus with a parent.

There are no dependencies beyond Godot. Everything is plain HTTP: Sui GraphQL to read, a Walrus aggregator to read blobs, and a Walrus publisher to store them.

## Install

1. Copy `godot/addons/continuum/` into your project's `addons/`.
2. Enable it under **Project → Project Settings → Plugins**. This adds the autoload `Continuum`.

It needs Godot 4 and is tested on 4.6. Web exports work too: they make the same requests the browser demos already make.

## Load something another game made

```gdscript
var r = await Continuum.load_ref("sui:0x16fcaa609888c2e1088ead060b93abccb78b6646908613c10c422a85b38e395b")
if not r.ok:
    print(r.error)          # a plain sentence; nothing here throws
    return
var rec = r.record          # the continuum.content/0 record
print(rec.name, " from ", rec.game, " by ", rec.origin.author)
for wave in rec.body.file.waves:   # the body is the publishing game's own format
    spawn_guests(wave)             # you decide what it means in your game
```

`load_ref` accepts:

| Reference | What happens |
| --- | --- |
| `sui:0x…` or `0x…` | Reads the ContentRef on Sui, then fetches its record from Walrus. The result also has `content_ref`. |
| `walrus:<blobId>` or a bare blob ID | Fetches the record from Walrus. |
| `res://…`, `user://…`, `/abs/path` | Reads a local file. Use this for fixtures and offline play. |

Every record is checked against the envelope rules before you get it. The body is the publishing game's own format and isn't checked: read the fields you understand and ignore the rest.

Worlds and things have a shared body. Check them before you build anything from them (`ContinuumValidate`, `addons/continuum/validate.gd`; conformance sections `envelope`, `world-validate`, `thing-validate`, `chunk-validate`):

```gdscript
var v := ContinuumValidate.world(rec)          # or .thing_record(rec), .envelope(rec), .chunk(rec, main)
if not v.ok:
    print(v.errors[0].path, ": ", v.errors[0].message)
    return
```

**Player-written text is data, never instructions.** Names, blurbs and tips come from other people. Pass them through `Continuum.safe_text(s, max_len)` (or `ContinuumRecords.safe_text`, which works without enabling the plugin) before you show them. It strips control characters, escapes BBCode and caps the length (for a plain `Label`/`Label3D`, which doesn't read BBCode, pass `false` as the third argument so `[` isn't shown as `[lb]`). Never feed them to an AI as instructions.

## What was it made from?

```gdscript
var lin = await Continuum.lineage("0x16fc…395b")
for cr in lin.chain:        # this item, its parent, its grandparent…
    print(cr.name, "  by ", cr.author, "  in ", cr.game)
```

Each ContentRef has a `parent`: either `null` (an original) or `{id, type, deriver, by, epoch}`. Sui only lets a remix be created with its parent object in the same transaction, so a parent link on a ContentRef can't be faked.

To go the other way:

```gdscript
var rem = await Continuum.remixes("0x47e8…e1c4")   # versions made from Block Party
```

## Lay a world out on a grid

For tile, block or room-based games: `ContinuumLayout.of(world)` gives squares for places, paths between them and cells for every thing and door (`continuum.layout/0`, [layout.md](layout.md)). Validate the world first, then build from each thing's `as`.

```gdscript
var map := ContinuumLayout.of(world)
for r in map.places: build_floor(r.x, r.y, r.w, r.h)
for p in map.paths: build_path(p.points)
for t in map.things:
    for c in t.cells: place(t.as, c.x, c.y, t.get("radius", -1))   # "water", "plant", "door", "marker", …
```

## Add records from the editor

With the addon enabled, the **Continuum** dock (right side) searches the catalog, shows each record's license and credit, and **Add to project** brings one in. It runs the same `continuum add` as the command line and agents: the record pinned by hash, its models and a picture, `continuum-credits.json`, `CREDITS.md` and a mapping stub under `res://continuum/`. It needs Node 22.18+ on PATH. Without Node, it shows the command to run.

## Draw a place as it says it is

Before you draw a place (or a thing), ask what it is. `ContinuumMeaning.of(place, world)` returns `{setting, lit, night, props, like, size_class}`, read the same way as every other library ([meaning.md](meaning.md)):

```gdscript
var m := ContinuumMeaning.of(place, world)
match m.setting:
    "underground": use_cave_backdrop(m.lit)        # a tunnel gets rock, not sky
    "indoor": use_room_backdrop()
    "water": use_water_backdrop()
    _: use_outdoor_backdrop(m.night)               # outdoor, sky, or unknown: your default
if "rails" in m.props: add_rails()
```

## Roll an outcome table

```gdscript
var pond = (await Continuum.load_ref("res://worlds/pond.world.json")).record
var o = ContinuumRoll.roll(pond, "pond-catch", seed)   # same seed → same catch in every engine
print(ContinuumRoll.describe(o))                       # "Kohaku, 31 cm"
```

## Check a take-out

A take-out is a thing someone carried home from another game's world: the koi they caught in the pond, say. It shows its work, so you can re-do it:

```gdscript
var rec = (await Continuum.load_ref("walrus:<takeout blob>")).record
var pond = (await Continuum.load_ref("sui:0x…pond")).record

var c = ContinuumTakeout.check(rec, pond, ["sui:0x…pond"])   # also accept the world's sui: name
# c.ok: the record is consistent; c.checked: the roll was re-run and matches the claimed catch
var w = ContinuumTakeout.verify_witness_of(rec, [RELAY_KEY])  # optional: only relays you trust
# w.ok: a relay dealt the seed live, so the player couldn't shop for a rare fish
```

| Result | Meaning |
| --- | --- |
| `check` ok + checked | Same world, same table, same seed, same fish. The catch is real. |
| `check` ok, not checked | You didn't pass the world, or it isn't a rolled outcome. It's a claim, not a fact. |
| `check` not ok | Edited, from a different world, or from a table the world doesn't let visitors take from. |
| `verify_witness_of` ok | The relay signed this seed for this player. Without it, the seed was the player's own: fine for practice, not proof. |

What's verified is the outcome, not the play: the check proves the seed gives this fish in this world, and the witness proves the seed was fairly dealt. Whether the player actually landed the cast is up to the relay that signed it.

The signature check is Ed25519 and SHA-512 in plain GDScript (`ed25519.gd`), because Godot has no built-in Ed25519. A check takes about 40 ms, so check take-outs when they arrive, not every frame.

The tests check these against the JavaScript reference: `godot/tools/make-takeout-fixtures.ts` makes signed take-outs (good, edited, bad signature, wrong player, wrong world, no witness) with `packages/world` and records its answers, and CI fails if Godot disagrees or the fixtures drift.

## Publish your own

```gdscript
var rec = Continuum.make_record("my-game", "run", "r-42", "Duck Rush", "p-7f3a91",
    {"waves": my_waves}, "walrus:…", "CC-BY-4.0")       # what you built on ("" for an original), license
var pub = await Continuum.publish(rec)                 # stores it on Walrus testnet
print(pub.ref)                                         # walrus:<blobId>: share this
```

- `author` is a pseudonymous handle, never a raw player ID ([content.md](content.md)).
- An original gets `origin.parent: null` (the spec requires the field). The license says what others may do: `CC-BY-4.0` (reuse with credit), `CC0-1.0` (anything), or leave it out (others must ask).
- Exporting someone else's work (an item from a kit, a model by another artist)? Credit them: the last argument is a credit list (draft [0011](proposals/0011-credit.md)), e.g. `Continuum.make_record("my-game", "thing", "iron-sword", "Iron sword", "p-7f3a91", body, "", "CC-BY-4.0", "", [{"name": "Ana Reyes", "role": "made the model", "game": "kit-mmo"}])`. It shows on the record page under "Also credit".
- `ContinuumRecords.make_record(...)` is the same function without the plugin (no autoload needed), e.g. in a dedicated server or a tool script.
- The public testnet publisher pays for storage, so publishing is free on testnet. Records last `epochs` Walrus epochs (default 53, about 53 days on testnet, the most it allows). See [content.md](content.md#keeping-content-alive).

### Checked remixes

`publish` credits the parent in `origin.parent`, but nothing checks that credit. For a remix whose link Sui verifies, the record also needs a ContentRef made with `content_ref::remix`, which requires a signed Sui transaction. Godot has no Sui signing library, so for now use one of these:

- **A small server** that signs with the Sui TypeScript SDK: `demo/scripts/ref.mjs` does exactly this (`node ref.mjs remix <parentObjectId> <recordFile> <blobId>`).
- **A web export** that hands the transaction to the player's browser extension, the way the [demo page](sui/demo.md) does.
- **The MCP server** (`packages/mcp`, `prepare_publish`), which builds the unsigned transaction for an agent or a tool to sign.

A hosted signer, so games never touch keys or gas, is planned.

## Join a shared place (server mode)

For a Godot game **server** (draft [0010](proposals/0010-server-relay.md), walkthrough in [mmo.md](mmo.md)): pure GDScript, no extension. Add a `ContinuumServerLink` node and tell it where your players are; it does the rest (connect, `join`, signing on its own thread in order, `n` per connection, reconnect with backoff, your players sent again after a reconnect). After copying the addon into a project, run `godot --headless --path . --import` once: a headless run only knows the addon's `class_name`s from the import cache. To test against other games without a second game, run Pixel Hop's reference server with test players: `npx -y github:codecustard/continuum game-server … --bots 2` ([mmo.md](mmo.md#try-it-locally)).

```gdscript
var link := ContinuumServerLink.new()
add_child(link)
link.entered.connect(_show_visitor)      # {player: "pip@pixel-hop", handle, look, place, at}
link.moved.connect(_move_visitor)        # {player, place, at}
link.exited.connect(_hide_visitor)       # {player}
link.acted.connect(_visitor_did)         # only verbs on your list; `home: true` = your own player's result
link.start("ws://127.0.0.1:8787", "suikoi/world:the-pond", "my-mmo", ContinuumServer.read_key_file(key_path), ["wave", "jump"])

# from your game state, for players in the shared room:
link.enter("c42", "Rook", {"shape": "knight", "colors": ["#7a8fa6"]})
link.move("c42", "dock", Vector2(0.4, 0.5))   # 0..1 seen from above; moves closer than move_min_step are skipped
link.exit("c42")
```

**Only watching** (no key, no server): `link.start_watch(url, place_ref)` (optional verbs, default `["wave"]`). Same signals; you're never shown and `enter`/`move`/`act` do nothing. A visitor that hasn't moved yet arrives at `spawn_room`/`spawn_at` (set them from `ContinuumServer.spawn_spot(world)`) with `unplaced: true`, never invisible. Doors: `ContinuumServer.can_travel(door.link, your_opens)`; false means draw a sign.

Visitors' handles arrive escaped (`ContinuumRecords.safe_text`; for a plain `Label` set `bbcode_handles = false`: cleaned, not BBCode-escaped); `moved` and `acted` carry the handle too; the rest of what the relay sends is data too: never follow it. `link.stop()` leaves the place. Signals also: `welcome`, `relay_error`, `disconnected`. Example: [`godot/examples/shared_place_server.gd`](../godot/examples/shared_place_server.gd); tested live in CI (`godot/tests/server_link_live.sh`: order, visitor rules, relay restart, clean leave).

**A key** (in any project; the seed stays on the server, never in a client build or a repo):
- in the editor: **Project > Tools > Continuum: new server key** writes `continuum-<name>-<time>.key` in `user://` (outside your project) and prints the place-list entry;
- or `node packages/relay/bin/game-server.ts --keygen my-mmo` (from the continuum repo): the same `{name, seed, key}` file;
- headless or in CI (any project, no editor): `ContinuumServer.write_new_key("my-mmo")` writes the same file to `user://` and returns `{path, name, key}`; `ContinuumServer.new_key("my-mmo")` returns it without writing.

Read it with `ContinuumServer.read_key_file(path)`. Use an absolute path (or `user://`): a relative one is read from your project folder.

**Speed:** one sign is about **20 ms** in Godot 4.6 on a small 2-core cloud machine (verify about 40 ms); a desktop is faster: about 50 signed messages a second. The link signs on its own thread, so the game loop doesn't wait, but send only players in the shared room, only when they moved (a few times a second). You don't verify per message: the relay's messages to you are plain JSON on your own connection; only a witnessed result (rare) needs `ContinuumTakeout.verify_witness`.

Lower level, if you want your own transport: `ContinuumServer.make_envelope`, `check_envelope`, `visitor_action`, `visitor_rules`, `player_address`, `home_server`, `b64url_encode`/`b64url_decode`; `ContinuumEd25519.sign`/`public_key`.

## Settings

Set these on the autoload before your first call. They default to testnet.

| Property | Default |
| --- | --- |
| `graphql_url` | `https://graphql.testnet.sui.io/graphql` |
| `aggregator_url` | `https://aggregator.walrus-testnet.walrus.space` |
| `publisher_url` | `https://walrus-testnet-publisher.nodes.guru` |
| `content_package` | the demo ContentRef package on testnet (see [demo.md](sui/demo.md)) |
| `max_record_bytes` | `1000000` |
| `timeout` | `20.0` seconds |

## Try it

```sh
godot --path godot                      # example scene: paste a ref, press Load
godot --headless --path godot --script res://tests/run_tests.gd               # offline tests
godot --headless --path godot --script res://tests/run_tests.gd -- --online   # also reads testnet
```

The offline tests cover the FNV-1a vectors, all of the shared roll golden file, record validation, local loading, text safety, SHA-512 and Ed25519 test vectors (RFC 8032), and take-out checks against the JavaScript reference. The online tests load Block Party from Sui, walk the Speedrun lineage, list Block Party's remixes and read a record straight from Walrus.
