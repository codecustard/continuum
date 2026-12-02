"""Render the portal tour: a sculpture made in Hiili, then through the portals into worlds made by
other games, each drawn by a different engine. Frame by frame on a virtual clock.

Needs the demo server (npm start -w demo/portals, port 8787 by default), Python Playwright, ffmpeg.
The garden's model loads from Walrus testnet; pass --blob-dir to serve blobs from local files instead.
  python3 demo/portals/scripts/render-tour.py --out demo/portals/portals-tour.mp4 [--stills DIR]
"""
import argparse, asyncio, os, shutil, subprocess, tempfile, time
from playwright.async_api import async_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--base", default="http://127.0.0.1:8787")
ap.add_argument("--chrome", default=None)
ap.add_argument("--out", default="portals-tour.mp4")
ap.add_argument("--fps", type=int, default=30)
ap.add_argument("--stills", default=None, help="only write a few stills per scene to this folder")
ap.add_argument("--blob-dir", default=None)
args = ap.parse_args()
W, H = 1280, 720

CLOCK = """(() => {
  let clock = 0; const q = [];
  performance.now = () => clock;
  window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
  window.cancelAnimationFrame = () => {};
  window.__tick = (ms) => { clock += ms; const cbs = q.splice(0); for (const cb of cbs) { try { cb(clock); } catch (e) { console.error(e); } } return cbs.length; };
})();"""
OVERLAY = """(() => {
  const s = document.createElement('style');
  s.textContent = `#tour-cap{position:fixed;left:50%;bottom:44px;transform:translateX(-50%);max-width:1000px;padding:14px 26px;border-radius:16px;
    background:rgba(18,28,24,.82);color:#fff;font:600 30px/1.25 system-ui,-apple-system,Segoe UI,sans-serif;text-align:center;z-index:99999;
    transition:opacity .35s;opacity:0;pointer-events:none}
    #tour-tag{position:fixed;left:24px;top:20px;padding:8px 14px;border-radius:10px;background:rgba(255,255,255,.9);color:#17302A;
    font:700 18px/1.2 system-ui,sans-serif;z-index:99999}`;
  document.head.append(s);
  const c = document.createElement('div'); c.id = 'tour-cap'; document.body.append(c);
  const t = document.createElement('div'); t.id = 'tour-tag'; document.body.append(t);
  window.__cap = (text) => { c.textContent = text; c.style.opacity = text ? 1 : 0; };
  window.__tag = (text) => { t.textContent = text; t.style.display = text ? '' : 'none'; };
})();"""

lerp = lambda a, b, k: a + (b - a) * max(0.0, min(1.0, k))
ease = lambda k: 0.5 - 0.5 * __import__("math").cos(max(0.0, min(1.0, k)) * 3.14159265)


def path(points):
    """points: [(t, x, y)] -> f(t) -> (x, y), eased between keys."""
    def f(t):
        for (t0, x0, y0), (t1, x1, y1) in zip(points, points[1:]):
            if t <= t1:
                k = ease((t - t0) / (t1 - t0)) if t1 > t0 else 1
                return lerp(x0, x1, k), lerp(y0, y1, k)
        return points[-1][1], points[-1][2]
    return f


GARDEN_WALK = path([(0, 0.5, 0.93), (1, 0.5, 0.93), (5, 0.47, 0.62), (7.5, 0.47, 0.62), (10.5, 0.13, 0.52)])
SCENES = [
    dict(name="garden", url="/3d.html?world=continuum-examples/world:sculpture-garden&door=gate&clean&handle=visitor", dur=11,
         tag="Our 3D test game", walk=GARDEN_WALK, camera=True,
         caps=[(0.3, "A lighthouse carved by a player in Hiili, a voxel MMO"), (5.2, "Shared once. Any game can load it."), (8.4, "Step through the portal…")]),
    dict(name="pond-flat", url="/flat.html?world=suikoi/world:the-pond&door=dock-door&clean&handle=visitor", dur=6.5,
         tag="Cozy Island (top-down)", walk=path([(0, 0.5, 0.9), (0.6, 0.5, 0.9), (5.5, 0.5, 0.42)]),
         caps=[(0.3, "…into a koi pond another game made")]),
    dict(name="pond-side", url="/side.html?world=suikoi/world:the-pond&door=dock-door&clean&handle=visitor", dur=5,
         tag="Pixel Hop (side-scroller)", walk=path([(0, 0.3, 0.6), (4.5, 0.62, 0.6)]),
         caps=[(0.3, "Same pond, drawn by a different game")]),
    dict(name="savanna", url="/savanna/index.html?world=custard-savanna/world:the-savanna&door=pond-gate&clean&handle=visitor", dur=6.5,
         tag="Custard savanna (3D)", walk=path([(0, 0.17, 0.5), (0.6, 0.17, 0.5), (6, 0.48, 0.64)]),
         caps=[(0.3, "Through its far gate: a savanna from yet another game")]),
]
END = ("Worlds as data. Any game can step in.", "Continuum · an open standard for game worlds", 4.0)
FADE = 0.4


async def boot(ctx, scene):
    page = await ctx.new_page()
    await page.set_viewport_size({"width": W, "height": H})
    await page.goto(args.base + scene["url"])
    await page.evaluate(OVERLAY)
    for _ in range(400):
        await page.evaluate(f"window.__tick && window.__tick({1000 / args.fps})")
        if await page.evaluate("!!(window.portal && window.portal.session && window.portal.session.connected)"):
            break
        await asyncio.sleep(0.03)
    await page.evaluate("(t) => window.__tag(t)", scene["tag"])
    for _ in range(int(1.5 * args.fps)):  # settle; let models load
        await page.evaluate(f"window.__tick({1000 / args.fps})")
        await asyncio.sleep(0.01)
    return page


