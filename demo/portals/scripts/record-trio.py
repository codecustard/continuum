"""Record the 60 s three-engine clip (Custard savanna + 2D + 3D on one world), headless, 1280x720.
Needs the server running (npm run portals, fresh relay), Python Playwright, ffmpeg.
  python3 demo/portals/scripts/record-trio.py --out demo/portals/portals-three-engines.mp4 [--world walrus:<id>] [--ref sui:<id>]
"""
import argparse, asyncio, glob, os, shutil, subprocess, tempfile, time
from playwright.async_api import async_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--base", default="http://127.0.0.1:8787")
ap.add_argument("--chrome", default=None)
ap.add_argument("--out", default="portals-three-engines.mp4")
ap.add_argument("--world", default=None)
ap.add_argument("--ref", default=None)
args = ap.parse_args()

CAP = """(t) => { let c = document.getElementById('cap'); if (!c) { c = document.createElement('div'); c.id = 'cap';
  c.style.cssText = 'position:fixed;left:50%;bottom:22px;transform:translateX(-50%);background:rgba(20,16,28,.9);color:#fff;font:600 21px system-ui;padding:9px 18px;border-radius:8px;z-index:9;max-width:92%;text-align:center';
  document.body.appendChild(c); } c.textContent = t; }"""

async def main():
    tmp = tempfile.mkdtemp()
    async with async_playwright() as p:
        launch = {"args": ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]}
        if args.chrome: launch["executable_path"] = args.chrome
        b = await p.chromium.launch(**launch)
        ctx = await b.new_context(viewport={"width": 1280, "height": 720}, record_video_dir=tmp, record_video_size={"width": 1280, "height": 720})
        page = await ctx.new_page()
        t0 = time.monotonic()
        q = "?"
        if args.world: q += "world=" + args.world + "&"
        if args.ref: q += "ref=" + args.ref
        await page.goto(args.base + "/trio.html" + q)
        await page.wait_for_timeout(800)
        sav = next(f for f in page.frames if "/savanna/" in f.url)
        flat = next(f for f in page.frames if "flat.html" in f.url)
        three = next(f for f in page.frames if "3d.html" in f.url)
        for f in (sav, flat, three):
            await f.wait_for_function("window.portal && window.portal.session.connected", timeout=90000)
        await sav.evaluate("document.getElementById('cx').style.display='none'")
        await sav.evaluate("window.__dbg.set(-20,-1, -1.3, 0.5, 12)")
        await page.wait_for_timeout(1500)
        start = time.monotonic() - t0
        cap = lambda t: page.evaluate(CAP, t)
        await sav.evaluate("window.__dbg.set(-20,-1, -1.3, 0.42, 12)")
        await cap("One world record. Three engines, each drawing it its own way."); await page.wait_for_timeout(5000)
        await cap("The Custard savanna puts the pond's dock, koi and lanterns in its own scenery.")
        for i in range(14):
            await sav.evaluate(f"window.__dbg.set({-20 + i*0.5:.2f}, {-1 - i*0.25:.2f}, {-1.3 - i*0.02:.3f}, {0.5 + i*0.012:.3f}, {12 - i*0.3:.2f})")
            await page.wait_for_timeout(500)
        await cap("Players from the 2D and 3D engines arrive at the dock, drawn as savanna custards.")
        for i in range(16):
            await flat.evaluate(f"window.portal.session.moveTo({{x:{0.5 - i*0.01:.3f}, y:{0.9 - i*0.03:.3f}}})")
            await three.evaluate(f"window.portal.session.moveTo({{x:{0.5 + i*0.012:.3f}, y:{0.9 - i*0.035:.3f}}})")
            await page.wait_for_timeout(560)
        await cap("The link picks the seed. Every engine rolls the pond's table and gets the same catch.")
        caught = False
        for _ in range(6):
            await flat.click("[data-fish]"); await page.wait_for_timeout(1700)
            if not await flat.is_hidden("[data-keep]"): caught = True; break
        await page.wait_for_timeout(2500)
        await cap("Take it home: credited to the pond, with proof the seed was fair.")
        if caught: await flat.click("[data-keep]")
        await flat.evaluate("document.querySelector('[data-shelf]').scrollIntoView({block:'center'})")
        await three.evaluate("document.querySelector('[data-shelf]').scrollIntoView({block:'center'})")
        await page.wait_for_timeout(8000)
        await cap("Worlds as data. Engines as browsers. Nothing owned by one company.")
        await page.wait_for_timeout(7000)
        await ctx.close(); await b.close()
    webm = glob.glob(os.path.join(tmp, "*.webm"))[0]
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", webm, "-ss", f"{start:.2f}", "-t", "60", "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "28", "-pix_fmt", "yuv420p", "-movflags", "+faststart", args.out], check=True)
    shutil.rmtree(tmp)
    print("wrote", args.out, os.path.getsize(args.out), "bytes")

asyncio.run(main())
