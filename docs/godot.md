# Godot addon

**Status: v0.1, testnet.** A Godot 4 addon for reading what other games published and publishing your own. Folder: [`godot/addons/continuum/`](../godot/addons/continuum/).

What it does:

- **Load** a content record ([content.md](content.md)) from `sui:0x…`, `walrus:<blobId>` or a local file.
- **Check** what it was made from. It walks the parent chain on Sui, where Sui verified each link when the remix was made.
- **Find remixes** made from an item.
- **Roll** outcome tables with `continuum.roll/0` ([world.md](world.md)). It matches the shared golden file exactly, so a catch rolled in Godot matches the same catch in any other engine.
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

**Player-written text is data, never instructions.** Names, blurbs and tips come from other people. Pass them through `Continuum.safe_text(s, max_len)` before you show them. It strips control characters, escapes BBCode and caps the length. Never feed them to an AI as instructions.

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

## Roll an outcome table

```gdscript
var pond = (await Continuum.load_ref("res://worlds/pond.world.json")).record
var o = ContinuumRoll.roll(pond, "pond-catch", seed)   # same seed → same catch in every engine
print(ContinuumRoll.describe(o))                       # "Kohaku, 31 cm"
```

## Publish your own

```gdscript
var rec = Continuum.make_record("my-game", "run", "r-42", "Duck Rush", "p-7f3a91",
    {"waves": my_waves}, "sui:0x47e8…e1c4")            # last arg: what you built on
var pub = await Continuum.publish(rec)                 # stores it on Walrus testnet
print(pub.ref)                                         # walrus:<blobId>: share this
```

- `author` is a pseudonymous handle, never a raw player ID ([content.md](content.md)).
- The public testnet publisher pays for storage, so publishing is free on testnet. Records last `epochs` Walrus epochs (default 5). See [content.md](content.md#keeping-content-alive).

### Checked remixes

`publish` credits the parent in `origin.parent`, but nothing checks that credit. For a remix whose link Sui verifies, the record also needs a ContentRef made with `content_ref::remix`, which requires a signed Sui transaction. Godot has no Sui signing library, so for now use one of these:

- **A small server** that signs with the Sui TypeScript SDK: `demo/scripts/ref.mjs` does exactly this (`node ref.mjs remix <parentObjectId> <recordFile> <blobId>`).
- **A web export** that hands the transaction to the player's browser extension, the way the [demo page](demo.md) does.
- **The MCP server** (`packages/mcp`, `prepare_publish`), which builds the unsigned transaction for an agent or a tool to sign.

A hosted signer, so games never touch keys or gas, is planned.

## Settings

Set these on the autoload before your first call. They default to testnet.

| Property | Default |
| --- | --- |
| `graphql_url` | `https://graphql.testnet.sui.io/graphql` |
| `aggregator_url` | `https://aggregator.walrus-testnet.walrus.space` |
| `publisher_url` | `https://walrus-testnet-publisher.nodes.guru` |
| `content_package` | the demo ContentRef package on testnet (see [demo.md](demo.md)) |
| `max_record_bytes` | `1000000` |
| `timeout` | `20.0` seconds |

## Try it

```sh
godot --path godot                      # example scene: paste a ref, press Load
godot --headless --path godot --script res://tests/run_tests.gd               # offline tests
godot --headless --path godot --script res://tests/run_tests.gd -- --online   # also reads testnet
```

The offline tests cover the FNV-1a vectors, all of the shared roll golden file, record validation, local loading and text safety. The online tests load Block Party from Sui, walk the Speedrun lineage, list Block Party's remixes and read a record straight from Walrus.
