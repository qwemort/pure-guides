# Рендер картинок для карточки бота в каталогах: python3 render.py <папка-вывода>
import os, sys
from playwright.sync_api import sync_playwright
here = os.path.dirname(os.path.abspath(__file__))
out = sys.argv[1]
with sync_playwright() as p:
    b = p.chromium.launch()
    for n in ('hero', 'command', 'ends'):
        pg = b.new_page(viewport={'width': 1200, 'height': 400})
        pg.goto(f'file://{here}/{n}.html')
        pg.wait_for_timeout(400)
        pg.locator('.card').screenshot(path=f'{out}/{n}.png')
    b.close()
