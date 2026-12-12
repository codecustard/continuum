# Demo: one item, two games (Sui testnet)

A run made in **Every One Counts** is stored on Walrus, recorded on Sui as a `ContentRef`, then read, drawn and remixed by a second game. Each remix's link to its parent is made with Continuum's `provenance::derive`, so the lineage is verified on chain.

**Live page:** https://codecustard.github.io/continuum/demo/

## What's on testnet

| What | ID |
| --- | --- |
| `continuum` package (provenance) | `0xc2d92a3cea069c9f967f9c913991f2565bf5b073b581c5178f9dba12302796e8` |
| `content` package (`ContentRef`) | `0xceadf57865927408659b8e0acb543bda5f754e10a5a271c63b15af6a82641aa3` |
| Original: *Block Party* (Every One Counts) | ContentRef `0x47e8725c9a53b2917922c3db5bfac3dfd6743e0889a54fb8c84f73bf2878e1c4`, record blob `f0vP2hOST23DjxJ0yCv77GqFIC7jkeQOOyBSXVgXxPY` |
| Remix: *Block Party, Goose Rush* (demo game) | ContentRef `0x8f274fcb5a5d79d2c88c381031fb481cf3cc978ab0667574fbbc01a6c01ee515`, record blob `n49uDq3gLVwA-Kheij1H5cr8WCokNf_r-XMIVNM3XCA` |
| Remix of the remix: *…, Speedrun* (made from the page with a wallet) | ContentRef `0xe96a136211ad81d8e19bab1858e763eda87ef564a67553128bc4d57660a01e80` |
| Fourth link: *…, Speedrun, Goose Rush* (made while recording the clip) | ContentRef `0x879af74cdfbead905e6a95163d76cde9f028ae574608a22e0e0bdd5ca26a8397`, tx `A13fQLRyNxuzAbiCZAahhAHKvDvQghre8eCBKwGaumJd` |

Explorer: `https://suiscan.xyz/testnet/object/<id>`. Records: `https://aggregator.walrus-testnet.walrus.space/v1/blobs/<blob id>`. Walrus testnet keeps the blobs for 53 epochs (to around Jan 31, 2027); store them again before then if the demo must stay up.

The `content` package is separate from `continuum` on purpose: it's a demo of the content format, not part of the standard, and adding it to `continuum` would need an upgrade signed with the maintainer's wallet. It links to the published `continuum` package (`move/continuum/Published.toml`). Its UpgradeCap is held by the throwaway deploy key.

## How it works

1. **Made in game A.** *Block Party* is a studio run from Every One Counts (`weeks/block-party.json`), written as a `continuum.content/0` record ([content.md](../content.md)) and stored on Walrus. Every One Counts can load it back: `https://ones.suikoi.life/?walrus=<blob id>` (that makes a local copy on the server).
2. **Recorded on Sui.** `content_ref::publish` makes a `ContentRef` (game, kind, author handle, name, blob ID) and freezes it, so any game can read it in any transaction.
3. **Read in game B.** The demo page reads the `ContentRef` from Sui GraphQL, fetches the record from the Walrus aggregator, checks it (schema, size cap, escaped text) and draws the waves its own way.
4. **Remixed in game B.** "Remix it here" changes the run, stores the new record on Walrus, then asks the wallet to sign `content_ref::remix(parent, …)`. That calls `provenance::derive` with the parent object, so the new `ContentRef` carries a verified link to it.
5. **Lineage.** The page walks parent links on chain back to the original and shows them as a family tree, each link marked "checked on Sui". It also lists the remixes made from the item shown ("Remixes of this"), found from the package's `Published` events and re-checked against each remix's own `derive` link. IDs, Walrus links and the `provenance::derive` details are under "For developers".

## Run it yourself

- **Read:** open the live page, or paste any ContentRef ID.
- **Remix:** install a Sui wallet (Slush), switch it to **testnet**, get testnet SUI (faucet), open the page, pick a remix. The page stores the record through a public Walrus testnet publisher (it pays the storage).
- **From scripts** (`demo/`):
  ```sh
  cd demo && npm install
  node scripts/put-blob.mjs records/block-party.json 53          # -> blob id
  CONTENT_PKG=0xcead…1aa3 SUI_KEY_FILE=key.txt node scripts/ref.mjs publish records/block-party.json <blob id>
  CONTENT_PKG=0xcead…1aa3 SUI_KEY_FILE=key.txt node scripts/ref.mjs remix <parent ContentRef> records/goose-rush.json <blob id>
  ```
  `key.txt` holds a testnet-only `suiprivkey…` secret.
- **Rebuild the page:** `cd demo && npm run build` (writes `site/demo/app.js`). IDs live in `site/demo/config.js`.
- **Move tests:** `cd move/content && sui move test` (4 tests).

## Limits (on purpose, for a demo)

- Testnet only; records and refs are public and permanent.
- One witness for every game: `derived_by` says "the content module", not which game. Production would give each game its own witness.
- `game`, `author` and the record's text are what the publisher wrote; only the parent link and the blob's content are verified.
- The original is a studio run, not a player's. Player content replaces it after the Every One Counts Reddit test.

## Clip

**[demo/archive/continuum-demo.mp4](../../demo/archive/continuum-demo.mp4)** (archived) (60 s, 1280×720, no audio, captions on screen). Recorded in a headless browser against the live sites; nothing is staged:

| Time | On screen | Caption |
| --- | --- | --- |
| 0:00–0:07 | Every One Counts loads *Block Party* from its Walrus record (`ones.suikoi.life/?walrus=f0vP2h…`) | A level from the game Every One Counts, saved on Walrus |
| 0:07–0:14 | Suiscan: the original ContentRef `0x47e8…e1c4`, fields (game, author, blob ID) | It's registered on Sui: which game, who made it, where it's stored |
| 0:14–0:22 | Demo page reads it from Sui and draws the level | A different app reads it from Sui and shows it its own way |
| 0:22–0:38 | Click *Speedrun*: the record goes to Walrus, then `content_ref::remix` is signed with the testnet deploy key (a script stands in for the wallet; no wallet window). Real time | Make your own version (signed here with a testnet key) / Saved. Your version is now on Sui testnet |
| 0:38–0:44 | The new item's family tree: it links back to *Block Party*, the link checked by `derive` | It links back to the original. Sui checks the link, so it can't be faked |
| 0:44–0:50 | A remix of a remix of a remix (`0x879a…8397`): four items | Remixes of remixes keep the whole trail |
| 0:50–0:55 | Suiscan: the remix transaction | The real transaction on Sui testnet |
| 0:55–1:00 | Repo and demo links | |

Recording scripts: `demo/clip/` (Playwright + ffmpeg). Running them makes a new remix on testnet.
