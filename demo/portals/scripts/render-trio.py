"""Render the 60 s three-games clip frame by frame (smooth at any machine speed).

Every page runs on a virtual clock: performance.now and requestAnimationFrame are replaced, and
this script advances the clock exactly 1/30 s per frame in every pane, then takes a screenshot.
Real-time screen recording on a machine without a GPU drops to a few fps; this doesn't.

Needs the server running on a fresh relay (npm run portals), Python Playwright, ffmpeg.
  python3 demo/portals/scripts/render-trio.py --out demo/portals/portals-three-games.mp4 [--world sui:<id>] [--seconds 60]
"""
import argparse, asyncio, os, shutil, subprocess, tempfile, time
from playwright.async_api import async_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--base", default="http://127.0.0.1:8787")
ap.add_argument("--chrome", default=None)
ap.add_argument("--out", default="portals-three-games.mp4")
ap.add_argument("--world", default=None)
ap.add_argument("--seconds", type=float, default=60)
ap.add_argument("--fps", type=int, default=30)
args = ap.parse_args()

CLOCK = """(() => {
  let clock = 0; const q = [];
  performance.now = () => clock;
  window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
  window.cancelAnimationFrame = () => {};
  window.__tick = (ms) => { clock += ms; const cbs = q.splice(0); for (const cb of cbs) { try { cb(clock); } catch (e) { console.error(e); } } return cbs.length; };
})();"""

CAP = """(t) => { let c = document.getElementById('cap'); if (!c) { c = document.createElement('div'); c.id = 'cap';
  c.style.cssText = 'position:fixed;left:50%;bottom:20px;transform:translateX(-50%);background:rgba(20,16,28,.9);color:#fff;font:600 21px system-ui;padding:9px 18px;border-radius:8px;z-index:9;max-width:92%;text-align:center';
  document.body.appendChild(c); } c.textContent = t; c.style.display = t ? 'block' : 'none'; }"""

KEY = "([k, type]) => dispatchEvent(new KeyboardEvent(type, { key: k }))"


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
        await page.goto(args.base + "/trio.html?clean" + (f"&world={args.world}" if args.world else ""))
        await page.wait_for_timeout(1500)
        sav = next(f for f in page.frames if "/savanna/" in f.url)
        cozy = next(f for f in page.frames if "flat.html" in f.url)
        side = next(f for f in page.frames if "side.html" in f.url)
        panes = [sav, cozy, side]

        async def tick(n=1):
            for _ in range(n):
                for f in panes:
                    await f.evaluate(f"window.__tick && window.__tick({1000 / args.fps})")

        # Boot: tick until all three are linked.
        for _ in range(600):
            await tick()
            ok = [await f.evaluate("!!(window.portal && window.portal.session.connected)") for f in panes]
            if all(ok):
                break
            await asyncio.sleep(0.05)
        await sav.evaluate("document.getElementById('cx').style.display='none'")
        cap = lambda t: page.evaluate(CAP, t)
        key = lambda f, k, t: f.evaluate(KEY, [k, t])
        await sav.evaluate("window.__dbg.set(-20,-1, -1.3, 0.5, 12)")
        await tick(30)

        total = int(args.seconds * args.fps)
        state = {"fishing": 0, "kept": False}
        t0 = time.time()
        for i in range(total):
            s = i / args.fps
            # --- timeline ---
            if i == 0: await cap("One world record. Three different games, each drawing it its own way.")
            if i == int(5 * args.fps): await cap("Custard savanna (3D) puts the pond's koi and lanterns in its own scenery.")
            if 5 <= s < 13:
                k = (s - 5) / 8
                await sav.evaluate(f"window.__dbg.set({-20 + k * 6.5:.3f}, {-1 - k * 3.2:.3f}, {-1.3 - k * 0.25:.3f}, {0.5 + k * 0.15:.3f}, {12 - k * 3.6:.3f})")
            if i == int(13 * args.fps):
                await cap("Cozy Island (top-down) and Pixel Hop (side-scroller) meet at the same dock.")
                await key(side, "ArrowRight", "keydown")
            if 13 <= s < 20:
                k = (s - 13) / 7
                await cozy.evaluate(f"window.portal.session.moveTo({{x:{0.5 + k * 0.12:.4f}, y:{0.9 - k * 0.38:.4f}}})")
            if i == int(13.6 * args.fps): await key(side, "ArrowRight", "keyup")
            if i == int(20 * args.fps):
                await cap("Each game draws the others its own way: a bean, a pixel knight, a custard.")
                await cozy.evaluate("window.portal.session.send({t:'act', verb:'wave', target:null})")
            if i == int(22 * args.fps): await cozy.evaluate("window.portal.session.say('hi from Cozy Island!')")
            if i == int(26 * args.fps):
                await cap("Pixel Hop fishes with a timing game. The pond's own table decides the catch.")
                await key(side, "f", "keydown"); await key(side, "f", "keyup")
                state["fishing"] = 1
            if state["fishing"] == 1 and s > 27.2 and await side.evaluate("window.portal.game().inZone"):
                await key(side, "f", "keydown"); await key(side, "f", "keyup")
                state["fishing"] = 2
            if state["fishing"] == 2 and s > 30 and not state["kept"]:
                g = await side.evaluate("window.portal.game().popup")
                if g and g not in ("Hooked!",) and s > 33:
                    if g.startswith("Nothing") and s < 40:
                        await key(side, "f", "keydown"); await key(side, "f", "keyup"); state["fishing"] = 1  # try again
                    elif not g.startswith("Nothing"):
                        await key(side, "k", "keydown"); await key(side, "k", "keyup"); state["kept"] = True
                        await cap("Kept: it credits the pond, with proof the relay picked a fair seed.")
            if i == int(50 * args.fps): await cap("Worlds as data. Games as browsers. Nothing owned by one company.")
            # --- advance one frame everywhere, then capture ---
            await tick()
            await asyncio.sleep(0)
            await page.screenshot(path=os.path.join(frames_dir, f"{i:05d}.jpg"), type="jpeg", quality=90)
            if i % 150 == 0:
                print(f"frame {i}/{total} ({time.time() - t0:.0f}s)", flush=True)
        await ctx.close()
        await b.close()
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(args.fps), "-i", os.path.join(frames_dir, "%05d.jpg"),
                    "-c:v", "libx264", "-preset", "medium", "-crf", "23", "-pix_fmt", "yuv420p", "-movflags", "+faststart", args.out], check=True)
    shutil.rmtree(frames_dir)
    print("wrote", args.out, os.path.getsize(args.out), "bytes")


asyncio.run(main())
