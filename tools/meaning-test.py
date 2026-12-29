#!/usr/bin/env python3
"""Самопроверка проверок смысла site/meaning.py (03.12.2026). Подставные страницы с каждой известной ошибкой обязаны ловиться,
чистые — проходить без придирок. Выход 1 = проверка ослепла или стала придираться. Гоняется в ms-build.yml перед site/check.py.
Запуск: python3 tools/meaning-test.py"""
import datetime as dt, sys
from pathlib import Path
R = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(R / 'site'))
import meaning  # noqa: E402

TODAY = dt.date(2026, 12, 3)
def T(slug, media, rel, first=None, th=None, facts=(), run=None, en=None):
    return {'slug': slug, 'media': media, 'names': {'en': en or slug.title()}, 'release': {'date': rel, 'first_anywhere': first},
            'intel': {'threat': th or {}, 'facts': list(facts)}, 'run': run}
TH = {'level': 'whispers', 'whispers_from': '2026-11-28', 'leaking_from': '2026-12-10', 'everyone_knows_from': '2026-12-18', 'all_clear': '2027-01-08'}
TITLES = [
    T('film', 'movies', '2026-12-18', '2026-12-17', TH, [{'type': 'release_country', 'date': '2026-12-17', 'place': 'Czech Republic', 'note': 'Czech cinemas get the film one day early'}]),
    T('game', 'games', '2026-11-19', None, {**TH, 'level': 'everyone_knows', 'whispers_from': '2026-11-01', 'leaking_from': '2026-11-10', 'everyone_knows_from': '2026-11-19', 'all_clear': '2026-12-10'},
      [{'type': 'platform_later', 'date': '2027-03-31', 'place': 'PC'}]),
    T('badorder', 'tv', '2026-12-20', None, {**TH, 'whispers_from': '2026-12-15', 'leaking_from': '2026-12-01'}),
    T('futureknown', 'tv', '2027-02-01', None, {**TH, 'level': 'everyone_knows', 'whispers_from': '2027-01-01', 'leaking_from': '2027-01-10', 'everyone_knows_from': '2027-02-01', 'all_clear': '2027-02-20'}),
    T('quietout', 'tv', '2026-11-20', None, {**TH, 'level': 'quiet', 'whispers_from': '2026-12-20', 'leaking_from': '2026-12-25', 'everyone_knows_from': '2026-12-28', 'all_clear': '2027-01-20'}),
    T('clearbefore', 'tv', '2026-12-20', None, {**TH, 'all_clear': '2026-12-10', 'everyone_knows_from': '2026-12-05'}),
    T('newplace', 'movies', '2026-12-25', None, TH, [{'type': 'release_country', 'date': '2026-12-25', 'place': 'Atlantis'}]),
]
HEAD = '<header class="top h22"><a class="h22-logo" href="/">mutespoilers</a><nav><a href="/#all">Mute lists</a></nav></header>'   # 04.12: шапка дизайна 22
OLDHEAD = '<header class="top"><nav><a href="/x">Spoiler index</a><a>GTA 6 guide</a></nav></header>'
row = lambda href, name, media, nxt, clear: (f'<tr class="lv-whispers"><td><a href="{href}"><b>{name}</b></a><span class="muted">{media}</span></td>'
                                             f'<td><span class="lvl">x</span></td><td>{nxt}</td><td><b>{clear}</b></td><td><a class="hm-go">Mute it</a></td></tr>')
card = lambda href, tag, bar='': f'<li><a class="h22-card hub-card k-film" href="{href}">\n <span class="h22-row"><span class="tag k-film">FILM</span><span class="h22-num ok">{tag}</span></span><span class="h22-name">X</span><span class="cv-line"><span class="cv-bar"{bar}</span></span></a></li>'   # 04.12: карточка дизайна 22
cal = lambda href, d: f'<li><span class="ms-cal-d"><span class="ms-st ok">{d}</span></span><a href="{href}">X</a><span class="ms-cal-k">Movies</span></li>'
pg = lambda body, head=HEAD: (None, f'<html><body>{head}<main>{body}</main></body></html>', None)

def run(pages, titles):
    b, w = [], []
    seen = meaning.check(pages, titles, ['en', 'uk'], lambda r, m: b.append(f'{r} {m}'), lambda r, m: w.append(f'{r} {m}'), TODAY)
    return b, w, seen

