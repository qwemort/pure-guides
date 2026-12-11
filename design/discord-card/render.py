import sys
from playwright.sync_api import sync_playwright
out = sys.argv[1]
with sync_playwright() as p:
    b = p.chromium.launch()
    for n in ('hero', 'command', 'ends'):
        pg = b.new_page(viewport={'width': 1200, 'height': 400}, device_scale_factor=1)
        pg.goto(f'file:///home/claude/qwemort/pure-guides/design/discord-card/{n}.html')
        pg.wait_for_timeout(400)
        pg.locator('.card').screenshot(path=f'{out}/{n}.png')
    b.close()
