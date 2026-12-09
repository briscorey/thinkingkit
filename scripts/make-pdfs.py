"""Build the printable PDFs in static/downloads/ from the live page designs.

Usage (repo root):  python3 scripts/make-pdfs.py
Needs: hugo and `pip install playwright && playwright install chromium`.
"""
import asyncio, http.server, os, shutil, subprocess, tempfile, threading
from functools import partial
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'static', 'downloads')
JOBS = [
    ('/model-cards/', 'thinkingkit-model-cards.pdf', False),
    ('/educators/classroom-pack/', 'thinkingkit-classroom-pack.pdf', True),
]

def main():
    site = tempfile.mkdtemp()
    subprocess.run(['hugo', '--quiet', '-d', site], cwd=ROOT, check=True)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), partial(http.server.SimpleHTTPRequestHandler, directory=site))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{srv.server_address[1]}'

    async def run():
        async with async_playwright() as p:
            b = await p.chromium.launch()
            pg = await b.new_page()
            for path, name, numbered in JOBS:
                await pg.goto(base + path, wait_until='networkidle')
                await pg.evaluate("document.querySelectorAll('.animate-in').forEach(e => e.classList.add('visible'))")
                await pg.emulate_media(media='print')
                await pg.pdf(path=os.path.join(OUT, name), format='A4', print_background=True,
                             margin={'top': '10mm', 'bottom': '12mm', 'left': '10mm', 'right': '10mm'},
                             display_header_footer=numbered,
                             footer_template='<div style="font-size:8px;width:100%;text-align:center;color:#6E6787">thinkingkit.org · page <span class="pageNumber"></span> of <span class="totalPages"></span></div>' if numbered else '<span></span>',
                             header_template='<span></span>')
                print('wrote', name)
            await b.close()
    asyncio.run(run())
    srv.shutdown()
    shutil.rmtree(site)

if __name__ == '__main__':
    main()
