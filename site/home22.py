"""Дизайн 22 «дата и карта, тёмная» (04.12.2026): данные для шапки с меню и новой главной.

Всё считается из data/titles/*.json при каждой сборке (ежедневно, ms-build). Ни одной цифры руками:
- «N spoiler days in <месяц>»: число дней месяца, в которые у живого тайтла есть событие-спойлер (spoiler_events);
- календарь-кинолента месяца (1-го числа сам переключается; за 7 дней до конца месяца ниже показывается следующий);
- меню: Titles = топ-5 по угрозе, Mute lists = 4 списка к релизам недели, Calendar = ближайшие 8 дней.
"""
import calendar as _cal
import json
from datetime import date, timedelta
from pathlib import Path

import deep
import forecast

R = Path(__file__).resolve().parent.parent
UI = json.loads((R / 'site/content/ui22.json').read_text(encoding='utf-8'))
VOCAB = json.loads((R / 'data/vocab.json').read_text(encoding='utf-8'))['vocab']
KIND = {'movies': 'film', 'games': 'game', 'anime': 'anime', 'tv': 'series'}
ORDER = ['movies', 'tv', 'anime', 'games']   # порядок плашек «Films Series Anime Games»
# событие-спойлер: первый показ где-либо. Какие типы и в каком окне вокруг главной даты.
EV_PRI = {'release': 0, 'world_premiere': 1, 'review_embargo': 2, 'social_embargo': 3, 'early_screening': 4, 'release_country': 5}

TITLES = []        # заполняет build.py
HREF = None        # href_of(t, lang)
LIVE = None        # live(t, lang): есть ли у тайтла страница на этом языке
TODAY = None


def U(lang):
    return {**UI['en'], **UI.get(lang, {})}


def plural(lang, n, forms):
    if len(forms) == 2:
        return forms[0] if n == 1 else forms[1]
    if lang == 'pl':
        if n == 1:
            return forms[0]
        return forms[1] if n % 10 in (2, 3, 4) and n % 100 not in (12, 13, 14) else forms[2]
    if n % 10 == 1 and n % 100 != 11:
        return forms[0]
    return forms[1] if n % 10 in (2, 3, 4) and n % 100 not in (12, 13, 14) else forms[2]


def _d(s):
    try:
        return date.fromisoformat(s or '')
    except ValueError:
        return None   # «2026-12-00»: день неизвестен, в календарь не ставим


def _live(t):
    return (t.get('run') or {}).get('state') != 'ended' and _d(t['release'].get('date'))


def spoiler_events(lang):
    """Все события-спойлеры живых тайтлов: {дата: [событие, ...]}, одно событие на тайтл в день.
    Правило (одно на главной, в меню и в проверке check.py):
      главная дата выхода; мировая премьера, конец эмбарго на обзоры и реакции (±30 дней от выхода);
      ранние показы не раньше чем за 10 дней до выхода; выход в стране (место известно) раньше главной даты, не раньше чем за 30 дней."""
    l = forecast.L(lang)
    out = {}
    for t in TITLES:
        if not _live(t):
            continue
        rel = _d(t['release']['date'])
        cand = [(rel, 'release', l['evn']['release_country'], '')]
        for x in (t.get('intel') or {}).get('facts') or []:
            d, ty = _d(x.get('date')), x.get('type')
            if not d or ty not in EV_PRI or ty == 'release':
                continue
            raw = (x.get('place') or '').strip()
            if ty in ('world_premiere', 'review_embargo', 'social_embargo') and abs((d - rel).days) <= 30:
                pass
            elif ty == 'early_screening' and 0 <= (rel - d).days <= 10:
                pass
            elif ty == 'release_country' and raw and not forecast.is_global(raw) and 0 < (rel - d).days <= 30:
                pass
            else:
                continue
            pl = forecast.PL.loc(raw, lang) if raw and not forecast.is_global(raw) else ''
            lab = l['evn'][ty] + (l['in_p'].format(p=pl) if pl and ty in ('release_country', 'world_premiere', 'early_screening') else '')
            cand.append((d, ty, lab, pl))
        best = {}
        for d, ty, lab, pl in cand:
            if d not in best or EV_PRI[ty] < EV_PRI[best[d][0]]:
                best[d] = (ty, lab)
        name = t['names'].get(lang) or t['names']['en']
        for d, (ty, lab) in best.items():
            out.setdefault(d, []).append({'slug': t['slug'], 'name': name, 'k': KIND[t['media']], 'mk': t['media'],
                                          'tag': U(lang)['tag'][t['media']], 'label': lab, 'href': HREF(t, lang), 'ty': ty})
    for d in out:
        out[d].sort(key=lambda e: (EV_PRI[e['ty']], e['name']))
    return out


