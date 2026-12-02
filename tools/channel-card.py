#!/usr/bin/env python3
"""Картинка внутри поста канала «Де спойлер?» (02.12.2026, Антон: «с изюминкой», «чтобы менялось», «к посту, а не отдельным постом»).
Три вида, выбираются по типу поста, всё из прогноза тайтла на день публикации (data/titles → intel.threat):
  weather  «Спойлерний прогноз»: зараз + будущие точки (витікає, знають усі, безпечно) как погода по дням
  count    «Відлік»: огромная цифра дней до выхода, перечёркнутая полосой «кінцівка»
  feed     «Стрічка»: комментарий, где спойлер размыт плашкой «сховано: спойлер» (то, что делает расширение)
Без постеров и кадров (права). Шрифты свои (tools/card-fonts), из сети ничего не грузится.
  python3 tools/channel-card.py --demo out/cards      пробные картинки по настоящим тайтлам
Из кода: card_png(spec, out_path), spec — словарь из spec_from_title().
"""
import datetime as dt, html, sys
from pathlib import Path

R = Path(__file__).resolve().parent.parent
F = R / 'tools' / 'card-fonts'
MON = ['січ', 'лют', 'бер', 'квіт', 'трав', 'черв', 'лип', 'серп', 'вер', 'жовт', 'лист', 'груд']
MONL = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня']
ABOUT = {'movies': 'фільм', 'games': 'гру', 'tv': 'серіал', 'anime': 'аніме'}
OUT = {'movies': 'Прем’єра', 'games': 'Вихід', 'tv': 'Прем’єра', 'anime': 'Прем’єра'}
esc = html.escape


def _face(fam, w, files):
    return ''.join(f'@font-face{{font-family:"{fam}";font-weight:{w};src:url("file://{F / f}") format("woff2");unicode-range:{u}}}' for f, u in files)


LAT, CYR = 'U+0000-00FF,U+2000-206F', 'U+0400-045F,U+0490-0491,U+2116'
CSS = (_face('Onest', 800, [('onest-latin-800-normal.woff2', LAT), ('onest-cyrillic-800-normal.woff2', CYR)])
       + _face('Onest', 400, [('onest-latin-400-normal.woff2', LAT), ('onest-cyrillic-400-normal.woff2', CYR)])
       + _face('Mono', 500, [('jetbrains-mono-latin-500-normal.woff2', 'U+0000-00FF'), ('jetbrains-mono-cyrillic-500-normal.woff2', 'U+0400-045F,U+0490-0491')])
       + ''':root{--bg:#F4F5F3;--surface:#FFFFFF;--ink:#2A2D32;--muted:#5E635E;--line:#E2E4E0;--signal:#F6D860;--cover:#3A3E45}
*{box-sizing:border-box;margin:0}
body{width:1080px;height:1350px;background:var(--bg);color:var(--ink);font-family:Onest,sans-serif;position:relative;overflow:hidden}
.top{position:absolute;left:80px;right:80px;top:72px;display:flex;justify-content:space-between;font:500 28px/1 Mono,monospace;color:var(--muted)}
.foot{position:absolute;left:80px;bottom:64px;font:500 26px/1 Mono,monospace;color:var(--muted)}
.note{position:absolute;left:80px;right:80px;top:1150px;font:400 32px/1.3 Onest;color:var(--muted)}
''')
HEAD = '<div class="top"><span>Де спойлер?</span><span>@pureblocksp</span></div>'
FOOT = '<p class="note">{note}</p><p class="foot">mutespoilers.com/uk</p>'


def d_s(d):
    return f'{d.day} {MON[d.month - 1]}'


def d_l(d):
    return f'{d.day} {MONL[d.month - 1]}'


def days_word(n):
    return 'день' if n % 10 == 1 and n % 100 != 11 else 'дні' if n % 10 in (2, 3, 4) and n % 100 not in (12, 13, 14) else 'днів'


# ---------- иконки погоды (свои SVG, без эмодзи)
_CL = '<path d="M38 82h76a22 22 0 0 0 0-44 30 30 0 0 0-57-6A24 24 0 0 0 38 82Z" fill="{c}"/>'
_SUN = '<circle cx="{x}" cy="{y}" r="{r}" fill="#F6D860" stroke="#2A2D32" stroke-opacity=".45" stroke-width="4"/>'
_RAYS = '<g stroke="#2A2D32" stroke-opacity=".5" stroke-width="7" stroke-linecap="round"><path d="M75 10v10M75 100v10M25 60h10M115 60h10M40 25l7 7M103 88l7 7M110 25l-7 7M47 88l-7 7"/></g>'
ICON = {
    'quiet': _SUN.format(x=75, y=60, r=28) + _RAYS,
    'whispers': _SUN.format(x=100, y=40, r=22) + _CL.format(c='#A3A7A3'),
    'leaking': _CL.format(c='#3A3E45') + '<path d="M50 94l-8 18M78 94l-8 18M106 94l-8 18" stroke="#3A3E45" stroke-width="8" stroke-linecap="round"/>',
    'everyone_knows': _CL.format(c='#3A3E45') + '<path d="M82 84l-18 22h16l-10 18" fill="none" stroke="#2A2D32" stroke-width="8" stroke-linejoin="round" stroke-linecap="round"/><path d="M50 94l-8 18M110 94l-8 18" stroke="#3A3E45" stroke-width="8" stroke-linecap="round"/>',
    'clear': _SUN.format(x=75, y=60, r=28) + _RAYS,
}
LBL = {'quiet': 'Тихо', 'whispers': 'Шепочуться', 'leaking': 'Витікає', 'everyone_knows': 'Знають усі', 'clear': 'Безпечно'}
NOW = {'quiet': 'Зараз ясно: <b>спойлерів майже немає.</b>', 'whispers': 'Зараз хмарно: <b>про {a} уже шепочуться.</b>',
       'leaking': 'Зараз злива: <b>спойлери вже в коментарях і рілсах.</b>', 'everyone_knows': 'Зараз гроза: <b>спойлери вже скрізь.</b>'}
