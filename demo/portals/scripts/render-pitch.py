"""Render the ~36 s pitch clip: three games side by side, one pond.

The story it must tell: everyone sees the same people and actions (walking, jumping, casting);
only the person who caught something gets the result (the big catch card, in their own game);
the result travels with that person (the others see Pip catch it and carry it, credited).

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

# (start second, caption html); the catch caption is shown when the catch is kept
CAPTIONS = [
    (0, "Three games. One pond."),
    (4.5, "Everyone sees everyone.<small>Pip walks and jumps in Pixel Hop. The other two games show it their way.</small>"),
    (11, "Pip goes fishing…<small>Everyone sees the cast.</small>"),
    (23, "It's Pip's now, in any game.<small>Pip carries the koi in Cozy Island and in the savanna, credited to where it was caught.</small>"),
]
CATCH = "…and catches a koi.<small>Only Pip gets the catch card. The others see Pip catch it.</small>"
HINTS = [(23.5, 0), (27, 2)]  # (second, panel index) highlighted in beat 5: Cozy Island, then the savanna
END_AT, TOTAL = 31, 37
# scale an iframe (panel j) up around a point, k in 0..1 (record mode only; presentation)
ZOOM_JS = """([j, k, o]) => { const f = document.querySelectorAll('.game iframe')[j]; f.parentElement.style.overflow = 'hidden';
  f.style.transformOrigin = `${o[0] * 100}% ${o[1] * 100}%`; f.style.transform = k ? `scale(${1 + k * 1.2})` : ''; }"""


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
        # Pip starts on the path end of the dock place (Pixel Hop runs path, left, to pond, right);
        # bo stands beside the dock in Cozy Island; mika on the dock in the savanna.
        await side.evaluate("window.portal.me.x = 0.12 * 320")
        await cozy.evaluate("window.portal.session.moveTo({x: 0.66, y: 0.55})")
        w = await sav.evaluate("(() => { const p = window.portal.toWorld('dock', {x: 0.42, y: 0.62}); window.__savanna.player.position.set(p.x, p.y, p.z); return [p.x, p.z]; })()")
        await sav.evaluate(f"window.__dbg.set({w[0]}, {w[1]}, -1.6, 0.62, 12)")
        await page.evaluate("setCaption('')")
        await tick(45)
        key = lambda f, k, t: f.evaluate(KEY, [k, t])
        tap = lambda f, k: asyncio.gather(key(f, k, "keydown"), key(f, k, "keyup"))

        # where Pip stands in Cozy Island's canvas (0..1), to zoom toward
        cozy_pip = None
        def zoom(s):  # Cozy Island's zoom (0..1) during beat 5
            if s < HINTS[0][0] or s >= END_AT: return (0, 0) if s >= END_AT else None
            k = min(1, (s - HINTS[0][0]) / 0.8) if s < HINTS[1][0] else max(0, 1 - (s - HINTS[1][0]) / 0.5)
            return (k,)

        total = int(TOTAL * args.fps)
        state = {"walking": False, "walked": False, "fishing": 0, "kept": False}
        t0 = time.time()
        for i in range(total):
            s = i / args.fps
            for at, text in CAPTIONS:
                if i == int(at * args.fps):
                    await page.evaluate("(t) => setCaption(t)", text)
            for at, k in HINTS:
                if i == int(at * args.fps):
                    await page.evaluate("(k) => document.querySelectorAll('.game').forEach((g, j) => g.classList.toggle('hint', j === k))", k)
            # beat 5: lean in on Pip in each game, so the koi Pip carries (and its credit) can be read
            z = zoom(s)
            if z is not None:
                await page.evaluate(ZOOM_JS, [0, z[0], cozy_pip])
            # the savanna's camera moves in behind mika as Pip goes fishing, so the cast and the koi read
            if i == int(10.5 * args.fps):
                await sav.evaluate("(() => { const m = window.__savanna.player.position; window.__dbg.set(m.x, m.z, -1.6, 0.36, 5.2); })()")
            # 1: hello. bo waves in Cozy Island; Pip jumps in Pixel Hop and hops in the other two.
            if i == int(2 * args.fps): await cozy.evaluate("window.portal.session.send({t:'act', verb:'wave', target:null}); window.portal.session.say('hi pip!')")
            if i == int(3 * args.fps): await tap(side, " ")
            # 2: Pip walks to the shore (and jumps on the way); the others see Pip walk there.
            if i == int(5.5 * args.fps): await key(side, "ArrowRight", "keydown"); state["walking"] = True
            if i == int(7.5 * args.fps): await tap(side, " ")
            if state["walking"] and await side.evaluate("window.portal.me.x") >= 0.68 * 320:
                await key(side, "ArrowRight", "keyup"); state["walking"] = False; state["walked"] = True
            if i == int(9.5 * args.fps): await sav.evaluate("window.portal.session.say('go pip!')")
            # 3: cast (everyone sees the line), 4: hook it in the green, keep it.
            if i == int(12 * args.fps): await tap(side, "f"); state["fishing"] = 1
            if state["fishing"] == 1 and s > 14.5 and await side.evaluate("window.portal.game().inZone"):
                await tap(side, "f"); state["fishing"] = 2; state["hooked"] = s
            if cozy_pip is None and s >= HINTS[0][0] - 0.2:
                cozy_pip = await cozy.evaluate("(() => { const p = [...window.portal.session.players.values()].find((p) => p.handle === 'pip'); return [p.at.x, p.at.y]; })()")
            if state["fishing"] == 2 and not state["kept"] and s >= state["hooked"] + 1.2:
                await tap(side, "k"); state["kept"] = True
                await page.evaluate("(t) => setCaption(t)", CATCH)
            if i == int(END_AT * args.fps):
                await page.evaluate("document.querySelectorAll('.game').forEach((g) => g.classList.remove('hint')); setCaption(''); endCard('Worlds as data. Games as browsers.<br>Nothing owned by one company.<small>Continuum · an open standard for game worlds</small>')")
            await tick()
            await asyncio.sleep(0)
            await page.screenshot(path=os.path.join(frames_dir, f"{i:05d}.jpg"), type="jpeg", quality=90)
            if i % 150 == 0:
                print(f"frame {i}/{total} ({time.time() - t0:.0f}s) walked={state['walked']} fishing={state['fishing']} kept={state['kept']}", flush=True)
        if not state["kept"]:
            print("WARNING: the catch was never kept")
        await ctx.close()
        await b.close()
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(args.fps), "-i", os.path.join(frames_dir, "%05d.jpg"),
                    "-c:v", "libx264", "-preset", "medium", "-crf", "23", "-pix_fmt", "yuv420p", "-movflags", "+faststart", args.out], check=True)
    shutil.rmtree(frames_dir)
    print("wrote", args.out, os.path.getsize(args.out), "bytes")


asyncio.run(main())
