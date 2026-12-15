# Decisions

Newest first. One line of why each.

## 2026-12-15

- **People who aren't developers can contribute, with an AI agent doing the technical part.** A [start-here page](https://codecustard.github.io/continuum/start-here/) gives one message to paste into any AI helper; the [contribute skill](../.claude/skills/contribute/SKILL.md) asks at most two questions and does every step itself. What games can't describe yet is public in plain words ([open-needs.md](open-needs.md)), and a proposal must start from a real thing that fails today ([proposals/README.md](proposals/README.md)).

## 2026-12-14

- **Meaning first, then games, then ownership.** An item only matters to a second game once that game knows what it is, so shared meaning (vocabulary, kinds, `meaning()`) and games that take things in come first. Ownership goes on top later, only for things where scarcity is the point. Sharing and remixing with credit needs no ownership.
- **Two kinds of portal.** A *link portal* sends the player's browser to another game's URL with a few parameters (compatible with browser-jam portals, plus `carry`, a record the receiver fetches and checks); a *relay portal* brings another world and its players to you over the relay. Drop-in script: `packages/link-portal` ([link-portals.md](link-portals.md)).
- **Crossover: each game keeps its own save; only records travel** (draft [0016](proposals/0016-crossover.md)). A player is `name@game`, vouched for by that game's key in its manifest; a link portal can carry a signed pass. No shared accounts, no central login; a bad pass means an anonymous guest. Take-outs can be signed by the world's game.
- **The chain stays optional.** Games read records from Walrus or a URL and the catalog; Sui holds only credit and lineage. Reading costs no gas, and the hub's live Sui query is fine at today's size. A static snapshot of the Sui list waits until the hub hits rate limits or an outside game wants to list records itself.

## 2026-12-12

After a second architecture audit (private), the fix list. Each step goes through CI before merging.

