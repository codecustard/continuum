"""Render the ~38 s pitch clip: three games side by side, one pond, one catch that shows up in all three.

Frame by frame on a virtual clock (like render-trio.py), so it plays smoothly at any machine speed.
Plain captions only. The catch uses a fixed practice seed so every render shows the same koi
(golden case seed-1: a 22 cm Showa); in the live demo the relay picks the seed.

Needs the server on a fresh relay (npm start -w demo/portals), Python Playwright, ffmpeg.
  python3 demo/portals/scripts/render-pitch.py --out demo/portals/portals-pitch.mp4 [--world sui:<id>] [--chrome /usr/bin/google-chrome]
"""
import argparse, asyncio, os, shutil, subprocess, tempfile, time
from playwright.async_api import async_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--base", default="http://127.0.0.1:8787")
ap.add_argument("--chrome", default=None)
ap.add_argument("--out", default="portals-pitch.mp4")
ap.add_argument("--world", default=None)
ap.add_argument("--fps", type=int, default=30)
ap.add_argument("--seed", default="seed-1")
args = ap.parse_args()

CLOCK = """(() => {
  let clock = 0; const q = [];
  performance.now = () => clock;
  window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
  window.cancelAnimationFrame = () => {};
  window.__tick = (ms) => { clock += ms; const cbs = q.splice(0); for (const cb of cbs) { try { cb(clock); } catch (e) { console.error(e); } } return cbs.length; };
})();"""
KEY = "([k, type]) => dispatchEvent(new KeyboardEvent(type, { key: k }))"

# (start second, caption html); None = hide
CAPTIONS = [
    (0, "Three games. One pond."),
    (5, "Each game draws everyone its own way."),
    (12, "Catch it in one game…"),
    (19.5, "…and it's yours in the others too."),
]
END_AT, TOTAL = 28.5, 34.5


async def main():
    frames_dir = tempfile.mkdtemp()
    async with async_playwright() as p:
        launch = {"args": ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]}
        if args.chrome:
            launch["executable_path"] = args.chrome
        b = await p.chromium.launch(**launch)
        ctx = await b.new_context(viewport={"width": 1280, "height": 720})
        await ctx.add_init_script(CLOCK)
        page = await ctx.new_page()
        await page.goto(args.base + "/?record" + (f"&world={args.world}" if args.world else ""))
        await page.wait_for_timeout(2500)
        cozy = next(f for f in page.frames if "flat.html" in f.url)
        side = next(f for f in page.frames if "side.html" in f.url)
        sav = next(f for f in page.frames if "/savanna/" in f.url)
        panes = [page, cozy, side, sav]

        async def tick(n=1):
            for _ in range(n):
                for f in panes:
                    await f.evaluate(f"window.__tick && window.__tick({1000 / args.fps})")

        for _ in range(600):  # boot until all three are linked
            await tick()
            if all([await f.evaluate("!!(window.portal && window.portal.session.connected)") for f in (cozy, side, sav)]):
                break
            await asyncio.sleep(0.05)
        await side.evaluate(f"window.__fishSeed = {args.seed!r}")
        # Spread everyone out on the dock so names don't overlap.
        w = await sav.evaluate("(() => { const p = window.portal.toWorld('dock', {x: 0.36, y: 0.72}); return [p.x, p.z]; })()")
        await sav.evaluate(f"window.__dbg.set({w[0]}, {w[1]}, -1.6, 0.62, 12)")
        await cozy.evaluate("window.portal.session.moveTo({x: 0.66, y: 0.86})")
        await page.evaluate("setCaption('')")
        await tick(45)
        key = lambda f, k, t: f.evaluate(KEY, [k, t])

        total = int(TOTAL * args.fps)
        state = {"fishing": 0, "kept": False}
        t0 = time.time()
        for i in range(total):
            s = i / args.fps
            for at, text in CAPTIONS:
                if i == int(at * args.fps):
                    await page.evaluate("(t) => setCaption(t)", text)
            # bo walks up the dock in Cozy Island; pip hops in Pixel Hop
            if 1 <= s < 6:
                k = (s - 1) / 5
                await cozy.evaluate(f"window.portal.session.moveTo({{x:{0.66 - k * 0.12:.4f}, y:{0.86 - k * 0.3:.4f}}})")
            if i == int(2 * args.fps): await key(side, " ", "keydown"); await key(side, " ", "keyup")
            if i == int(6.5 * args.fps):
                await cozy.evaluate("window.portal.session.send({t:'act', verb:'wave', target:null})")
                await cozy.evaluate("window.portal.session.say('hi!')")
            if i == int(8 * args.fps): await side.evaluate("window.portal.session.say('hey bo!')")
            if i == int(9.5 * args.fps): await sav.evaluate("window.portal.session.say('nice hat')")
            # fishing in Pixel Hop: cast, then hit F in the green
            if i == int(13 * args.fps):
                await key(side, " ", "keydown"); await key(side, " ", "keyup")
            if i == int(14 * args.fps):
                await key(side, "f", "keydown"); await key(side, "f", "keyup"); state["fishing"] = 1
            if state["fishing"] == 1 and s > 15.2 and await side.evaluate("window.portal.game().inZone"):
                await key(side, "f", "keydown"); await key(side, "f", "keyup"); state["fishing"] = 2
            if state["fishing"] == 2 and not state["kept"] and s >= 19.5:
                await key(side, "k", "keydown"); await key(side, "k", "keyup"); state["kept"] = True
            if i == int(END_AT * args.fps):
                await page.evaluate("setCaption(''); endCard('Worlds as data. Games as browsers.<br>Nothing owned by one company.<small>Continuum · an open standard for game worlds</small>')")
            await tick()
            await asyncio.sleep(0)
            await page.screenshot(path=os.path.join(frames_dir, f"{i:05d}.jpg"), type="jpeg", quality=90)
            if i % 150 == 0:
                print(f"frame {i}/{total} ({time.time() - t0:.0f}s) fishing={state['fishing']} kept={state['kept']}", flush=True)
        if not state["kept"]:
            print("WARNING: the catch was never kept")
        await ctx.close()
        await b.close()
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(args.fps), "-i", os.path.join(frames_dir, "%05d.jpg"),
                    "-c:v", "libx264", "-preset", "medium", "-crf", "23", "-pix_fmt", "yuv420p", "-movflags", "+faststart", args.out], check=True)
    shutil.rmtree(frames_dir)
    print("wrote", args.out, os.path.getsize(args.out), "bytes")


asyncio.run(main())
