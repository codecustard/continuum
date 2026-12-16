"""Preview a world in the demo games, headless: every place each game can reach, as screenshots.

For checking a world you made (the make-a-world skill, step 8) without clicking around.
Needs the server running (`npm start` in demo/portals) and Python Playwright.
  python3 demo/portals/scripts/preview.py <world-ref> [--out DIR] [--handle NAME] [--base http://127.0.0.1:8787]

<world-ref> is what `?world=` takes: `<game>/world:<id>` for a file in examples/worlds/ (the build
copies them all), `walrus:<blobId>` or `sui:<ContentRef id>`.

For each game (Cozy Island, Pixel Hop, the 3D view, the savanna) it walks the world's exits from the
start, place by place, saves <out>/<game>-<place>.png, and reports page errors and any place a game
couldn't get to. Exits are taken the way a player's exit button does (session.go); whether a player
can walk to them is the game's business and shows in the screenshots.
Exit code 1 if any game had a page error or couldn't load the world.
"""
import argparse, asyncio, json, os, sys
from playwright.async_api import async_playwright

ap = argparse.ArgumentParser()
ap.add_argument("world")
ap.add_argument("--base", default="http://127.0.0.1:8787")
ap.add_argument("--out", default="preview")
ap.add_argument("--handle", default=None, help="the visitor's name in the pictures (default: preview-<game>)")
ap.add_argument("--chrome", default=None)
args = ap.parse_args()

GAMES = [("cozy-island", "flat.html", 1000, 750), ("pixel-hop", "side.html", 1000, 600), ("3d", "3d.html", 1000, 750), ("savanna", "savanna/", 1000, 750)]
WALK = """async (to) => {
  const s = window.portal.session;
  const e = (s.currentPlace.exits || []).find((e) => e.to === to || e.to.endsWith(':' + to));
  return e ? await s.go(e) : false;
}"""


async def main():
    os.makedirs(args.out, exist_ok=True)
    bad = False
    async with async_playwright() as p:
        launch = {"args": ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]}
        if args.chrome:
            launch["executable_path"] = args.chrome
        b = await p.chromium.launch(**launch)
        for name, path, w, h in GAMES:
            pg = await b.new_page(viewport={"width": w, "height": h})
            errs = []
            pg.on("pageerror", lambda e: errs.append(str(e).splitlines()[0][:160]))
            await pg.goto(f"{args.base}/{path}?world={args.world}&handle={args.handle or 'preview-' + name}")
            try:
                await pg.wait_for_function("window.portal && window.portal.session && window.portal.session.world", timeout=20000)
            except Exception:
                print(f"{name}: did not load the world. {errs[:2]}")
                bad = True
                await pg.close()
                continue
            places = await pg.evaluate("window.portal.session.world.body.places.map((p) => ({ id: p.id, exits: (p.exits || []).map((e) => e.to) }))")
            graph = {pl["id"]: pl["exits"] for pl in places}
            start = await pg.evaluate("window.portal.session.place")
            seen, path_to = [start], {start: []}
            queue = [start]
            while queue:  # breadth-first over the exits
                cur = queue.pop(0)
                for nxt in graph.get(cur, []):
                    nxt = nxt.split(":")[-1]
                    if nxt in graph and nxt not in path_to:
                        path_to[nxt] = path_to[cur] + [nxt]
                        seen.append(nxt)
                        queue.append(nxt)
            reached = []
            for place in seen:
                # walk there from the start each time: reload, then follow the exits in order
                if place != start:
                    await pg.reload()
                    await pg.wait_for_function("window.portal && window.portal.session && window.portal.session.world", timeout=20000)
                    ok = True
                    for step in path_to[place]:
                        ok = ok and await pg.evaluate(WALK, step)
                        await pg.wait_for_timeout(400)
                    if not ok:
                        continue
                await pg.wait_for_timeout(2500)
                await pg.screenshot(path=os.path.join(args.out, f"{name}-{place}.png"))
                reached.append(place)
            missing = [pid for pid in graph if pid not in reached]
            print(f"{name}: {len(reached)}/{len(graph)} places" + (f", not reached: {', '.join(missing)}" if missing else "") + (f", page errors: {errs[:3]}" if errs else ""))
            bad = bad or bool(errs)
            await pg.close()
        await b.close()
    print(f"screenshots in {args.out}/")
    sys.exit(1 if bad else 0)


asyncio.run(main())
