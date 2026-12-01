# Portals demo: one world, two engines (local)

**Status: local prototype.** Runs entirely on your machine: no chain, no Walrus, no accounts, no network beyond `npm install`. The smallest proof from the portals idea, minus the publishing steps.

What it shows:

1. **One world record**, *the pond* (`suikoi/world:the-pond`): a dock, the pond and a path; koi, lanterns, lily pads, a keeper; a fishing table in the data.
2. **Two engines load it and build it their own way:** a flat 2D view (Suikoi-style, canvas, ink on washi paper) and a 3D view (three.js, the custard scene). Same places, things and positions; different looks.
3. **Two players meet at the dock** through a small relay, each drawn in the other's style.
4. **Same seed, same catch** in either engine, and each engine re-checks the other's catches.
5. **Filling gaps:** the 3D engine doesn't know Suikoi's words (`suikoi/lantern`, `suikoi/koi`); it maps them onto its own pieces and saves the mapping as translation records crediting the pond.
6. **Bring something home:** keep a koi in one engine; it shows on the shelf in the other, marked "✓ checked" because the catch is re-rolled from the pond's table.

## Play it in a browser (static build)

`npm run site -w demo/portals` builds a static copy into `site/portals/` that runs entirely in the browser: an in-browser relay (a SharedWorker) links the tabs and engines on one device, so the 2D view, the 3D view and the Custard savanna open in separate tabs meet at the dock. Nothing is sent anywhere. Once on GitHub Pages it would live at `/continuum/portals/`. Browsers without SharedWorker (some phones) play offline, one view at a time. Try the static build locally with `?relay=local` on any view.

## Run it

Needs Node 22.18 or newer (runs TypeScript directly) and a browser with WebGL.

```sh
git clone https://github.com/codecustard/continuum
cd continuum
git checkout overnight/portals
npm install
npm test          # world (49), relay (5), demo (11) tests
npm run portals   # builds and serves http://127.0.0.1:8787/
```

Open <http://127.0.0.1:8787/>: both views side by side. Or open `/flat.html` and `/3d.html` in two windows (or two browsers, or two machines on your network with `?relay=ws://<host>:8787`).

**Custard savanna** (`/savanna/`): the studio's real three.js scene, not a stand-in. It has its own pond and dock; the portal layer (`demo/portals/src/savanna.js`) decides where the pond world's dock, pond and path are in the savanna, puts the pond's koi, lanterns, lily pads, bench, sign and keeper there in toon style, and draws visitors from other engines as savanna custards. Walk onto the dock (or press F near the water) to fish; the 2D and 3D views see the savanna custard at the dock. The rest of the savanna reads as the pond world's path.

Try:

- Walk: click (or WASD). Walk off an edge (2D) or through an arch (3D), or use the exit buttons.
- Fish at the dock or the pond. Type the same seed (say `seed-1`) in both views: both get *Showa, 22 cm*.
- Press **Keep it**. The catch appears on **Your shelf** in the other view, "kept in portals-2d", "✓ checked".
- Watch the log: the other engine's catch is re-rolled locally ("✓ re-rolled here, same result").
- 3D panel, **Filled gaps:** `suikoi/lantern → orb-light` (orange, floating), from the saved translation. Add `?fresh` to the 3D URL to interpret again instead of loading the saved one.
- Set your own name: `?handle=koi-custard`. Without it, every view on a device uses the same handle, so what you take home follows you across engines.
- **Fair fishing:** leave the seed empty and the relay picks it and signs it; the take-out carries the signature ("fair seed"). A typed seed is practice.
- **Put it on testnet:** on the shelf, "put on testnet" saves the take-out to Walrus and records it on Sui testnet as a remix of the pond's `ContentRef` (verified parent), signed by your own wallet (Slush or any Sui wallet with testnet SUI).

Other commands:

| Command | What |
| --- | --- |
| `node packages/world/bin/validate.ts <file.json>` | Validate any world record |
| `npm run golden -w packages/world` | Rewrite the golden roll file (only if the roll spec changes on purpose) |
| `npm run translate -w demo/portals` | Re-make the saved translations of the pond |
| `node packages/relay/bin/relay.ts --port 8787` | Relay alone |
| `python3 demo/portals/scripts/smoke.py` | Browser smoke test (needs the server running and Python Playwright; optional) |

## On testnet

The pond is also published on Sui testnet:

| What | ID |
| --- | --- |
| Pond record on Walrus | blob `cX0du7n7-XYGuFeRft5YZRZMDW-Y-8WiHGbAz0SS658` |
| Pond `ContentRef` | [`0x3ccabbacb395002f1991d7c1bdd0ec9a1e49a2911da08611b5891a76b483ea80`](https://suiscan.xyz/testnet/object/0x3ccabbacb395002f1991d7c1bdd0ec9a1e49a2911da08611b5891a76b483ea80) |
| A take-out (*Showa, 22 cm*, seed `seed-1`) | blob `UaMCwp4_ETf5siIOkwxbv-0rhDx9M5uapUXyrhrAX3M`, `ContentRef` [`0x665317f9b947b8f1266ca19d459a665676d319125e2b9980dc40071df7fdef54`](https://suiscan.xyz/testnet/object/0x665317f9b947b8f1266ca19d459a665676d319125e2b9980dc40071df7fdef54), a remix of the pond via `provenance::derive` (verified parent) |

Load the published pond instead of the local file (the views fetch it from a Walrus aggregator and validate it):

```
http://127.0.0.1:8787/?world=walrus:cX0du7n7-XYGuFeRft5YZRZMDW-Y-8WiHGbAz0SS658&ref=sui:0x3ccabbacb395002f1991d7c1bdd0ec9a1e49a2911da08611b5891a76b483ea80
```

Clips (60 s, 1280×720, no audio, both against the published pond): [`demo/portals/portals-demo.mp4`](../demo/portals/portals-demo.mp4) (2D + 3D, `scripts/record-clip.py`) and [`demo/portals/portals-three-engines.mp4`](../demo/portals/portals-three-engines.mp4) (Custard savanna + 2D + 3D, `/trio.html`, relay-picked seed, `scripts/record-trio.py`). IDs also in `deployments/testnet.json`.

## Mocked vs. real

| Part | Tonight | To make it real |
| --- | --- | --- |
| World record | Real format; local file by default, **also on Walrus testnet with a `ContentRef`** | Done for testnet; mainnet later |
| Validator, vocabulary, roll | Real, tested, golden file | Port the roll to Suikoi's and the 3D scene's code; same golden file |
| Engines | Two small stand-in views in `demo/portals` | Suikoi (frozen: HQ's call) and the real 3D custard scene load the record |
| Relay | Real WebSocket relay, local, in memory, no auth | Host one (free tier), add report/mute/kick, rate limits per IP |
| Players | Random pseudonymous handles per browser | Handles per the content spec; Sui address only if the player signs |
| Take-out records | Real format. In the browser: `localStorage` + the relay's **mock record store**. **One on testnet** as a `ContentRef` remix of the pond via `derive` | Let players sign their own take-outs (wallet in the views) |
| Outcome authority | Player-chosen seeds, re-checked by everyone | Relay- or world-chosen seeds for live worlds; signed results |
| AI gap-filling | Rule-based, offline; model hook exists but unused | Optional local model; translations published as remixes |

## 60-second recording script

Headless or by hand, 1280×720, no audio, captions on screen. Start the server, open `/` (both views side by side), clear `localStorage` first.

| Time | On screen | Caption |
| --- | --- | --- |
| 0–6 s | Both views of the dock | "One world record. Two different engines." |
| 6–14 s | Hover the 2D canvas, then the 3D one | "Same places and things. Each engine draws them its own way." |
| 14–22 s | 2D player walks to the left of the dock; the 3D custard sees it move | "Players in different engines meet at the dock." |
| 22–34 s | Type `seed-1` in both, press Fish in each | "Same seed, same catch: Showa, 22 cm. The world's table decides, not the engine." |
| 34–42 s | Press **Keep it** in 2D; 3D shelf updates with ✓ checked | "Take it home. It credits the pond, and anyone can re-check it." |
| 42–52 s | 3D panel **Filled gaps**, then the glowing orange lanterns on the pond | "The 3D engine didn't know 'lantern'. It mapped it to its own piece and saved that." |
| 52–60 s | Both views of the pond | "Worlds as data. Engines as browsers. Nothing owned by one company." |

## What's next (needs Emmanuel)

Publishing the pond and the take-outs to testnet (Walrus + `ContentRef`), making Suikoi or the real 3D scene load the record, and posting a clip are all his decisions. See `claude/overnight-report.md` in the studio project.
