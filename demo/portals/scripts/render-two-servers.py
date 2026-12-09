"""Render the ~27 s "two servers" clip (proposal 0010, server mode): two game servers, each with its own game and
its own players, meet at the shared pond through a shared relay.

What it must show: each server runs its own game (Cozy Island on one, Pixel Hop on the other); a player of one appears
in the other as a visitor; one catch, seeded and signed by the shared relay, is seen in both and checked by both
servers; the koi is stored at the player's home server. Each window's server log is shown under it.

Needs three processes running (see docs/proposals/0010-server-relay.md#reference), the demo built, Playwright, ffmpeg:
  node packages/relay/bin/relay.ts --port 8787 --places places.json
  node packages/relay/bin/game-server.ts --name birdpals  --key a.key --relay ws://127.0.0.1:8787 --place suikoi/world:the-pond \
       --visitors fish,wave,jump,cast,reel --world packages/world/fixtures/pond.world.json --port 8801 --static demo/portals/public > birdpals.log
  node packages/relay/bin/game-server.ts --name pixel-hop --key b.key … --port 8802 … > pixel-hop.log
  python3 demo/portals/scripts/render-two-servers.py --logs <dir with birdpals.log and pixel-hop.log> --out two-servers.mp4
Frame by frame on a virtual clock, like render-pitch.py. The shared relay picks the seed, so a cast can come up empty: then
Pip casts again.
"""
import argparse, asyncio, os, re, shutil, subprocess, tempfile, time
from playwright.async_api import async_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--a", default="http://127.0.0.1:8801")
ap.add_argument("--b", default="http://127.0.0.1:8802")
ap.add_argument("--logs", default=".")
ap.add_argument("--chrome", default=None)
ap.add_argument("--out", default="two-servers.mp4")
ap.add_argument("--fps", type=int, default=30)
args = ap.parse_args()

CLOCK = """(() => {
  let clock = 0; const q = [];
  performance.now = () => clock;
  window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
  window.cancelAnimationFrame = () => {};
  window.__tick = (ms) => { clock += ms; const cbs = q.splice(0); for (const cb of cbs) { try { cb(clock); } catch (e) { console.error(e); } } return cbs.length; };
})();"""
KEY = "([k, type]) => dispatchEvent(new KeyboardEvent(type, { key: k }))"

PAGE = """<!doctype html><html><head><style>
body{margin:0;background:#1d2330;font:15px system-ui,sans-serif;color:#eef;height:720px;overflow:hidden}
#cap{position:absolute;left:0;right:0;top:10px;text-align:center;font:600 22px system-ui;min-height:30px}
#cap small{display:block;font:400 15px system-ui;color:#c8d0e0;margin-top:3px}
.win{position:absolute;top:74px;width:616px;border-radius:10px;overflow:hidden;background:#0f131b;box-shadow:0 8px 24px #0008}
#wa{left:16px}#wb{left:648px}
.bar{display:flex;align-items:center;gap:8px;padding:7px 12px;background:#2d3546;font:600 14px system-ui}
.bar i{width:11px;height:11px;border-radius:50%;background:#e86;display:inline-block}.bar i+i{background:#eb5}.bar i+i+i{background:#6c6}
.bar span{margin-left:6px}.bar em{margin-left:auto;font-style:normal;font-weight:400;color:#aeb8cc}
iframe{display:block;width:616px;height:430px;border:0;background:#fff}
.log{height:112px;padding:8px 12px;font:13px ui-monospace,Menlo,monospace;color:#9fe6b0;background:#0b0e14;overflow:hidden;white-space:pre-wrap}
.log b{color:#fff;font-weight:600}
#end{position:absolute;inset:0;background:#1d2330;display:none;align-items:center;justify-content:center;flex-direction:column;font:700 46px system-ui}
#end small{font:400 22px system-ui;color:#c8d0e0;margin-top:10px}
</style></head><body>
<div id="cap"></div>
<div class="win" id="wa"><div class="bar"><i></i><i></i><i></i><span>Server 1: birdpals</span><em>runs Cozy Island</em></div>
  <iframe src="A/flat.html?handle=bo"></iframe><div class="log" id="la"></div></div>
<div class="win" id="wb"><div class="bar"><i></i><i></i><i></i><span>Server 2: pixel-hop</span><em>runs Pixel Hop</em></div>
  <iframe src="B/side.html?handle=pip"></iframe><div class="log" id="lb"></div></div>
<div id="end"></div>
<script>
window.setCaption = (t) => { document.getElementById('cap').innerHTML = t; };
window.setLog = (id, lines) => { document.getElementById(id).innerHTML = lines.join('\\n'); };
window.endCard = (t) => { const e = document.getElementById('end'); e.innerHTML = t; e.style.display = 'flex'; };
</script></body></html>"""

CAPTIONS = [
    (0, "Two game servers, one shared pond.<small>Each runs its own game for its own players. Neither lets clients talk to the outside.</small>"),
    (4, "Pip plays on Pixel Hop's server.<small>In Cozy Island, Pip shows up as a visitor from the other server.</small>"),
    (11, "Pip goes fishing…<small>The shared relay picks and signs the seed.</small>"),
]
CATCH = "…one catch, seen on both servers.<small>Both check the relay's signature and roll the same koi. It's stored at Pip's home server.</small>"
END_AT, TOTAL = 24, 27


