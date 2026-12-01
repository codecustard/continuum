"""Optional browser smoke test for the portals demo.

Needs the server running (npm run portals) and Python Playwright with a Chrome/Chromium.
  python3 demo/portals/scripts/smoke.py [--base http://127.0.0.1:8787] [--chrome /usr/bin/google-chrome] [--shots DIR]
Checks: both views connect and see each other at the dock, same seed gives the same catch,
a kept catch shows up checked on the other view's shelf, the 3D view filled the lantern gap,
and no page errors.
"""
import argparse, asyncio, sys
from playwright.async_api import async_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--base", default="http://127.0.0.1:8787")
ap.add_argument("--chrome", default=None)
ap.add_argument("--shots", default=None)
args = ap.parse_args()

async def main():
    async with async_playwright() as p:
        launch = {"args": ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]}
        if args.chrome: launch["executable_path"] = args.chrome
        b = await p.chromium.launch(**launch)
        ctx = await b.new_context(viewport={"width": 1280, "height": 720})
        errs = []
        pages = {}
        for name, path in (("flat", "/flat.html?dev&handle=koi-custard"), ("3d", "/3d.html?dev&handle=cube-custard")):
            pg = await ctx.new_page()
            pg.on("pageerror", lambda e, n=name: errs.append(f"{n}: {e}"))
            await pg.goto(args.base + path)
            await pg.wait_for_function("window.portal && window.portal.session.connected", timeout=15000)
            pages[name] = pg
        flat, three = pages["flat"], pages["3d"]
        await flat.evaluate("window.portal.session.moveTo({x:0.38,y:0.55})")
        await three.evaluate("window.portal.session.moveTo({x:0.62,y:0.5})")
        await asyncio.sleep(0.6)
        sees = await three.evaluate("[...window.portal.session.players.values()].some(p => p.handle==='koi-custard' && p.place==='dock' && p.at.x===0.38)")
        assert sees, "3D doesn't see the 2D player at the dock"
        results = []
        for pg in (flat, three):
            await pg.fill("[data-seed]", "seed-1")
            await pg.click("[data-fish]")
            await pg.wait_for_function("document.querySelector('[data-result]').textContent.includes('seed-1')", timeout=5000)
            results.append((await pg.inner_text("[data-result] b")).strip())
        assert results[0] == results[1], f"different catches: {results}"
        await flat.wait_for_selector("[data-keep]:not([hidden])")
        await flat.click("[data-keep]")
        await three.wait_for_function("document.querySelector('[data-shelf]').textContent.includes('checked')", timeout=5000)
        gaps = await three.evaluate("[...window.portal.translations.values()].map(x => x.body.of.is + '->' + x.body.piece)")
        assert "suikoi/lantern->orb-light" in gaps, gaps
        if args.shots:
            await flat.screenshot(path=f"{args.shots}/flat.png"); await three.screenshot(path=f"{args.shots}/3d.png")
        assert not errs, errs
        print(f"ok: same catch in both views ({results[0]}), souvenir crossed over and checked, gaps filled: {gaps}")
        await b.close()

asyncio.run(main())
