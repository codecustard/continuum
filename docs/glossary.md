# Glossary

Plain-word definitions. The first table is records and worlds (what most games use); the second is the Sui standard (optional credit on chain). Some words mean different things in each: see the last table.

## Records and worlds

| Term | Meaning |
| --- | --- |
| **Content record** | A JSON document (`continuum.content/0`) any game can load: an envelope (game, kind, id, name, origin, published, license) and a body. Published on Walrus or any https URL; untrusted until you check it. See [content.md](content.md). |
| **World** | A record of kind `world`: places joined by exits, things in them, doors in, optional outcome tables. Says what is there, not how it looks. See [world.md](world.md). |
| **Place** | One area of a world, with a size (small, medium, large). |
| **Thing** | Something in a place, or a record of kind `thing` on its own: what it `is` (a word), what it's `like` (a core noun), a description, optional components. |
| **Component** | Plain data on a thing: shared ones (`size`, `holdable`, `owner`, `model`) or a game's own (`suikoi/koi`). Engines read what they know and ignore the rest. |
| **Door** | Where a visitor enters a world; may link to a door in another world (a relay portal). |
| **Link portal** | Walking into it sends the player's browser to another game's URL with a few query parameters (name, colour, speed, a carried record). No relay, no server, no live players. See [link-portals.md](link-portals.md). |
| **Relay portal** | You stay in your own game; another world and its players come to you over the relay. See [relay.md](relay.md). |
| **Pass** | Draft 0016: a short claim signed by a player's home game (`pip@pond` is going to the meadow, carrying this, for the next 120 seconds, once). Bad or missing pass = anonymous guest. Proves who sent you, not what you own. See [proposals/0016-crossover.md](proposals/0016-crossover.md). |
| **Game key** | A game's Ed25519 public key, named as `key` in its game manifest; it vouches for its players (`name@game`) and signs take-outs from its worlds. |
| **Guest save** | What a game keeps for a visitor, keyed by a verified `name@game`. The receiving game's own data; without a verified pass, keep nothing. |
| **Carry** | The `carry` link-portal parameter: a record ref the player brings. The receiver fetches and checks it and shows it with its credit; it proves the record exists, not that the player owns it. |
| **Chunk** | More places for a big world, in a separate record loaded on demand. |
| **Roll** | `continuum.roll/0`: the same seed gives the same outcome from a world's table in every engine. See [roll.md](roll.md). |
| **Take-out** | A record of something a visitor took home from a world (a catch), with the roll that made it, so any game can check it. See [takeout.md](takeout.md). |
| **Relay** | An optional server where players from different engines meet in one world; it can pick and sign fair seeds. Two modes: peer (each client joins) and server (a game's own server joins and speaks for its players). See [relay.md](relay.md). |
| **Watch** | Following a shared place through the relay without joining: no key, never shown, sees everyone there. See [relay.md](relay.md#watch). |
| **Feed** | A `continuum.feed/0` file listing a publisher's records, registered once so the catalog picks up new ones without a pull request each. See [feeds.md](feeds.md). |
| **Game manifest** | A `continuum.game/0` file a game publishes (in its repo or at `/.well-known/continuum.game.json`): what it eats, its pieces, how to check a config. Not a record. See [games.md](games.md). |
| **Meaning** | `meaning()`: what a place or thing says it is (setting, light, props, size, suggested behaviours), read from its words by every library. Library data, not spec. See [meaning.md](meaning.md). |
| **Credit** | `origin.credit`: a list of people and sources to credit beyond the author and parent. See [content.md](content.md#credit). |
| **Picture** | The `picture` component (draft 0009): a 2D image and alt text for a thing. |
| **Vocabulary** | The small list of shared words (nouns, verbs, components); games add namespaced words of their own. See [vocabulary.md](vocabulary.md). |
| **Levels** | Reader, Roller, Publisher: what an implementation must pass in the conformance kit for each goal. |

## Sui standard (optional)

| Term | Meaning |
| --- | --- |
| **Object** | A thing on Sui with its own ID, like a koi. Usually owned by a wallet; the owner signs to change it. |
| **Type** | What kind of object it is, e.g. `Koi`. Its full name includes its package's address, so a lookalike can't pass as it. |
| **Module** | The code that defines a type. Only it can create the type or touch its fields. |
| **Package** | A published bundle of modules, identified by an address (package ID). |
| **UID** | An object's identity field. Code with `&mut UID` can attach extra data to the object. Private to the type's module unless exposed. |
| **Dynamic field** | Extra named data attached to an object after creation. Built into Sui. |
| **Key** | The name of a dynamic field, usually a small struct. Only the module that defines the key struct can create it. |
| **Slot** | Continuum's word for one game's dynamic field on another game's object. |
| **`uid_mut`** | The public function Rule 1 asks types to expose, so other games can attach slots. Aborts if the owner locked the object. |
| **Lock** | An owner switch on a Continuum object that stops new slots. |
| **Retire** | Continuum's word for taking an object out of play: marked retired, `Retired` event, then frozen. Offered only by the type's own module. |
| **Freeze** | Sui's way to make an object permanent and read-only, owned by nobody (`transfer::public_freeze_object`). |
| **Witness** | A small struct a game defines with no public constructor. Passing it proves "this call comes from that game's code". |
| **Provenance** | A record that an object was made from another one, and by which game. Made by `derive` (verified) or `claim` (unverified). |
| **`derive`** | `continuum::provenance::derive(witness, &source, ctx)`: makes a verified provenance record; the source must be in the same transaction. |
| **`claim`** | Makes an unverified provenance record from a CAIP-19 ID, for sources the chain can't check. |
| **Record** | An object a game owns that points at someone else's object (through `derive` or `claim`) and holds the game's data about it. Used when the object has no slots. |
| **Manifest** | A JSON file describing a game's types, field meanings, slots, witness, license and custody. Linked on chain with its hash. |
| **Content record** | A JSON blob (format `continuum.content/0`) describing something a player made: game, kind, author, what it was remixed from, and the game's own body. Off chain, untrusted until the reader re-checks it. See [content.md](content.md). |
| **Reference** | A string pointing at an item: `kind:id`, `game/kind:id`, `walrus:<blobId>`, `sui:<objectId>` or CAIP-19. A claim until checked. |
| **MVR (Move Registry)** | Sui's registry of package metadata: names, source links, versions. Continuum games add their manifest link there. |
| **UpgradeCap** | The object that controls upgrades of a package. Needed to create its MVR record. |
| **Kiosk** | A personal display case for NFTs on Sui. Supports creator sale rules and listing without giving up the item. |
| **Owner cap (KioskOwnerCap)** | The key to a kiosk. Whoever holds it controls the kiosk and its items. |
| **Transfer policy** | A creator's sale rules for a type held in kiosks, e.g. royalty. Every sale must pass them. |
| **Locked** | An item in a kiosk that can only leave through a sale. |
| **Kiosk extension** | An app the owner installs in a kiosk; it gets its own storage there. |
| **CAIP-19** | A chain-neutral ID format for assets on any chain, e.g. `eip155:1/erc721:0x…/771`. |
| **Transaction (PTB)** | One signed bundle of calls that succeeds or fails as a whole. |
| **zkLogin** | Sui sign-in with a social account; no wallet popups. |
| **Sponsored gas** | The game pays transaction fees, so players don't need SUI. |

## Words with two meanings

| Word | In records and worlds | In the Sui standard |
| --- | --- | --- |
| **Record** | A JSON content record on Walrus | An object a game owns on Sui that points at someone else's object |
| **Witness** | A relay's signature over a seed (`continuum.witness/0`) | A Move struct proving a call comes from a game's code |
| **Derive** | `body.derive` in a take-out: the world and roll it came from | `provenance::derive`, the Move call that records verified provenance |
| **Levels** | Reader, Roller, Publisher (conformance) | Levels 0–3 of joining the standard ([integrating.md](sui/integrating.md)) |
| **Chunk** | Extra places of a world, in their own record | Not used (but in a voxel game it usually means a cube of terrain) |
| **Manifest** | A game manifest (`continuum.game/0`): what a game eats and how to check it | The Sui manifest: a game's on-chain description of its slots ([standard.md](sui/standard.md)) |
