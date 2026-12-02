#!/usr/bin/env python3
"""Картинка к посту канала «Де спойлер?» (02.12.2026, план Антона: «картинки к постам»).
Стиль сайта (design-kit/DESIGN.md, направление A): светлая бумага, графитовая полоса закрывает спойлер, жёлтый только на главном.
Никаких постеров и кадров (права): только название, уровень шума и даты, всё из data/titles (то, что прошло ворота).
Шрифты свои, из tools/card-fonts (Onest с кириллицей, JetBrains Mono), из сети ничего не грузится.
  python3 tools/channel-card.py --demo out/cards        три пробные картинки
Из кода: card_png(kind_line, name, level, dates, out_path) → путь к png 1080×1350.
"""
import html, sys
from pathlib import Path

R = Path(__file__).resolve().parent.parent
F = R / 'tools' / 'card-fonts'
LEVELS = [('quiet', 'Тихо'), ('whispers', 'Шепочуться'), ('leaking', 'Витікає'), ('everyone_knows', 'Знають усі')]


def _face(fam, w, files):
    return ''.join(f'@font-face{{font-family:"{fam}";font-weight:{w};src:url("file://{F / f}") format("woff2");unicode-range:{u}}}'
                   for f, u in files)


CSS = (_face('Onest', 800, [('onest-latin-800-normal.woff2', 'U+0000-00FF,U+2000-206F'), ('onest-cyrillic-800-normal.woff2', 'U+0400-045F,U+0490-0491,U+2116')])
       + _face('Onest', 400, [('onest-latin-400-normal.woff2', 'U+0000-00FF,U+2000-206F'), ('onest-cyrillic-400-normal.woff2', 'U+0400-045F,U+0490-0491,U+2116')])
       + _face('Mono', 500, [('jetbrains-mono-latin-500-normal.woff2', 'U+0000-00FF'), ('jetbrains-mono-cyrillic-500-normal.woff2', 'U+0400-045F,U+0490-0491')])
       + '''
:root{--bg:#F4F5F3;--surface:#FFFFFF;--ink:#2A2D32;--muted:#5E635E;--line:#E2E4E0;--signal:#F6D860;--cover:#3A3E45}
*{box-sizing:border-box;margin:0}
body{width:1080px;height:1350px;background:var(--bg);color:var(--ink);font-family:Onest,sans-serif;padding:88px 88px 72px;display:flex;flex-direction:column}
.top{font:500 30px/1 Mono,monospace;color:var(--muted);display:flex;justify-content:space-between}
.kind{margin-top:96px;font:400 44px/1.2 Onest,sans-serif;color:var(--muted)}
h1{margin-top:20px;font:800 var(--hs,124px)/1.02 Onest,sans-serif;letter-spacing:-.02em;text-wrap:balance}
.hid{margin-top:56px;font:400 36px/1 Onest,sans-serif;color:var(--muted)}
.hid i{display:block;height:44px;margin-top:20px;border-radius:10px;background:var(--cover)}
.hid i:first-of-type{margin-top:28px}
.scale{margin-top:auto;display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
.scale b{font:500 26px/1 Mono,monospace;color:var(--muted);padding:22px 0 0;border-top:12px solid var(--line);text-align:left;font-weight:500}
.scale b.on{border-color:var(--signal);color:var(--ink)}
.scale b.past{border-color:var(--cover)}
.dates{margin-top:44px;background:var(--surface);border-radius:14px;padding:40px 44px;display:grid;grid-template-columns:repeat(var(--n,2),1fr);gap:32px}
.dates small{display:block;font:400 32px/1.2 Onest,sans-serif;color:var(--muted)}
.dates strong{display:block;margin-top:10px;font:800 64px/1 Onest,sans-serif}
.foot{margin-top:40px;font:500 28px/1 Mono,monospace;color:var(--muted)}
''')


def html_card(kind_line, name, level, dates):
    hs = 124 if len(name) <= 16 else 104 if len(name) <= 26 else 84
    idx = next((i for i, (k, _) in enumerate(LEVELS) if k == level), -1)
    scale = ''.join(f'<b class="{"on" if i == idx else "past" if i < idx else ""}">{html.escape(lbl)}</b>' for i, (_, lbl) in enumerate(LEVELS))
    dl = ''.join(f'<div><small>{html.escape(a)}</small><strong>{html.escape(b)}</strong></div>' for a, b in dates[:2])
    return f'''<!doctype html><html lang="uk"><meta charset="utf-8"><style>{CSS}</style><body>
<div class="top"><span>Де спойлер?</span><span>@pureblocksp</span></div>
<p class="kind">{html.escape(kind_line)}</p>
<h1 style="--hs:{hs}px">{html.escape(name)}</h1>
<div class="hid">Чим усе закінчиться:<i style="width:100%"></i><i style="width:84%"></i><i style="width:58%"></i></div>
{f'<div class="scale">{scale}</div>' if idx >= 0 else '<div class="scale" style="visibility:hidden"></div>'}
{f'<div class="dates" style="--n:{len(dates[:2])}">{dl}</div>' if dates else ''}
<p class="foot">mutespoilers.com/uk</p>
</body></html>'''


def card_png(kind_line, name, level, dates, out_path, page=None):
    from playwright.sync_api import sync_playwright
    out_path = Path(out_path); out_path.parent.mkdir(parents=True, exist_ok=True)
    tmp = out_path.with_suffix('.html'); tmp.write_text(html_card(kind_line, name, level, dates), encoding='utf-8')
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1080, 'height': 1350})
        pg.goto(tmp.as_uri()); pg.evaluate('document.fonts.ready'); pg.wait_for_timeout(150)
        pg.screenshot(path=str(out_path)); b.close()
    tmp.unlink()
    return out_path


if __name__ == '__main__' and '--demo' in sys.argv:
    d = Path(sys.argv[sys.argv.index('--demo') + 1])
    print(card_png('До виходу 10 днів', 'Дюна: Частина третя', 'whispers', [('Виходить', '18 грудня'), ('Спокійно з', '8 січня')], d / 'big.png'))
    print(card_png('Спойлерять уже зараз', 'Месники: Судний день', 'leaking', [('Спокійно з', '8 січня')], d / 'level.png'))
    print(card_png('Новий фільм на сайті', 'Чорна куля', 'quiet', [('Виходить', '16 грудня'), ('Спокійно з', '6 січня')], d / 'new.png'))
