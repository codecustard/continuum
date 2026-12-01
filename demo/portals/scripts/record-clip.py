"""Record the 60 s portals clip (docs/portals-demo.md), headless, 1280x720, no audio.
Needs the server running on a fresh relay (npm run portals), Python Playwright, ffmpeg.
  python3 demo/portals/scripts/record-clip.py --out demo/portals/portals-demo.mp4 [--world walrus:<blobId>] [--ref sui:<id>]
"""
import argparse, asyncio, glob, os, shutil, subprocess, tempfile
from playwright.async_api import async_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--base", default="http://127.0.0.1:8787")
ap.add_argument("--chrome", default=None)
ap.add_argument("--out", default="portals-demo.mp4")
ap.add_argument("--world", default=None)
ap.add_argument("--ref", default=None)
args = ap.parse_args()

CAP = """(t) => { let c = document.getElementById('cap'); if (!c) { c = document.createElement('div'); c.id = 'cap';
  c.style.cssText = 'position:fixed;left:50%;bottom:26px;transform:translateX(-50%);background:rgba(20,16,28,.88);color:#fff;font:600 22px system-ui;padding:10px 18px;border-radius:8px;z-index:9;max-width:90%;text-align:center';
  document.body.appendChild(c); } c.textContent = t; }"""

async def main():
    tmp = tempfile.mkdtemp()
    async with async_playwright() as p:
        launch = {"args": ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]}
        if args.chrome: launch["executable_path"] = args.chrome
        b = await p.chromium.launch(**launch)
        ctx = await b.new_context(viewport={"width": 1280, "height": 720}, record_video_dir=tmp, record_video_size={"width": 1280, "height": 720})
        page = await ctx.new_page()
        q = "?h2d=koi-custard&h3d=cube-custard"
        if args.world: q += "&world=" + args.world
        if args.ref: q += "&ref=" + args.ref
        await page.goto(args.base + "/" + q)
        await page.wait_for_timeout(500)
        flat = next(f for f in page.frames if "flat.html" in f.url)
        three = next(f for f in page.frames if "3d.html" in f.url)
        for f in (flat, three):
            await f.wait_for_function("window.portal && window.portal.session.connected", timeout=20000)
        cap = lambda t: page.evaluate(CAP, t)
        await cap("One world record. Two different engines."); await page.wait_for_timeout(6000)
        await cap("Same places and things. Each engine draws them its own way."); await page.wait_for_timeout(8000)
        await cap("Players in different engines meet at the dock.")
        for i in range(16):
            await flat.evaluate(f"window.portal.session.moveTo({{x:{0.5 - i*0.008:.3f}, y:{0.85 - i*0.02:.3f}}})")
            await three.evaluate(f"window.portal.session.moveTo({{x:{0.5 + i*0.008:.3f}, y:{0.85 - i*0.018:.3f}}})")
            await page.wait_for_timeout(450)
        await cap("Same seed, same catch. The world's table decides, not the engine.")
        for f in (flat, three):
            await f.fill("[data-seed]", "seed-1"); await page.wait_for_timeout(1200)
            await f.click("[data-fish]"); await page.wait_for_timeout(2500)
        await page.wait_for_timeout(3500)
        await cap("Take it home. It credits the pond, and anyone can re-check it.")
        await flat.click("[data-keep]")
        await three.evaluate("document.querySelector('[data-shelf]').scrollIntoView({block:'center'})")
        await page.wait_for_timeout(8000)
        await cap("The 3D engine didn't know Suikoi's lanterns. It mapped them to its own pieces.")
        await three.evaluate("document.querySelector('[data-exit=pond]').click()")
        await flat.evaluate("document.querySelector('[data-exit=pond]').click()")
        await three.evaluate("window.scrollTo(0,0); document.getElementById('panel').scrollTop = 0")
        await page.wait_for_timeout(10000)
        await cap("Worlds as data. Engines as browsers. Nothing owned by one company."); await page.wait_for_timeout(8000)
        await ctx.close(); await b.close()
    webm = glob.glob(os.path.join(tmp, "*.webm"))[0]
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", webm, "-ss", "0.6", "-t", "60", "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "28", "-pix_fmt", "yuv420p", "-movflags", "+faststart", args.out], check=True)
    shutil.rmtree(tmp)
    print("wrote", args.out, os.path.getsize(args.out), "bytes")

asyncio.run(main())