NEXT = {'leaking': 'Злива в коментарях з {d}', 'everyone_knows': 'Гроза, коли знають усі, з {d}', 'clear': 'Сонце, тобто спокійно, з {d}'}


def weather(s):
    today, lv = s['today'], s['level']
    pts = [(k, s[k]) for k in ('leaking', 'everyone_knows', 'clear') if s.get(k) and s[k] > today]
    cols = [('зараз', lv, True)] + [(d_s(d), k, False) for k, d in pts][:3]
    nxt = ' ' + NEXT[pts[0][0]].format(d=d_l(pts[0][1])) if pts else ''
    css = '''.k{position:absolute;left:80px;top:170px;font:500 30px/1 Mono;color:var(--muted)}
h1{position:absolute;left:80px;right:80px;top:220px;font:800 var(--hs)/1 Onest;letter-spacing:-.02em;text-wrap:balance}
.big{position:absolute;left:80px;right:80px;top:var(--bt);font:400 46px/1.25 Onest}.big b{font-weight:800}
.days{position:absolute;left:80px;right:80px;top:690px;display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:16px}
.d{background:var(--surface);border-radius:24px;padding:40px 18px 44px;text-align:center}.d.on{background:var(--signal)}
.d p{font:500 28px/1 Mono;color:var(--muted)}.d.on p{color:var(--ink)}
.d svg{width:100%;max-width:170px;height:136px;margin:34px auto 30px;display:block}.d b{display:block;font:800 30px/1.15 Onest}'''
    hs, bt = (104, 470) if len(s['name']) <= 20 else (84, 450) if len(s['name']) <= 34 else (68, 440)
    days = ''.join(f'<div class="d{" on" if on else ""}"><p>{esc(p)}</p><svg viewBox="0 0 150 120">{ICON[k]}</svg><b>{LBL[k]}</b></div>' for p, k, on in cols)
    return css, f'''{HEAD}<p class="k">Спойлерний прогноз</p><h1 style="--hs:{hs}px">{esc(s["name"])}</h1>
<p class="big" style="--bt:{bt}px">{NOW[lv].format(a=ABOUT.get(s["media"], "нього"))}{esc(nxt)}</p>
<div class="days" style="--n:{len(cols)}">{days}</div>'''


def count(s):
    n = max(1, (s['release'] - s['today']).days)
    css = '''.n{position:absolute;left:56px;top:110px;font:800 560px/.9 Onest;letter-spacing:-.05em}
.n i{position:absolute;left:24px;width:calc(100% + 16px);min-width:600px;top:52%;height:110px;background:var(--cover);border-radius:20px;transform:rotate(-4deg)}
.n i::after{content:"кінцівка";position:absolute;right:48px;top:50%;transform:translateY(-50%);font:500 44px/1 Mono,monospace;letter-spacing:0;color:var(--signal)}
.t{position:absolute;left:80px;right:80px;top:700px;font:800 var(--ts)/1.05 Onest;letter-spacing:-.02em}.t span{color:var(--muted);font-weight:400}
.rows{position:absolute;left:80px;right:80px;top:910px;display:grid;grid-template-columns:1fr 1fr;gap:16px}
.rows div{background:var(--surface);border-radius:20px;padding:28px 32px}.rows div.on{background:var(--signal)}
.rows small{display:block;font:400 30px/1.2 Onest;color:var(--muted)}.rows b{display:block;margin-top:8px;font:800 52px/1 Onest}'''
    lk, ac = s.get('leaking'), s.get('clear')
    first = ('<div class="on"><small>спойлери з</small><b>' + d_l(lk) + '</b></div>') if lk and lk > s['today'] else '<div class="on"><small>спойлери</small><b>уже ходять</b></div>'
    ts = 72 if len(s['name']) <= 26 else 58
    return css, f'''{HEAD}<div class="n">{n}<i></i></div>
<p class="t" style="--ts:{ts}px"><span>{days_word(n)} до</span> «{esc(s["name"])}»</p>
<div class="rows">{first}{('<div><small>спокійно з</small><b>' + d_l(ac) + '</b></div>') if ac else ''}</div>'''