- **One rule for drafts.** A draft is never an error. 0011 (`origin.credit`) and 0012 (`place.like`) are accepted, now that C++ and C# check them the same way as the reference. 0009 (`picture`) stays a draft: its problems are warnings, in its own optional `picture` conformance section. An unknown place `like` is an error, like an unknown thing `like`, unless the record's vocab is newer. The draft flag path in the MCP server is gone.
- **Refs are data, never shell.** One safe character set for refs and URLs ([content.md](content.md#refs-and-urls-safe-characters)); the catalog, feeds, `add`, the hub's copy command and the Godot dock refuse or quote anything else. `add` keeps assets in `assets/`, refuses reserved names, caps downloads and checks file signatures. Run a game's `check.command` only from a manifest in your own repo.
- **Read a game's own manifest, don't copy it.** `maker/templates.json` is built from Every One Counts' published `/.well-known/continuum.game.json`, pinned by hash; our draft copy is gone.
- **A smaller front door.** `llms.txt` starts at [start.md](start.md); one library table; one relay doc with two modes ([relay.md](relay.md)); decisions and the glossary are current.
- **Pin what can change.** Every https feed entry needs a `hash`; a feed's publisher must be listed for its game in `publishers.json`.
- **Later:** at the January re-store, the lighthouse is republished with `up: "z"` and the catalog gets a "latest" override; the encounter kind (0007) parks then unless a game publishes one and another reads one.
- **Feeds** ([feeds.md](feeds.md)): get a game's records listed without a pull request each. `npx continuum validate` and `feed` work with no clone, and the record page checks pasted JSON, files or a folder.

## 2026-12-11

- **Shared places that stay up.** Server mode gained watch mode (anyone can watch a place without a key), fresh-join nonces, heartbeats on both sides, and visitors that exit when the line drops; the 0010 amendment is accepted. Everything runs with `npx` (relay, keygen, game server, test players).
- **What a record says it is, in every library.** `meaning()` reads a place's or thing's setting, light, props and size from its words, in TypeScript, Godot, C++ and C#; it also suggests shared behaviour words. Library data, not spec.
- **Game manifests** (`continuum.game/0`, [games.md](games.md)): a game says what it eats, which of its pieces suit which behaviour, and how to check a config; the compose-for-a-game skill uses it.
- **One `add` step** (CLI, MCP, skill, Godot dock): bring a record into a game with its license checked, its version pinned, its art and credit saved, and a mapping stub.
- **Drafts:** 0011 (`origin.credit`) and 0012 (`place.like`).
- **Evals on real open-source games** (integration, shared places), run by fresh agents with only the public repo; their friction drove the fixes above.

## 2026-12-08 to 12-09

- **Prebuilt first, your own way allowed.** Each language has a library to start from, and an integration should be the library plus a few hundred lines of mapping. The C++ header writes thing records and `.vox`/`.glb`, reads them back into voxels, reads encounters, fetches and publishes through your own HTTP function, and has server mode with its own Ed25519; `continuum_ws.hpp` is an optional WebSocket client. A C# library for Unity and .NET does the same. The Godot addon has server mode in pure GDScript.
- **Server mode for the relay** (draft 0010): an MMO's own server joins a shared place and speaks for its players.
- **Make it understandable:** the What just happened report, the record page, the enemy recipe.
- **Draft 0009:** a shared `picture` component (a 2D image and alt text).
- **Re-stored** our Walrus records to epoch 659 (about Jan 31, 2027).

## 2026-12-04 to 12-07

- **Draft 0007:** a shared `encounter` kind (waves of creatures), with the reference, Godot and conformance cases.
- **Every One Counts** published a pack and a run; both are in the catalog.
- **Draft 0001** was tried as a demo and parked again.
- **Make-a-world friction** fixed (in/out exits, missing positions, counts, preview); the portals demo lines its three views up.

## 2026-12-03

After an architecture audit (private), the fix-now list. Each step went through CI before merging.

- **One version rule.** `origin.supersedes` names the exact version a record replaces; `parent` only means "made from". References pin exact versions; a catalog finds the latest from the chain. Proposal 0005 accepted trimmed; its head object is parked. Three different version stories were already published.
- **Game names are claims.** Anyone can publish under any `game`. `catalog/publishers.json` lists known publishers (and their Sui addresses); the catalog sets `publisher`, the hub marks the rest "unverified name". An owned name on chain waits for a second outside publisher.
- **Three levels: Reader, Roller, Publisher.** Everything else is an extension. New conformance sections `envelope`, `thing-validate`, `chunk-validate`, `caps`; `world-validate` comes first. The C++ header and the Godot addon now validate worlds, things, chunks and envelopes (0004's second implementation).
- **One limits table** ([content.md#limits](content.md#limits)): records up to 512 KB checked before parsing, one Walrus blob-id pattern (43 characters), `parent` 1–256, `like` always a core noun. Four different caps existed; 120 KB would have broken a published outside record.
- **Small fixes:** relay witnesses carry `verb` (missing = `fish`); `published` must be RFC 3339 with seconds and a zone; asset names and values are checked, with reader caps for model files; Hiili's gallery chunk and earlier world version are in the catalog.
- **Parked: no game needs it yet:** a new proposal status. 0006 (mapping), 0008 (collections) and the kind-records half of 0007 are parked; `hints.mappings` removed. Translation records, the demo interpreter, MCP `map_pieces` and the avatar `look` are demo-only and frozen; the relay's mock `record` message is off unless the demo turns it on.
- **Docs:** the agent guide moved into the integrate-a-game skill; the November roadmap and the Remix note are archived; Python, Go and Rust are "roll ports"; the glossary covers worlds and the words with two meanings.

## 2026-12-02

- **Collections on the hub** (three existing ICP sets; art shown from the chain's gateway). Kept as a hub feature after 0008 was parked; removed Dec 12.
- **Game pages on the hub:** each game's records listed live from Sui ContentRef events plus the catalog, with a "use in my game" panel and a ready-made agent prompt.
- **The hub is public** (`site/hub/`): worlds, things taken home, runs, games, and a developer section.
- **Improve loop** (`evals/loop/`, skill `run-the-loop`): fresh agents do outside-style tasks with only the repo; hidden checks grade them; their friction reports drive fixes. Run on request, not nightly.
- **Import check** (`continuum.expect/0`, `continuum.build/0`, [expect.md](expect.md)): what a world should contain, and a pass/fail check of what a game reports it built. A tool format, not a record kind.

- **`kind: thing` and the `model` component** (proposal 0004, accepted; second implementation owed). From the first outside publisher's friction report: Hiili had to wrap each shared sculpture in a one-place world and invent a component to point at its glTF/voxel files. Now a single object is its own record kind, and any thing can point at its shape with `model`, which engines draw or skip.
- **Grid layout and a C++ header, from the first outside run.** A C++ voxel MMO's agent loaded the pond but built nothing recognizable: a world says what, not where in blocks. `continuum.layout/0` (proposal 0003, accepted) lays any world out on cells the same way in every engine; `ports/cpp/include/continuum.hpp` (no dependencies) does hash, roll, license and layout. AGENTS.md now says to check the result by looking, not by a log line.

## 2026-12-01

- **A library agents can use.** Records can carry a `license` (SPDX; proposal 0002, accepted) and `reuseOf()` turns it into free / credit / share-alike / ask; no license means ask. `site/catalog.json` lists published records (built offline from snapshots in `catalog/`, checked in CI) with what's in each: words, components, tables, links, license. The MCP server gains `search_records`, `get_record`, `fits` (what your engine can draw), `remix` (credits the original; refuses "ask") and `publish` (Walrus testnet only, with an explicit confirm). The `make-a-world` skill makes a world from a description; first one: The Lantern Mine (`examples/worlds/`). Hand-kept catalog for now; discovery from Sui events when there are more records.
- **Spec graph and friction reports.** `spec/graph.json` links each concept to its doc sections, code symbols, tests, conformance sections and implementations; CI (`spec/check.ts`) fails when they drift apart, and generates the conformance "who passes what" table. `spec/impact.ts` answers "what does this change touch?" for a concept, file, symbol or doc section. Friction reports (`docs/friction.md`, an issue form) name `file#section` so fixes land where agents struggled. The reference runner now also checks `packages/relay`'s own `witnessMessage`. Groundwork for improving the docs from real agent runs.
- **Agent-first repo.** `AGENTS.md` (+ `CLAUDE.md` pointer, `site/llms.txt`), five repo skills (`.claude/skills/`: integrate a game, port to a language, propose a spec change, add a vocabulary word, write a conformance test), and a language-neutral **conformance kit** generated from `packages/world` (hash, roll, world-validate, ed25519, witness-message, takeout). Compatibility is defined by passing the kit, so an outside agent can integrate or port without asking anyone. Spec changes go through `docs/proposals/`: proposal + reference change + regenerated cases + a second implementation. CI regenerates the kit and fails on drift.
- **Godot addon: take-out checks.** `ContinuumTakeout.check` re-rolls a take-out against its world and `verify_witness_of` verifies the relay's Ed25519 signature, with the same answers as `packages/world` (fixtures generated from it; CI fails on drift). Ed25519 verify and SHA-512 are pure GDScript (a TweetNaCl port) because Godot has no built-in Ed25519; verify only, no keys. The thing check is lighter than `validateThing` (needs `is`); full thing validation in Godot can come later.
- **Components: ECS across games (Dec 1).** Things carry `components`: name → plain data. Shared ones are vocabulary words (`size`, `holdable`, `owner`); a game's own are namespaced (`suikoi/koi`, `eoc/stats`). Engines read what they know and ignore the rest; data only, systems never travel. Additive, so still `/0`. The spec is now split into layers: [world.md](world.md), [roll.md](roll.md), [takeout.md](takeout.md), [relay.md](relay.md) (optional).
- **Godot addon v0.1** ([godot.md](godot.md), `godot/addons/continuum/`). Plain HTTP only (Sui GraphQL, Walrus aggregator and publisher), so it needs nothing beyond Godot and works in web exports. It reads, walks lineage, finds remixes, rolls tables (matches the golden file) and publishes to Walrus with an unchecked parent. Checked remixes stay outside Godot (a signer script, browser signing or the MCP server) until a hosted signer exists: no Sui signing in GDScript.
- **Portals between worlds.** Doors can carry a `link` to a door in another world ([world.md](world.md#links-portals)). Second world: the Custard savanna (`custard-savanna/world:the-savanna`), linked both ways with the pond. On testnet: savanna `0x814b…4037`, pond v2 `0xbc52…050b` as a `derive`-remix of v1. Two content-addressed records can't both link to each other by address (each address depends on the other's content), so links name worlds (`game/world:id`) and an index resolves names; address links (`sui:`/`walrus:`) work one way.
- **Chunks exercised.** The pond's maple woods are a chunk record loaded on demand; `validateChunk` checks it against the main record (same game, `id#chunk`, no doors/tables, unique ids, exits resolve).
- **Fair seeds.** The relay picks and signs (Ed25519) seeds for live play; take-outs carry the signature. Player seeds stay for practice and offline.
- **Engines on the record:** a real one (the Custard savanna scene) plus the two stand-in views; roll ports in Python, Go and Rust match the golden file; an MCP server and a portal eval for agents.

- **Worlds as data: `kind: world` draft, vocabulary v0, portals demo.** [world.md](world.md), [vocabulary.md](vocabulary.md), `packages/world` (validator, `continuum.roll/0`), `packages/relay`, [portals-demo.md](portals-demo.md). Meaning, not geometry; facts shared, looks per engine.
- **The pond on testnet.** Record on Walrus (`cX0du7n7…S658`), `ContentRef` `0x3cca…ea80`. One take-out (*Showa, 22 cm*, seed `seed-1`) recorded as a remix of it via `provenance::derive` (`0x6653…ef54`): credit for a catch is verified on chain. Browser take-outs stay local; on-chain take-outs need a signer.
- **Shared kinds `world`, `takeout`, `translation`** folded into [content.md](content.md); world references written `game/world:id`.
- **Vocabulary grows by use:** an extension word moves to the core when three unrelated games use it.
- **Relay is a pattern, not a service:** any world or link can run `packages/relay`; the studio runs a reference one when it's hosted.

## 2026-11-27

- **Demo on testnet: `content` package with `ContentRef`.** Package `0xceadf57865927408659b8e0acb543bda5f754e10a5a271c63b15af6a82641aa3`. `publish` for originals, `remix` via `provenance::derive` for verified lineage; refs are frozen so any game can read and remix them. Separate from `continuum` because it's a demo of the content format, not the standard, and adding it to `continuum` would need an upgrade signed with the maintainer's wallet. Reader page at `site/demo/`. Walkthrough: [demo.md](sui/demo.md).
- Package publishing on testnet now costs about 1.06 SUI of computation (was about 0.001 on Nov 22); the faucet needs proof of work for scripted requests.

## 2026-11-26

- **Draft spec for player-made content: `continuum.content/0`** ([content.md](content.md)). A shared envelope (game, kind, id, name, origin, assets, published) around a game-defined body, stored as a Walrus blob. First user: Every One Counts (runs and packs, Walrus testnet). Docs only; the on-chain link (`ContentRef` with `derive`, manifest entry) waits until players actually make content.

## 2026-11-23

- **Fixed the gaps the eval found (#1–#5); manifest task reran at 5/5** (pass^5 1.00, up from 0.00). `witness` takes a list; docs cover unpublished dependency IDs, plain-value slots, caps and omitted `retire`. Summary in `evals/agent/history/2026-11-23-manifest-rerun.json`.
- **First real-agent eval run: pass@1 0.96 (24/25).** Claude Opus 5.5 as a subagent, 5 trials per task, docs only, hidden tests. Summary in `evals/agent/history/2026-11-23-opus-5.5-subagent.json`.

  | Task | pass@1 | pass@5 | pass^5 |
  | --- | --- | --- | --- |
  | 01-slot | 1.00 | 1.00 | 1.00 |
  | 02-derive | 1.00 | 1.00 | 1.00 |
  | 03-record | 1.00 | 1.00 | 1.00 |
  | 04-retire | 1.00 | 1.00 | 1.00 |
  | 05-manifest | 0.80 | 1.00 | 0.00 |

  The one failure: `manifest.json` written to the wrong folder (task wording, #5). Agents' notes found docs/schema gaps that didn't fail checks: one `witness` per manifest (#1, 5 of 5 manifest trials), no guidance for unpublished dependency IDs (#2), deprecated `df::exists_` in snippets (#3), bare-value slot fields (#4). Caveats: same model family as the session that wrote the docs; agents were told, not forced, to stay in their folder; only their final notes were kept, not full transcripts.

- **Registry removed; continuum published to testnet.** Package `0xc2d92a3cea069c9f967f9c913991f2565bf5b073b581c5178f9dba12302796e8`, epoch 1292, one module (`provenance`). Manifests link through MVR metadata. The UpgradeCap is held by the maintainer's dev wallet (`0x3d4f…6365`, a seed-phrase account kept separate from personal wallets); details in `deployments/testnet.json`. Kept upgradeable on testnet; freeze after the two-game proof (roadmap step 10).

## 2026-11-21

- **Evals in the repo.** An agent integration eval (5 tasks, hidden tests, reference and broken solutions) and a docs comprehension eval. Agents will build most integrations, so "can an agent get it right from the docs alone" is the usability test that matters. Failures are treated as docs or API bugs.
- **Draft Rule 4: Retire.** Using up another game's object is central to interop, so it's designed in now: the type's author offers `retire`; retire freezes instead of deleting; the output derives from the input; one `Retired { id, by, into }` event; a `retire` block in the manifest. Named "retire" because it's neutral and covers freeze or delete; games use their own UI words (cook, enshrine).
- **Registry moves to Sui's Move Registry (MVR).** Games put `continuum.manifest` and `continuum.manifest_hash` in their MVR package metadata. Our `registry` module gets removed when continuum is published to testnet. The only thing lost is an on-chain "is registered" check, which is useless because registering is open to anyone; discovery happens off-chain (Hub, Scout, indexers) either way. MVR adds names, source links and version tracking.
- **"Sidecar" renamed to "record"**: plainer word for a game's on-chain record about someone else's object.
- **Docs rewritten for newcomers:** concepts page with one running example, diagrams per rule, FAQ and glossary.
- **Manifest gets an optional `custody` block** (kiosk, locked, transfer policy). Kiosks and sale rules stay each collection's choice, outside the standard.

## 2026-11-20

- **Attested tier deferred.** Design from a real cross-chain case; ship as its own module, not a new `Source` variant.
- **One home chain (Sui) for shared state;** assets stay on their own chains, nothing bridged.
- **Project site on GitHub Pages** from `site/`, deployed by Actions. One static page aimed at builders; neutral wording.
- **Seamless play:** chain only at key moments; zkLogin + sponsored gas by default; records belong to the game so updates need no player signature.

## 2026-11-19

- **Public functions take `&mut TxContext`.** A public signature can't change in an upgrade; `&mut` keeps room.
- **Type names use original package IDs** in records and registry keys, so they survive upgrades.
- **Derive from shared objects is allowed.** Shared objects are public; blocking it adds a rule for nothing.
- **One source per record.** Multi-source objects store several records. Keeps the module small.
- **Kiosk handled client-side** (`borrow_val` → `derive` → `return_val`), not in the module. The standard shouldn't depend on one container.
- **Manifest hash required (32 bytes).** Readers rely on the manifest; a silent swap would break trust.
- **Primitive witnesses rejected.** Anyone can make a `u8` or `vector`.
- **Registry: any Publisher of a package can edit its entry.** Ownership of the package is what matters.
- **No names, approval, fees or removal in the registry.** It's a phone book; trust stays per game.
- **Separate public repo, MIT.** Shared by several games; the code is readable on chain anyway.
- **Work on `main` until something pins a commit;** then branches and PRs.

## 2026-11-15 and earlier

- **Standard = three rules:** open slots, verified provenance, registry + manifest. No shared field names, trust or economy.
- **Collections we don't own get records** (first called sidecars) pointing at the source via `derive` (or CAIP-19 `claim` off-Sui).
- **Minting is permissionless;** an origin stamp separates server-verified from open.
- **Testnet first** with an indexer snapshot for wipes.
