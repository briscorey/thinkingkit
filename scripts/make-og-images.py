"""Render a 1200x630 share image for every page into static/og/.

Usage (from the repo root):  python3 scripts/make-og-images.py
Needs: hugo, and `pip install playwright pillow && playwright install chromium`.
Re-run after adding or renaming pages, then commit static/og/.
"""
import asyncio, http.server, io, os, shutil, subprocess, tempfile, threading
from functools import partial
from PIL import Image
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'static', 'og')

def main():
    site = tempfile.mkdtemp()
    subprocess.run(['hugo', '--quiet', '--environment', 'og', '-d', site], cwd=ROOT, check=True)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), partial(http.server.SimpleHTTPRequestHandler, directory=site))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{srv.server_address[1]}/og-cards.html'
    if os.path.isdir(OUT):
        shutil.rmtree(OUT)
    os.makedirs(OUT)

    async def run():
        async with async_playwright() as p:
            b = await p.chromium.launch()
            pg = await b.new_page(viewport={'width': 1200, 'height': 630})
            await pg.goto(url, wait_until='networkidle')
            await pg.evaluate('document.fonts.ready')
            await pg.add_style_tag(content='html,body{overflow:hidden!important;margin:0}')
            keys = await pg.eval_on_selector_all('[data-og]', 'els => els.map(e => e.dataset.og)')
            cards = keys
            for n, key in enumerate(keys):
                await pg.evaluate('n => document.querySelectorAll("[data-og]").forEach((e, i) => e.style.display = i === n ? "grid" : "none")', n)
                png = await pg.screenshot(clip={'x': 0, 'y': 0, 'width': 1200, 'height': 630})
                dest = os.path.join(OUT, (key or 'home').replace('/', '--') + '.jpg')
                Image.open(io.BytesIO(png)).convert('RGB').save(dest, 'JPEG', quality=74, optimize=True)
            await b.close()
            print(f'{len(cards)} share images written to static/og/')
    asyncio.run(run())
    srv.shutdown()
    shutil.rmtree(site)

if __name__ == '__main__':
    main()