def feed(s):
    css = '''.lead{position:absolute;left:80px;right:80px;top:150px;font:800 var(--ls)/1.05 Onest;letter-spacing:-.02em}
.lead em{font-style:normal;background:var(--signal);padding:0 12px;border-radius:10px;-webkit-box-decoration-break:clone;box-decoration-break:clone}
.post{position:absolute;left:80px;right:80px;top:560px;background:var(--surface);border-radius:28px;padding:44px 48px}
.who{display:flex;gap:20px;align-items:center}.who i{width:72px;height:72px;border-radius:50%;background:var(--line)}
.who b{display:block;width:240px;height:22px;border-radius:8px;background:var(--line)}.who s{display:block;width:120px;height:18px;margin-top:12px;border-radius:8px;background:var(--line)}
.txt{margin-top:34px;font:400 44px/1.35 Onest;position:relative}.blur{filter:blur(14px);opacity:.85}
.veil{position:absolute;inset:-10px -16px;display:flex;align-items:center;justify-content:center}
.veil span{background:var(--cover);color:#fff;font:500 30px/1 Mono;padding:22px 30px;border-radius:999px}
.under{position:absolute;left:80px;right:80px;top:990px;font:400 40px/1.3 Onest;color:var(--muted)}.under b{color:var(--ink);font-weight:800}'''
    lk, ac = s.get('leaking'), s.get('clear')
    when = f'з {d_l(lk)}' if lk and lk > s['today'] else 'зараз'
    ls = 78 if len(s['name']) <= 24 else 64
    # размытый текст — нейтральная фраза без сюжета (даже размытая не должна быть спойлером)
    return css, f'''{HEAD}<p class="lead" style="--ls:{ls}px">«{esc(s["name"])}». Так виглядає стрічка <em>{when}</em></p>
<div class="post"><div class="who"><i></i><div><b></b><s></s></div></div>
<p class="txt"><span class="blur">Не можу повірити, що наприкінці вони просто взяли і зробили це, а потім ще й той момент після</span><span class="veil"><span>сховано: спойлер</span></span></p></div>
<p class="under">Коментарі, рілси, назви відео.{(" Спокійно стане <b>з " + d_l(ac).replace(" ", " ") + "</b>") if ac else ""}</p>'''


def html_card(s):
    css, body = {'weather': weather, 'count': count, 'feed': feed}[s['style']](s)
    rd = s.get('release')
    note = s.get('note') or ((f"{OUT.get(s['media'], 'Вихід')} {d_l(rd)}. " if rd and rd >= s['today'] else '') + 'Як сховати спойлери з тіктоку й інсти, у пості')
    return f'<!doctype html><html lang="uk"><meta charset="utf-8"><style>{CSS}{css}</style><body>{body}{FOOT.format(note=esc(note))}</body></html>'


def card_png(spec, out_path):
    from playwright.sync_api import sync_playwright
    out_path = Path(out_path); out_path.parent.mkdir(parents=True, exist_ok=True)
    tmp = out_path.with_suffix('.html'); tmp.write_text(html_card(spec), encoding='utf-8')
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1080, 'height': 1350})
        pg.goto(tmp.as_uri()); pg.evaluate('document.fonts.ready'); pg.wait_for_timeout(150)
        pg.screenshot(path=str(out_path)); b.close()
    tmp.unlink()
    return out_path


def spec_from_title(t, style, today, name):
    """Данные для картинки из тайтла (уровень прогноза уже пересчитан на сегодня: forecast.level_now)."""
    th = (t.get('intel') or {}).get('threat') or {}
    D = lambda k: dt.date.fromisoformat(th[k]) if th.get(k) else None
    rd = (t.get('release') or {}).get('date') or ''
    lv = th.get('level') if th.get('level') in NOW else 'quiet'
    return {'style': style, 'name': name, 'media': t.get('media'), 'today': today, 'level': lv,
            'release': dt.date.fromisoformat(rd) if len(rd) == 10 and not rd.endswith('-00') else None,
            'leaking': D('leaking_from'), 'everyone_knows': D('everyone_knows_from'), 'clear': D('all_clear')}


if __name__ == '__main__' and '--demo' in sys.argv:
    import json
    sys.path.insert(0, str(R / 'site')); import forecast
    out = Path(sys.argv[sys.argv.index('--demo') + 1])
    for slug, style, day in (('avengers-doomsday', 'count', '2026-12-08'), ('avengers-doomsday', 'weather', '2026-12-03'), ('dune-part-three', 'feed', '2026-12-05'),
                             ('neuromancer', 'weather', '2026-12-03'), ('harry-potter-hbo-series', 'count', '2026-12-24')):
        t = json.loads((R / 'data/titles' / f'{slug}.json').read_text(encoding='utf-8')); d = dt.date.fromisoformat(day)
        forecast.level_now(t, d)
        print(card_png(spec_from_title(t, style, d, t['names'].get('uk') or t['names']['en']), out / f'{slug}-{style}.png'))