def friendly(line, ids):
    """A server's log line, in plain words (or None to skip it)."""
    line = re.sub(r"^\d\d:\d\d:\d\d ", "", line.strip())
    for addr, handle in ids.items():
        line = line.replace(addr, f"{handle}@{addr.split('@')[1]}")
    m = re.match(r"(\S+): in (\S+) with (.+)", line)
    if m: return f"<b>{m[1]}</b> joined the shared pond"
    m = re.match(r"joined (\S+) \(([^)]+)\)", line)
    if m: return f"player {m[1]} is on this server"
    m = re.match(r"(\S+): checked (\S+)'s fish: (.+?) \((signed by the shared relay)\); kept at (\S+)", line)
    if m: return f"checked {m[2]}'s catch: <b>{m[3]}</b>\n  ✓ {m[4]}; same roll; kept at {m[5]}"
    m = re.match(r"(\S+): stored (.+?) for (\S+) \(seed", line)
    if m: return f"<b>stored at home: {m[2]}</b>, for {m[3]}"
    return None


async def main():
    frames_dir = tempfile.mkdtemp()
    page_file = os.path.join(frames_dir, "two-servers.html")
    with open(page_file, "w") as f:
        f.write(PAGE.replace("A/", args.a + "/").replace("B/", args.b + "/"))
    async with async_playwright() as p:
        launch = {"args": ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]}
        if args.chrome: launch["executable_path"] = args.chrome
        b = await p.chromium.launch(**launch)
        ctx = await b.new_context(viewport={"width": 1280, "height": 720})
        await ctx.add_init_script(CLOCK)
        page = await ctx.new_page()
        await page.goto("file://" + page_file)
        await page.wait_for_timeout(2500)
        cozy = next(f for f in page.frames if "flat.html" in f.url)
        side = next(f for f in page.frames if "side.html" in f.url)
        panes = [page, cozy, side]
        logs = {"la": os.path.join(args.logs, "birdpals.log"), "lb": os.path.join(args.logs, "pixel-hop.log")}
        start = {k: 0 for k in logs}  # start the servers with empty logs for each take

        async def tick(n=1):
            for _ in range(n):
                for f in panes:
                    await f.evaluate(f"window.__tick && window.__tick({1000 / args.fps})")

        for _ in range(600):
            await tick()
            if all([await f.evaluate("!!(window.portal && window.portal.session.connected)") for f in (cozy, side)]):
                break
            await asyncio.sleep(0.05)
        ids = {}
        for f in (cozy, side):
            me = await f.evaluate("[window.portal.session.id, window.portal.session.handle]")
            ids[f"{me[0]}@{'birdpals' if f is cozy else 'pixel-hop'}"] = me[1]
        await side.evaluate("window.portal.me.x = 0.12 * 320")
        await cozy.evaluate("window.portal.session.moveTo({x: 0.66, y: 0.55})")
        await tick(30)
        key = lambda f, k, t: f.evaluate(KEY, [k, t])
        tap = lambda f, k: asyncio.gather(key(f, k, "keydown"), key(f, k, "keyup"))

        def read_log(k):
            with open(logs[k]) as fh:
                fh.seek(start[k]); lines = fh.read().splitlines()
            out = [x for x in (friendly(l, ids) for l in lines) if x]
            return out[-4:]

        total = int(TOTAL * args.fps)
        state = {"walking": False, "fishing": 0, "kept": False, "casts": 0}
        t0 = time.time()
        for i in range(total):
            s = i / args.fps
            for at, text in CAPTIONS:
                if i == int(at * args.fps): await page.evaluate("(t) => setCaption(t)", text)
            if i % 6 == 0:
                for k in logs: await page.evaluate("([id, l]) => setLog(id, l)", [k, read_log(k)])
            if i == int(2 * args.fps): await cozy.evaluate("window.portal.session.send({t:'act', verb:'wave', target:null})")
            if i == int(5 * args.fps): await key(side, "ArrowRight", "keydown"); state["walking"] = True
            if i == int(7 * args.fps): await tap(side, " ")
            if state["walking"] and await side.evaluate("window.portal.me.x") >= 0.68 * 320:
                await key(side, "ArrowRight", "keyup"); state["walking"] = False
            # cast, hook in the green, keep; the relay's seed may give nothing, then cast again
            if state["fishing"] == 0 and s >= 11.5 and not state["walking"]:
                await tap(side, "f"); state["fishing"] = 1; state["casts"] += 1; state["cast_at"] = s
            if state["fishing"] == 1 and s > state["cast_at"] + 2 and await side.evaluate("window.portal.game().inZone"):
                await tap(side, "f"); state["fishing"] = 2; state["hooked"] = s
            if state["fishing"] == 2 and not state["kept"] and s >= state["hooked"] + 1.2:
                got = await side.evaluate("(() => { const o = window.portal.session.lastOutcome; return o ? !o.nothing : null; })()")
                if got:
                    await tap(side, "k"); state["kept"] = True
                    await page.evaluate("(t) => setCaption(t)", CATCH)
                elif got is False and state["casts"] < 4:
                    state["fishing"] = 0
            if i == int(END_AT * args.fps):
                await page.evaluate("setCaption(''); endCard('Two servers, one shared place.<small>Each server stays in charge of its own players.</small>')")
            await tick()
            await asyncio.sleep(0)
            await page.screenshot(path=os.path.join(frames_dir, f"{i:05d}.jpg"), type="jpeg", quality=90)
            if i % 150 == 0:
                print(f"frame {i}/{total} ({time.time() - t0:.0f}s) fishing={state['fishing']} casts={state['casts']} kept={state['kept']}", flush=True)
        if not state["kept"]:
            print("WARNING: no catch was kept")
        await ctx.close(); await b.close()
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(args.fps), "-i", os.path.join(frames_dir, "%05d.jpg"),
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-movflags", "+faststart", args.out], check=True)
    shutil.rmtree(frames_dir)
    print("wrote", args.out, os.path.getsize(args.out), "bytes")


asyncio.run(main())