def month_days(lang, y, m, ev=None):
    ev = ev if ev is not None else spoiler_events(lang)
    n = _cal.monthrange(y, m)[1]
    return [(date(y, m, i), ev.get(date(y, m, i), [])) for i in range(1, n + 1)]


def month_view(lang, y, m, ev):
    days = month_days(lang, y, m, ev)
    lead = days[0][0].weekday()
    cells = [None] * lead + [{'d': d.day, 'iso': d.isoformat(), 'ev': e, 'past': d < TODAY, 'today': d == TODAY,
                              'k': e[0]['k'] if e else ''} for d, e in days]
    while len(cells) % 7:
        cells.append(None)
    u = U(lang)
    hot = sum(1 for _, e in days if e)
    return {'y': y, 'm': m, 'name': u['months_full'][m - 1], 'cells': cells, 'n': hot,
            'h': u['sched_h'].format(month=u['months_full'][m - 1]), 'id': f'cal-{y}-{m:02d}'}


def rows(lang):
    return forecast.home_rows(TITLES, lambda t: HREF(t, lang), TODAY, lang)


# 29.12.2026: с 26.12 «Месники» и «Дюна 3» пропали с главной и из меню. Уровень «все знают» стоял последним, а в группе
# «уже вышло» показывались три САМЫХ СТАРЫХ релиза. Теперь сначала громкие тайтлы (их ищут), внутри — самые свежие.
def _json(p):
    try:
        return json.loads(p.read_text(encoding='utf-8'))
    except Exception:
        return {}


_DATA = Path(__file__).resolve().parent.parent / 'data'
BIG = set(_json(_DATA / 'channel-big.json').get('slugs') or []) | set((_json(_DATA / 'threads-brain.json').get('famous') or {}))
HOT = {'everyone_knows': 0, 'leaking': 0, 'whispers': 1, 'quiet': 2}


def by_danger(rs):
    """Топ недели: громкие с открытым окном спойлеров, потом остальные открытые, потом те, что скоро. Внутри — ближе к сегодня."""
    return sorted(rs, key=lambda r: (HOT.get(r['lv'], 9), r['slug'] not in BIG, abs((r['rel'] - TODAY).days)))


def by_slug():
    return {t['slug']: t for t in TITLES}


def words(t, lang):
    """Слова для меню и кнопки Copy list: те же, что на странице тайтла (формы названия + словарь, затем строгие)."""
    ph = deep.phrases(t['slug'], lang)          # глубокая страница: проверенные фразы вместо сочетаний
    if ph: return ph[:7], deep.both_marks(ph)
    W = t['words'].get(lang) or t['words']['en']
    voc = VOCAB.get(lang, VOCAB['en'])
    forms = W['basic'][:3]
    core = [f'{f} {w}' for f in forms for w in voc]
    show = (W['basic'][:3] + W.get('balanced', [])[:4])[:7]
    return show, W['basic'] + core


