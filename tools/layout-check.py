#!/usr/bin/env python3
"""Проверка вёрстки в настоящем браузере (01.12.2026, после бага «неделя налезла на More titles» и «Quie/t»).
Открывает готовый dist/ и ищет то, что не видно в HTML-проверке:
  - страница шире экрана (горизонтальная прокрутка);
  - блок левой колонки залез на правую колонку;
  - слово разорвано на две строки в заголовках, карточке ответов, неделе;
  - ошибки JavaScript.
Страницы: главные 4 языков + по одному «самому полному» тайтлу каждого типа (игры/фильмы/сериалы/аниме) на 4 языках
+ тайтлы из --slugs (робот новых тайтлов проверяет так свои страницы). Ширины: 1280, 1000, 820, 375.
Запуск: python3 tools/layout-check.py [--slugs "a b c"]      выход 1 = есть ошибки (адрес страницы в каждой строке).
"""
import json, re, subprocess, sys, time
from pathlib import Path

R = Path(__file__).resolve().parent.parent
DIST = R / 'dist'
LANGS = ['', '/ru', '/pl', '/pt-br', '/uk']
WIDTHS = [1280, 1000, 820, 390, 375]   # 390: телефон дизайна 22 (04.12.2026)
WORDS = 'h1, .ms-vk, .ms-vv, .wk-st, .wk1-days b, .fc-level, .fc-date, [role=tab]'

JS = r'''(sel) => {
  const out = [], W = innerWidth;
  if (document.documentElement.scrollWidth > W + 1) out.push('страница шире экрана: ' + document.documentElement.scrollWidth + ' > ' + W);
  const col = document.querySelector('.ms-col'), rail = document.querySelector('.ms-rail');
  if (col && rail && getComputedStyle(col).display !== 'contents') {
    const rl = rail.getBoundingClientRect().left;
    col.querySelectorAll(':scope > *, .ms-pane > *, .wk1-row').forEach(e => {
      if (e.offsetParent === null) return;
      const r = e.getBoundingClientRect();
      if (r.width && r.right > rl + 1) out.push('залезло на правую колонку: ' + (e.className || e.tagName) + ' до ' + Math.round(r.right) + ' > ' + Math.round(rl));
    });
  }
  document.querySelectorAll(sel).forEach(e => {
    if (e.offsetParent === null) return;
    const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      const re = /[^\s\-‐]+/g; let m;   // перенос по дефису — нормальный, рвать слово по букве нельзя
      while ((m = re.exec(n.data))) {
        if (m[0].length < 3) continue;
        const rg = document.createRange(); rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length);
        const tops = new Set([...rg.getClientRects()].filter(x => x.width > 0).map(x => Math.round(x.top)));
        if (tops.size > 1) { out.push('слово разорвано: «' + m[0] + '» в ' + (e.className || e.tagName)); return; }
      }
    }
  });
  return out;
}'''


def pages(extra):
    T = {}
    for p in (R / 'data/titles').glob('*.json'):
        t = json.loads(p.read_text(encoding='utf-8')); T[t['slug']] = t
    urls = [f'{l}/' for l in LANGS]
    for media in ('games', 'movies', 'tv', 'anime'):          # самый «полный» тайтл типа: больше всего блоков на EN-странице
        best = None
        for s, t in T.items():
            f = DIST / media / s / 'index.html'
            if t['media'] != media or not f.exists(): continue
            h = f.read_text(encoding='utf-8')
            score = sum(x in h for x in ('class="wk1"', 'class="ms-ep"', '<section class="fc', 'id="credits"', 'ptab-streamers'))
            if not best or score > best[0]: best = (score, s)
        if best: urls += [f'{l}/{media}/{best[1]}/' for l in LANGS]
    for s in extra:
        if s in T: urls += [f'{l}/{T[s]["media"]}/{s}/' for l in LANGS]
    return [u for u in dict.fromkeys(urls) if (DIST / u.strip('/') / 'index.html').exists() or u == '/']


def main():
    extra = sys.argv[sys.argv.index('--slugs') + 1].split() if '--slugs' in sys.argv else []
    global WIDTHS
    if '--widths' in sys.argv: WIDTHS = [int(x) for x in sys.argv[sys.argv.index('--widths') + 1].split(',')]
    from playwright.sync_api import sync_playwright
    import random; port = random.randint(20000, 40000)
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '-d', str(DIST)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    bad = []
    try:
        with sync_playwright() as p:
            b = p.chromium.launch()
            for u in pages(extra):
                for w in WIDTHS:
                    pg = b.new_page(viewport={'width': w, 'height': 900})
                    errs = []
                    pg.on('pageerror', lambda e: errs.append('ошибка JS: ' + str(e)[:120]))
                    pg.goto(f'http://localhost:{port}{u}'); pg.wait_for_timeout(250)
                    tabs = pg.locator('.ms-ptabs [role=tab]')
                    found = []
                    for i in range(max(1, tabs.count())):          # каждую вкладку открываем: скрытое не проверить
                        if tabs.count(): tabs.nth(i).click(); pg.wait_for_timeout(80)
                        found += pg.evaluate(JS, WORDS)
                    for x in dict.fromkeys(found + errs):
                        bad.append(f'{u} @{w}px: {x}'); print('✗ L01', bad[-1], flush=True)
                    pg.close()
    finally:
        srv.kill()
    print(f'Вёрстка: {len(pages(extra))} страниц × {len(WIDTHS)} ширин, ошибок: {len(bad)}')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