CLEAN = {
    '/': pg('<section class="hm-a"><table class="hm-table">' + row('/movies/film/', 'Film', 'Film · out Dec 18', 'Dec 14 · world premiere', 'Jan 8')
            + row('/games/game/', 'Game', 'Game · out Nov 19', '—', 'Dec 10<span class=muted>PC players: later</span>') + '</table></section>'),
    '/movies/': pg('<ul>' + card('/movies/film/', 'DEC 18, 2026', ' aria-hidden="true" data-t="Click to show">') + '</ul>'),
    '/calendar/': pg('<ol class="ms-cal">' + cal('/movies/film/', 'Dec 18') + '</ol>'),
    '/upcoming/': pg('<ul>' + card('/movies/film/', 'DEC 18, 2026', ' data-t="x">') + '</ul>'),
    '/uk/calendar/': pg('<ol class="ms-cal">' + cal('/uk/movies/film/', '18 груд.') + '</ol>'),
    '/uk/': pg('<section class="fc"><dl><dt>Найраніше: Чехія</dt><dd>17 груд.</dd></dl></section>'),
}
CLEAN_T = [t for t in TITLES if t['slug'] in ('film', 'game')]
BAD = [   # (что ломаем, страницы-замены, код и кусок текста, который обязан появиться)
    ('премьера в Global', {'/': pg('<section class="hm-a"><table class="hm-table">' + row('/movies/film/', 'Film', 'Film · out Dec 18', 'Dec 25 · world premiere in Global', 'Jan 8') + '</table></section>')}, 'R20', 'Global'),
    ('ПК у фильма', {'/': pg('<section class="hm-a"><table class="hm-table">' + row('/movies/film/', 'Film', 'Film · out Dec 18', '—', 'Jan 8<span class=muted>PC players: later</span>') + '</table></section>')}, 'R20', 'ПК'),
    ('выход без страны', {'/': pg('<section class="hm-a"><table class="hm-table">' + row('/games/game/', 'Game', 'Game · out Nov 19', 'Dec 11 · out', 'Dec 10') + '</table></section>')}, 'R20', 'без страны'),
    ('старая шапка', {'/bye/': pg('<p>bye</p>', OLDHEAD)}, 'R20', 'старая шапка'),
    ('надпись обложки в тексте', {'/movies/': pg('<ul>' + card('/movies/film/', 'DEC 18, 2026', '>Click to show') + '</ul>')}, 'R20', 'обложки'),
    ('каталог: ранняя дата вместо главной', {'/movies/': pg('<ul>' + card('/movies/film/', 'DEC 17, 2026', ' data-t="x">') + '</ul>')}, 'R21', 'каталог'),
    ('календарь: другая дата', {'/calendar/': pg('<ol class="ms-cal">' + cal('/movies/film/', 'Dec 17') + '</ol>')}, 'R21', 'календарь'),
    ('каталог: тот же день, другой месяц', {'/movies/': pg('<ul>' + card('/movies/film/', 'JAN 18, 2026', ' data-t="x">') + '</ul>')}, 'R21', 'каталог'),
    ('каталог: другой год', {'/movies/': pg('<ul>' + card('/movies/film/', 'DEC 18, 2027', ' data-t="x">') + '</ul>')}, 'R21', 'каталог'),
    ('украинский календарь: другая дата', {'/uk/calendar/': pg('<ol class="ms-cal">' + cal('/uk/movies/film/', '17 груд.') + '</ol>')}, 'R21', 'календарь'),
    ('дата в незнакомом формате', {'/calendar/': pg('<ol class="ms-cal">' + cal('/movies/film/', '18/12') + '</ol>')}, 'R21', 'не смог прочитать'),
    ('вышедший в «Уже вышло» с будущей датой', {'/out-now/': pg('<ul>' + card('/movies/film/', 'DEC 18, 2026', ' data-t="x">') + '</ul>')}, 'R22', 'Уже вышло'),
    ('главная: другая дата', {'/': pg('<section class="hm-a"><table class="hm-table">' + row('/movies/film/', 'Film', 'Film · out Dec 17', '—', 'Jan 8') + '</table></section>')}, 'R21', 'главная'),
    ('вышедший в «Скоро выйдет»', {'/upcoming/': pg('<ul>' + card('/games/game/', 'NOV 19, 2026', ' data-t="x">') + '</ul>')}, 'R22', 'Скоро'),
    ('английское место на uk', {'/uk/': pg('<section class="fc"><dl><dt>Czech Republic</dt><dd>17 груд.</dd></dl></section>')}, 'R23', 'Czech Republic'),
    ('английская заметка на uk', {'/uk/': pg('<section class="fc"><p>Czech cinemas get the film one day early</p></section>')}, 'R23', 'заметка'),
]
BAD_T = [  # ошибки в данных
    ('«шепчутся» позже «утекает»', 'badorder', 'R22', 'позже'),
    ('«все знают» до выхода', 'futureknown', 'R22', 'все знают'),
    ('«тихо», а уже вышел', 'quietout', 'R22', 'тихо'),
    ('«всё чисто» раньше выхода', 'clearbefore', 'R22', 'раньше выхода'),
]
fail = 0
b, w, seen = run(CLEAN, CLEAN_T)
if b:
    fail += 1; print('✗ чистые страницы, а проверки придрались:', *b, sep='\n  ')