def menu(lang):
    """Три выпадающих меню шапки. Кэш на язык: одна сборка = один день."""
    if lang in _MENU:
        return _MENU[lang]
    u, l, f = U(lang), forecast.L(lang), lambda d: forecast.fmtd(d, lang)
    LVN = dict(zip([k for k, _ in forecast.LEVELS], l['levels']))
    KI = [k for k, _ in forecast.LEVELS]
    rs = rows(lang)
    top = []
    for i, r in enumerate(by_danger(rs)[:5]):
        top.append({**r, 'i': i + 1, 'k': KIND[r['mk']], 'tag': u['tag'][r['mk']], 'lvn': LVN[r['lv']], 'lvi': KI.index(r['lv']) + 1,
                    'nd': f(r['nxt'][0]) if r['nxt'] else '', 'nl': r['nxt'][1] if r['nxt'] else '', 'clr': f(r['clear'])})
    bs = by_slug()
    near = sorted(rs, key=lambda r: (not (-21 <= (r['rel'] - TODAY).days <= 14), r['slug'] not in BIG, abs((r['rel'] - TODAY).days)))
    lists = []
    more = '+ ' + ', '.join(VOCAB.get(lang, VOCAB['en'])[2:4]) + '…'
    for r in near[:4]:
        show, full = words(bs[r['slug']], lang)
        rest = len(deep.phrases(r['slug'], lang) or []) - len(show)      # у глубокой страницы только проверенные фразы, общих слов вроде «ending» в списке нет
        when = f"{r['nxt'][1]} · {f(r['nxt'][0])}" if r['nxt'] else l['out_d'].format(d=f(r['rel']))
        lists.append({'name': r['name'], 'href': r['href'], 'k': KIND[r['mk']], 'tag': u['tag'][r['mk']], 'when': when,
                      'show': show, 'all_words': '\n'.join(dict.fromkeys(full)), 'more': f'+ {rest}' if rest > 0 else more})
    ev = spoiler_events(lang)
    wd = l['wd']
    days = []
    for i in range(8):
        d = TODAY + timedelta(days=i)
        e = ev.get(d, [])
        days.append({'wd': wd[d.weekday()], 'd': d.day, 'ev': e[:2], 'more': max(0, len(e) - 2), 'k': e[0]['k'] if e else '', 'href': e[0]['href'] if e else ''})
    busy = max(days, key=lambda x: len(x['ev']) + x['more'])
    busy_t = ''
    if busy['ev'] and len(busy['ev']) + busy['more'] >= 2:
        bd = TODAY + timedelta(days=days.index(busy))
        busy_t = u['busy'].format(d=f(bd), what=', '.join(e['name'] for e in ev[bd][:3]))
    live = [t for t in TITLES if LIVE(t, lang)]
    _MENU[lang] = {'u': u, 'top': top, 'lists': lists, 'more': more, 'days': days, 'busy': busy_t, 'n_titles': len(live),
                   'types': [{'k': KIND[m], 'mk': m, 'label': u['types'][m]} for m in ORDER]}
    return _MENU[lang]


_MENU = {}