async def camera(page, t):
    # Garden only: start wide, push in on the lighthouse, then swing toward the portal.
    import math
    if t < 1: k = 0
    else: k = ease((t - 1) / 4)
    back = ease((t - 7.5) / 3)
    cx, cy, cz = lerp(0, 0, k), lerp(18, 4.2, k), lerp(22.8, 7.5, k)
    tx, tz = 0, lerp(0, -1.2, k)
    if t > 7.5:
        cx, cy, cz = lerp(0, -6, back), lerp(4.2, 9, back), lerp(7.5, 10, back)
        tx, tz = lerp(0, -9, back), lerp(-1.2, 0.5, back)
    await page.evaluate(f"(() => {{ const c = window.portal.camera; c.position.set({cx},{cy},{cz}); c.lookAt({tx},1.2,{tz}); }})()")


async def render_scene(ctx, scene, out_dir, stills=None):
    page = await boot(ctx, scene)
    n = int(scene["dur"] * args.fps)
    frames = tempfile.mkdtemp()
    want = {int(n * f) for f in (0.15, 0.5, 0.9)} if stills else None
    for i in range(n):
        t = i / args.fps
        for at, text in scene["caps"]:
            if i == int(at * args.fps):
                await page.evaluate("(t) => window.__cap(t)", text)
        x, y = scene["walk"](t)
        if scene["name"] == "savanna":  # the savanna moves its own avatar; the session follows it
            await page.evaluate(f"(() => {{ const w = window.portal.toWorld(window.portal.session.place, {{x:{x:.4f}, y:{y:.4f}}}); window.__dbg.player.position.x = w.x; window.__dbg.player.position.z = w.z; }})()")
        elif i % 3 == 0:  # ~10 moves a second, under the relay's rate limit
            await page.evaluate(f"window.portal.session.moveTo({{x:{x:.4f}, y:{y:.4f}}})")
        await page.evaluate(f"window.__tick({1000 / args.fps})")
        if scene.get("camera"):
            await camera(page, t)
            await page.evaluate("window.__tick(0)")
        if stills is not None:
            if i in want:
                await page.screenshot(path=os.path.join(stills, f"{scene['name']}-{i:04d}.jpg"), type="jpeg", quality=85)
            continue
        await page.screenshot(path=os.path.join(frames, f"{i:05d}.jpg"), type="jpeg", quality=92)
    await page.close()
    if stills is not None:
        shutil.rmtree(frames)
        return None
    out = os.path.join(out_dir, f"{scene['name']}.mp4")
    tmp = out + ".part.mp4"
    d = scene["dur"]
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(args.fps), "-i", os.path.join(frames, "%05d.jpg"),
                    "-vf", f"fade=t=in:st=0:d={FADE}:color=white,fade=t=out:st={d - FADE}:d={FADE}:color=white,format=yuv420p",
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-r", str(args.fps), tmp], check=True)
    os.replace(tmp, out)
    shutil.rmtree(frames)
    return out


async def end_card(ctx, out_dir, stills=None):
    title, sub, dur = END
    page = await ctx.new_page()
    await page.set_viewport_size({"width": W, "height": H})
    await page.set_content(f"""<html><body style="margin:0;width:{W}px;height:{H}px;display:flex;flex-direction:column;align-items:center;justify-content:center;
      background:#17302A;color:#F4F8EF;font-family:system-ui,sans-serif"><div style="font:700 54px/1.15 system-ui,sans-serif;text-align:center;max-width:1200px">{title}</div>
      <div style="margin-top:22px;font:500 26px system-ui,sans-serif;color:#BFD6C8">{sub}</div></body></html>""")
    png = os.path.join(out_dir, "end.png")
    await page.screenshot(path=png)
    await page.close()
    if stills is not None:
        shutil.copy(png, os.path.join(stills, "end.png"))
        return None
    out = os.path.join(out_dir, "end.mp4")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(args.fps), "-i", png,
                    "-vf", f"format=yuv420p,loop=-1:1,trim=duration={dur},fade=t=in:st=0:d={FADE}:color=white",
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-r", str(args.fps), out + ".part.mp4"], check=True)
    os.replace(out + ".part.mp4", out)
    return out


async def main():
    work = tempfile.mkdtemp()
    if args.stills:
        os.makedirs(args.stills, exist_ok=True)
    async with async_playwright() as p:
        launch = {"args": ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]}
        if args.chrome:
            launch["executable_path"] = args.chrome
        b = await p.chromium.launch(**launch)
        ctx = await b.new_context(viewport={"width": W, "height": H})
        await ctx.add_init_script(CLOCK)
        if args.blob_dir:
            async def blob(route):
                f = os.path.join(args.blob_dir, route.request.url.rsplit("/", 1)[-1])
                if os.path.exists(f):
                    await route.fulfill(path=f, headers={"access-control-allow-origin": "*"})
                else:
                    await route.abort()
            await ctx.route("**/aggregator.walrus-testnet.walrus.space/**", blob)
        parts = []
        t0 = time.time()
        for s in SCENES:
            parts.append(await render_scene(ctx, s, work, args.stills))
            print(f"{s['name']} done ({time.time() - t0:.0f}s)", flush=True)
        parts.append(await end_card(ctx, work, args.stills))
        await b.close()
    if args.stills:
        print("stills in", args.stills)
        return
    lst = os.path.join(work, "list.txt")
    with open(lst, "w") as f:
        f.writelines(f"file '{x}'\n" for x in parts)
    tmp = args.out + ".part.mp4"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", "-movflags", "+faststart", tmp], check=True)
    os.replace(tmp, args.out)
    shutil.rmtree(work)
    print("wrote", args.out, os.path.getsize(args.out), "bytes")


asyncio.run(main())