for what, repl, code, frag in BAD:
    b, _, _ = run({**CLEAN, **repl}, CLEAN_T)
    if not any(x.startswith(code) and frag in x for x in b):
        fail += 1; print(f'✗ не поймано «{what}» ({code}): {b}')
for what, slug, code, frag in BAD_T:
    b, _, _ = run(CLEAN, CLEAN_T + [t for t in TITLES if t['slug'] == slug])
    if not any(x.startswith(code) and frag in x for x in b):
        fail += 1; print(f'✗ не поймано «{what}» ({code}): {b}')
_, w, _ = run(CLEAN, CLEAN_T + [t for t in TITLES if t['slug'] == 'newplace'])
import places as PLm  # noqa: E402
if not any(x.startswith('R23w') and 'Atlantis' in x for x in w) or PLm.loc('Atlantis', 'uk') != '' or PLm.loc('Atlantis', 'en') != 'Atlantis':
    fail += 1; print('✗ место без перевода: должно скрываться на uk и давать предупреждение R23w')
b, _, _ = run({**CLEAN, '/': pg('<section class="hm-a"><div>новая разметка без таблицы</div></section>')}, CLEAN_T)
if not any(x.startswith('R24') for x in b):
    fail += 1; print('✗ R24 не заметил, что проверка ослепла (главная без строк)')
# 29.12.2026: «всё чисто» у сериала считается от последней объявленной серии, а не от первой (Гарри Поттер показывал 15 января при финале 7 февраля)
import forecast as FC, episodes as EPS, copy  # noqa: E402
from datetime import datetime as _dt, timezone as _tz, date as _date
ts = lambda s: int(_dt.fromisoformat(s + '+00:00').timestamp())
WEEK = [[i + 1, ts(d + 'T01:00:00')] for i, d in enumerate(['2026-12-26', '2026-12-26', '2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25', '2027-02-01', '2027-02-08'])]
keep = EPS._cache.get('d')
def clear_of(eps, media='tv', rel='2026-12-25', src='tvmaze', clear='2027-01-15'):
    EPS._cache['d'] = {'titles': {'x': {'src': src, 'eps': eps}} if eps else {}}
    t = {'slug': 'x', 'media': media, 'release': {'date': rel}, 'intel': {'threat': {**TH, 'all_clear': clear}, 'facts': []}}
    FC.clear_after_last(t); FC.clear_after_last(t)
    return t['intel']['threat']['all_clear']
SER = [('сериал раз в неделю: 3 недели после финала', clear_of(WEEK), '2027-02-28'),
       ('все серии сразу: дата не меняется', clear_of([[i, ts('2026-12-25T12:00:00')] for i in range(1, 9)]), '2027-01-15'),
       ('серии прошлого сезона не двигают дату', clear_of([[i, ts(f'2025-03-0{i}T12:00:00')] for i in range(1, 9)]), '2027-01-15'),
       ('фильм не трогаем', clear_of(WEEK, media='movies'), '2027-01-15'), ('нет расписания', clear_of(None), '2027-01-15'),
       ('даты выхода нет, серии от прогноза', clear_of(WEEK, rel=None), '2027-02-28')]
hp = {'slug': 'x', 'media': 'tv', 'air_day': {'fr': 'monday'}, 'release': {'date': '2026-12-25'},
      'intel': {'threat': {'first_out': '2026-12-16'}, 'weekly': {'official_day': 'sunday', 'platform': 'HBO Max', 'sources': []}}}
EPS._cache['d'] = {'titles': {'x': {'src': 'tvmaze', 'eps': WEEK}}}
off = lambda lang, d: FC.weekly_html(hp, lang, _date.fromisoformat(d))
SER += [('США: воскресенье 3 января', 'd-official' in off('en', '2026-12-29'), True), ('США: неделя 21-27 декабря, в воскресенье серии нет', 'd-official' in off('en', '2026-12-26'), False), ('Франция: 28 декабря серии нет', 'd-official' in off('fr', '2026-12-29'), False),
        ('Франция: понедельник 4 января', 'd-official' in off('fr', '2027-01-05'), True), ('после финала блока недели нет', off('en', '2027-02-09'), '')]
if keep is None: EPS._cache.pop('d', None)
else: EPS._cache['d'] = keep
for what, got, want in SER:
    if got != want:
        fail += 1; print(f'✗ {what}: вышло {got}, надо {want}')
total = len(BAD) + len(BAD_T) + 3 + len(SER)
print(f'проверки смысла: {total - fail}/{total} случаев как надо')
sys.exit(1 if fail else 0)
