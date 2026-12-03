# Credit on Sui (optional)

Records, worlds, rolls and take-outs work without any chain. These pages are about the optional part: proving on Sui who made what from what, and games building on each other's Sui objects.

| Doc | What's in it |
| --- | --- |
| [concepts.md](concepts.md) | The Sui side with one running example: objects, slots, provenance |
| [standard.md](standard.md) | The rules: open slots, verified provenance, manifest, retire (draft) |
| [integrating.md](integrating.md) | How a game joins the Sui standard: levels 0–3 |
| [architecture.md](architecture.md) | Modules, who signs what, seamless play, other chains |
| [demo.md](demo.md) | Testnet demo: one item, two games, verified lineage |
| [faq.md](faq.md) | Questions people asked about the Sui standard |

Where records meet Sui: a record can be listed as a `ContentRef` object, and a remix's ContentRef is made with `provenance::derive`, so its parent link is verified ([content.md](../content.md#on-chain-contentref-demo-testnet)).

## Package

`move/continuum`

| Module | What it does |
| --- | --- |
| `provenance` | `derive` makes a verified record from a source object in the same transaction. `claim` makes an unverified record from a CAIP-19 ID (other chains, typed-in IDs). Records name the game that made them and can't be copied or forged. |
| `registry` | *Being removed: manifest links move to Sui's Move Registry (MVR).* |

```move
public struct MyGame has drop {}   // witness: no public constructor

let p = continuum::provenance::derive(MyGame {}, &koi, ctx);
// store `p` inside the new object
```

A source in a Kiosk: `kiosk::borrow_val`, then `derive`, then `kiosk::return_val`, all in one transaction. Readers check `p.is_verified()`, `p.source_is<T>()` and `p.deriver_package()`, then decide whether to trust that package.

**Linking your manifest:** create your package's MVR record with your UpgradeCap, then set `continuum.manifest` (URL) and `continuum.manifest_hash` (sha256 hex) with `@mvr/metadata::package_info::set_metadata`. Format: [`manifest/schema.json`](../../manifest/schema.json).

```sh
cd move/continuum && sui move build && sui move test
```

Current IDs: [`deployments/`](../../deployments/). Testnet can be wiped; after a wipe the packages are republished and these files are updated.
