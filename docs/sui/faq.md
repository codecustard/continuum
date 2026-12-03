# FAQ

Questions people actually asked while designing this. Terms: [glossary.md](../glossary.md).

### Isn't composability already part of Sui Move?

Half of it. Sui gives the building blocks: objects that move between packages, public functions anyone can call, dynamic fields for attaching data, keys only their module can create, Kiosk, and transactions that chain many calls. What it doesn't give:

- **Access to another type's `UID`.** An object's fields are private to its module, so other games can't attach data unless the author exposes it. Rule 1 is the convention to expose it.
- **"Made from" proof.** Nothing native records that one object came from another. Rule 2 adds that.
- **Meaning and license.** Types show structure, not what fields mean or how art may be reused. Rule 3 adds that.

Continuum is the thin layer of conventions on top, like ERC-721 on Ethereum.

### What does provenance actually solve? Isn't it just storing an ID?

A plain ID is a claim; `derive` is proof.

With a plain field like `made_from: koi #123`, a copycat game can mint "Official Dragon from Koi #123" without ever having that koi, do it a hundred times, or point at a koi that doesn't exist, and nobody agreed to it.

With `derive(&koi)`, the real koi must be in the transaction. So it exists, Move has checked it really is a `Koi`, and its owner signed. The record also names which game made it, so readers can ignore games they don't trust.

Examples: a Ryumon dragon proving it came from a real S-grade koi; Tindahan giving a bonus only to a signature dish cooked in a real rare koi's pattern; another game trusting that Gang Wars' "12 wins" record is about that actual One.

It doesn't stop the same koi being used twice; "one dragon per koi" is the game's own rule (a derived-object address keyed by the koi's ID is a neat way to enforce it).

### Doesn't Sui's transaction history already show where things came from?

Partly. Off-chain, every transaction records which objects went in and which were created, so an indexer can see that Dish #9 was created in a transaction where Koi #123 was an input. Two gaps:

- **Move contracts can't see transaction history.** A contract only sees the objects passed to it, so an on-chain check ("was this made from a real rare koi?") needs the proof inside the object.
- **History doesn't say what the inputs mean.** A transaction may use several objects; it doesn't say which one was the source or which game vouches for it.

Sui's derived objects aren't provenance either: `derived_object::claim(parent, key)` gives a predictable, one-per-key address under a parent, which is useful for finding and deduplicating records, but it doesn't prove the source was ever present.

### So Rule 1 is just making the `UID` public?

Yes. By default a type's `UID` is private to its module. Move lets the author expose it with a public function. Rule 1 asks Continuum types to do that, under the name `uid_mut`, with an owner lock.

### "Only you can create your key": who is "you"?

The **code**: the module that defines the key struct, not a person or wallet. If Gang Wars defines `GangWarsSlot`, only code inside that Gang Wars module can write `GangWarsSlot {}`. Other games can't make it, so they can't write or remove Gang Wars' slots. People can still call Gang Wars' public functions, which create the key internally, so Gang Wars' code decides what gets written.

### Is a slot a predefined placeholder?

No. Nothing is predefined. "Slot" is our word for one piece of extra data attached to an object. A game can attach as many as it likes, each under its own key type (`GangWarsRecordSlot`, `GangWarsBuildingsSlot`, ...), holding any storable value.

### Can a game use up another game's object?

Only if the object's author allows it. In Move, only a type's own module can freeze or delete its objects, so Suikoi decides whether Tindahan may "cook" a koi whole, and under what rules. The draft Rule 4 ("retire") is the shared way to do it: the consuming game derives its output first, then calls the author's `retire`, which freezes the koi instead of deleting it and emits a `Retired` event.

### Why freeze instead of delete?

Others point at your objects: children through `parents`, dishes and dragons through provenance, other games through slots. Deleting breaks all of those links. A frozen object stays on chain forever, read-only and owned by nobody, so the family tree stays whole and nothing can bring it back into play.

### Isn't retiring just transferring the object to the game?

Close, but not the same. A transfer works without the author's help, and the object stays live: the game could resell or re-gift it, and you're trusting the game. Retire is guaranteed by the type's own code: the object is out of play for good and that's provable. Use a transfer when the object keeps living somewhere (a koi retired to a restaurant's pond as decor); use retire when it must be gone for good.

### How dangerous is retiring?

It's the riskiest mechanic, because it's permanent. A buggy or malicious game could retire someone's best item. Guards: the owner approves each game, the lock blocks it, the type sets rules (e.g. no S-grade), and the game's UI always confirms. On chain, consent is just the owner's signature, so the type's own rules are the real defense.

### Can anyone add anything to my objects?

Only within limits. With Rule 1, other games can attach **their own** slots to **individual objects**, and only when the object's owner signs. They can't change your fields, your code, or other games' slots, and the owner can lock an object. Without Rule 1, nobody but your module can attach anything.

### What's a record, and why not just use my database?

A record is an object your game owns that points at someone else's object (through `derive`) and holds your data about it, e.g. Gang Wars' wins for One #123. Compared with your own database: other games can read it and trust the link, and it outlives your server. Use records when the object's author didn't adopt Rule 1, which is most existing collections.

### Do collections have to change anything to be used?

No, except for slots. Reading, provenance and records all work on any Sui object as it is. Only slots need the author to expose `uid_mut`.

| Piece | Who opts in |
| --- | --- |
| Slots | The object's author |
| Provenance | The game making the new thing |
| Records | The game |
| Manifest | Each game that wants to be found |

### What is a Kiosk, and does Continuum need it?

A Kiosk is a personal display case for NFTs. It lets a collection's creator enforce sale rules (royalties), and lets owners list items without handing them to a marketplace. Continuum doesn't need or require Kiosk; whether to use it is each collection's choice, outside the standard.

If objects sit in Kiosks, games take them out and put them back within one transaction (`kiosk::borrow_val` and `kiosk::return_val`) to read, derive from, or attach slots to them. The optional `custody` block in the manifest tells builders this up front.

### Are Kiosk extensions an alternative to slots?

They're a third place to keep data. An app installed in a kiosk gets its own storage there and can write it without asking again. The data stays in that kiosk, though, so it doesn't follow an item when it's sold. Slots and records do.

### Kiosk owner vs NFT owner?

Normally the same person: whoever holds the kiosk's owner cap controls the NFTs in it. On chain the NFT's owner is recorded as the kiosk object. They can differ if the cap is transferred, held by a contract, or an app was given limited rights. To find a holder, follow the kiosk to whoever holds its cap.

### Why use Sui's Move Registry (MVR) instead of our own registry?

Decided: MVR. It already holds package metadata (names, source links, versions) and accepts custom keys, so the manifest link lives there as `continuum.manifest` and `continuum.manifest_hash`. What we give up: a contract can't check "is this package registered?" on chain. That check was close to useless, because anyone can register; contracts that need to restrict input check specific games or keep their own allowlist. Discovery happens off-chain either way. Packages that already destroyed their UpgradeCap can't create an MVR record; a fallback can be added if that ever matters.

### Why Sui first?

Objects, dynamic fields, Kiosk, social sign-in (zkLogin) and sponsored gas fit this design best. Reading other chains is planned early: assets stay on their chains, shared game data lives on Sui.

### Do players have to approve a transaction for everything?

No. Only key moments go on chain (minting, breeding, enlisting an NFT), and each is one transaction. With social sign-in and sponsored gas, players see no wallet popups. Records let a game update its data without asking the player again.
