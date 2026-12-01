"""Optional, spends testnet gas: exercise "put on testnet" in a real browser with a throwaway key.
  npx esbuild demo/portals/test/browser/fake-wallet.js --bundle --format=iife --outfile=/tmp/fake-wallet.js
  FAKE_WALLET_KEY_FILE=<suiprivkey file> python3 demo/portals/test/browser/wallet_publish.py
Needs the server running (npm run portals), Python Playwright, and testnet SUI on the key.
"""
import asyncio, os
from playwright.async_api import async_playwright
KEY = open(os.environ["FAKE_WALLET_KEY_FILE"]).read().strip()
BASE = os.environ.get("BASE", "http://127.0.0.1:8787")

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get("CHROME"))
        ctx = await b.new_context()
        await ctx.add_init_script(f"window.__FAKE_WALLET_KEY = {KEY!r};")
        pg = await ctx.new_page()
        await pg.goto(BASE + "/flat.html?dev&handle=wallet-tester")
        await pg.add_script_tag(path="/tmp/fake-wallet.js")
        await pg.wait_for_function("window.__fakeWalletReady && window.portal.session.connected")
        for _ in range(15):
            await pg.click("[data-fish]")
            await pg.wait_for_function("!document.querySelector('[data-fish]').disabled")
            if not await pg.is_hidden("[data-keep]"): break
        await pg.click("[data-keep]")
        await pg.click("[data-publish]")
        await pg.wait_for_function("document.querySelector('[data-shelf]').textContent.includes('on Sui')", timeout=120000)
        print(await pg.evaluate("localStorage.getItem('continuum.portals.onchain')"))
        await b.close()

asyncio.run(main())