def home(lang, live, ext_lists, ext_req):
    """Всё для главной 22. live = тайтлы этого языка."""
    u, l, f = U(lang), forecast.L(lang), lambda d: forecast.fmtd(d, lang)
    ev = spoiler_events(lang)
    y, m = TODAY.year, TODAY.month
    cals = [month_view(lang, y, m, ev)]
    left = _cal.monthrange(y, m)[1] - TODAY.day
    if left < 7:   # конец месяца: показываем и следующий
        ny, nm = (y + 1, 1) if m == 12 else (y, m + 1)
        cals.append(month_view(lang, ny, nm, ev))
    n = cals[0]['n']
    LVN = dict(zip([k for k, _ in forecast.LEVELS], l['levels']))
    KI = [k for k, _ in forecast.LEVELS]
    rs = rows(lang)
    act = [r for r in rs if r['lv'] != 'everyone_knows'][:8]
    out = sorted((r for r in rs if r['lv'] == 'everyone_knows'), key=lambda r: (r['slug'] not in BIG, -r['rel'].toordinal()))[:4]
    def row(r):
        return {**r, 'k': KIND[r['mk']], 'lvn': LVN[r['lv']], 'lvi': KI.index(r['lv']) + 1, 'out': l['out_d'].format(d=f(r['rel'])),
                'nd': f"{f(r['nxt'][0])} · {r['nxt'][1]}" if r['nxt'] else '', 'clr': f(r['clear'])}
    table = [row(r) for r in act]
    table_out = [row(r) for r in out]
    coming = []
    for d in sorted(x for x in ev if TODAY <= x <= TODAY + timedelta(days=30)):
        for e in ev[d]:
            coming.append({**e, 'date': f(d)})
    coming = coming[:6]
    top3 = [r['name'] for r in (act or rs)[:2]] or ['…', '…']
    while len(top3) < 2:
        top3.append(top3[0])
    demo = [{'who': u['demo_who'][0], 'txt': u['demo'][0].format(a=top3[0]), 'bar': 150, 'pre': False},
            {'who': u['demo_who'][1], 'txt': u['demo'][1].format(b=top3[1]), 'bar': 200, 'pre': False},
            {'who': u['demo_who'][2], 'txt': u['demo'][2], 'bar': 110, 'pre': True}]
    facts = [{'k': k.format(lists=ext_lists, req=ext_req), 'v': v} for k, v in u['facts']]
    groups = []
    for mk in ORDER:
        ts = sorted((t for t in live if t['media'] == mk), key=lambda t: (_d(t['release'].get('date')) or date(1900, 1, 1)), reverse=True)
        groups.append({'k': KIND[mk], 'label': u['types'][mk], 'titles': [{'name': t['names'].get(lang) or t['names']['en'], 'href': HREF(t, lang)} for t in ts]})
    return {'u': u, 'n': n, 'days_word': plural(lang, n, u['days']), 'month_in': u['days_b'].format(month=u['months_in'][m - 1]),
            'cals': cals, 'wd': l['wd'], 'table': table, 'table_out': table_out, 'out_sep': l['out_sep'],
            'th': [l['th_title'], l['th_threat'], l['th_next'], l['th_clear']], 'h_danger': l['h_danger'], 'h_upd': l['h_upd'].format(d=f(TODAY)),
            'mute_it': l['mute_it'], 'coming': coming, 'demo': demo, 'facts': facts, 'groups': groups, 'n_lists': sum(len(g['titles']) for g in groups),
            'types': [{'k': KIND[mk], 'label': u['types'][mk], 'tag': u['tag'][mk]} for mk in ORDER]}


def threat_map(lang):
    """slug -> угроза для карточек хабов: уровень, шкала, следующая опасность, «всё чисто» (только у тайтлов с прогнозом)."""
    u, l, f = U(lang), forecast.L(lang), lambda d: forecast.fmtd(d, lang)
    LVN = dict(zip([k for k, _ in forecast.LEVELS], l['levels']))
    KI = [k for k, _ in forecast.LEVELS]
    return {r['slug']: {'lv': r['lv'], 'lvn': LVN[r['lv']], 'lvi': KI.index(r['lv']) + 1, 'clr': f(r['clear']),
                        'nd': f(r['nxt'][0]) if r['nxt'] else '', 'nl': r['nxt'][1] if r['nxt'] else '',
                        'next_l': u['next_danger'], 'clear_l': u['all_clear']} for r in rows(lang)}


def cal_page(lang, months=3):
    """/calendar/: кинолента на текущий и следующие месяцы (те же события и правило, что на главной)."""
    ev = spoiler_events(lang)
    y, m = TODAY.year, TODAY.month
    cals = []
    for _ in range(months):
        cals.append(month_view(lang, y, m, ev))
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    u = U(lang)
    return {'cals': cals, 'wd': forecast.L(lang)['wd'], 'types': [{'k': KIND[mk], 'label': u['types'][mk], 'tag': u['tag'][mk]} for mk in ORDER]}
