# Рендер картинок для карточки бота в каталогах.
#   python3 render.py <папка>          статичные PNG (hero, command, ends)
#   python3 render.py <папка> --anim   анимированные GIF (нужен ffmpeg)
import os, subprocess, sys
from playwright.sync_api import sync_playwright
here = os.path.dirname(os.path.abspath(__file__))
out = sys.argv[1]
anim = '--anim' in sys.argv
FPS = 15
DUR = 4.6
with sync_playwright() as p:
    b = p.chromium.launch()
    for n in ('hero', 'command', 'ends'):
        pg = b.new_page(viewport={'width': 1200, 'height': 400})
        pg.goto(f'file://{here}/{n}.html')
        pg.wait_for_timeout(400)
        card = pg.locator('.card')
        if not anim:
            card.screenshot(path=f'{out}/{n}.png')
            continue
        fr = f'{out}/fr-{n}'
        os.makedirs(fr, exist_ok=True)
        for i in range(int(DUR * FPS)):
            pg.evaluate(f'render({i / FPS + 0.001})')
            card.screenshot(path=f'{fr}/{i:03d}.png')
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(FPS), '-i', f'{fr}/%03d.png',
                        '-vf', 'split[a][b];[a]palettegen=max_colors=128:stats_mode=full[p];[b][p]paletteuse=dither=none',
                        '-loop', '0', f'{out}/{n}.gif'], check=True)
    b.close()
