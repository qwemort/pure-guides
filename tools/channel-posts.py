#!/usr/bin/env python3
"""Посты для Telegram-каналов: украинского (uk) и польского (pl, 03.12.2026; язык — CHANNEL_LANG, слова — tools/channel_lang.py). Начато для украинского (Антон 01.12.2026: «бот сам ебашит по 2-3 полезных поста в день, я писать не хочу»).
Берёт только то, что уже прошло ворота и лежит в data/titles: события, уровень угрозы, сцена после титров. Ничего не выдумывает.
Чего нет, о том не пишет (лучше пропустить день, чем налить воды). Не больше 3 постов в день (но минимум один: запасной совет), повторов нет (ключи в data/channel-posted.json).
  python3 tools/channel-posts.py [--date YYYY-MM-DD] [--max 3]        показать, что вышло бы (ничего не отправляет и не запоминает)
  python3 tools/channel-posts.py --send                                отправить в канал (TELEGRAM_BOT_TOKEN, TELEGRAM_CHANNEL_ID) и запомнить
"""
import re
from zoneinfo import ZoneInfo
import argparse, datetime as dt, json, os, sys, urllib.request, urllib.error
from pathlib import Path

R = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(R / 'site'))
import forecast  # noqa: E402

sys.path.insert(0, str(R / 'tools'))
from channel_lang import L as _LANGS  # noqa: E402
LANG = os.environ.get('CHANNEL_LANG', 'uk')
T = _LANGS[LANG]
TZ = ZoneInfo(T['tz'])
QO, QC = T['q']
BASE = f'https://mutespoilers.com/{LANG}'
MON = T['mon']
# простыми словами для обычных людей (Антон 01.12: «знають усі» непонятно)
LV = T['lv']
H = json.loads((R / 'i18n/ms-hubs.json').read_text(encoding='utf-8'))['strings'][LANG]['home']
KINDS = H['feed_t']
import places as PL  # noqa: E402  (03.12: места на языке канала, data/places.json)
# что это значит для человека (одна фраза на тип события)
MEANS = T['means']
HEADS = T['heads']
# 02.12.2026, Антон: люди не понимают «заглушити слова». Говорим результатом и даём шаги прямо в посте.
DOS = T['dos']
def DO(t, more=()):
    ws = [(((x.get('words') or {}).get(LANG) or {}).get('basic') or [name(x).lower()])[0] for x in (t, *more)]
    return DOS[sum(map(ord, t['slug'])) % 3].format(n=T['words_join'].join(ws))
LINK = ''
# Картинки к крупным постам (tools/channel-card.py): включены (02.12, Антон: «включай»); выключить — переменная репозитория CHANNEL_CARDS=0
CARDS = os.environ.get('CHANNEL_CARDS', '1') != '0'
TITLES = []
POSTED_F = R / T['posted']
GUIDES = json.loads((R / 'site/content/guides.json').read_text(encoding='utf-8'))['guides']


def pdate(iso):
    """Дата факта или None («2026-12-00» = день неизвестен; такие в канал не идут)."""
    try:
        return dt.date.fromisoformat(iso or '')
    except ValueError:
        return None


def dstr(iso):
    d = dt.date.fromisoformat(iso)
    return f'{d.day} {MON[d.month - 1]}'


def load():
    out = []
    for p in sorted((R / 'data/titles').glob('*.json')):
        t = json.loads(p.read_text(encoding='utf-8'))
        if (t.get('run') or {}).get('state') == 'ended' or LANG not in (t.get('texts') or {}):
            continue
        forecast.clear_after_last(t)   # 29.12: «безопасно с …» у сериалов считается от последней серии, как на сайте
        out.append(t)
    return out


def name(t):
    return t['names'].get(LANG) or t['names']['en']


def link(t):
    return f"{BASE}/{t['media']}/{t['slug']}/"


def level(t, today):
    th = (t.get('intel') or {}).get('threat')
    if not th:
        return None, None
    forecast.level_now(t, today)
    lv = th.get('level')
    return (lv, th['all_clear']) if lv not in (None, 'archive') else (None, None)


def post(head, p1, p2, url):
    """Короткие строки, без точки в конце абзаца, с большой буквы в начале предложения. Ссылка последним абзацем."""
    def cap(m):
        return m.group(1) + m.group(2).upper()
    def fx(x):
        x = "\n".join(l.rstrip('.') for l in x.split("\n"))
        x = re.sub(r'(^|\n|\. |«)([^\W\d_])', cap, x)
        return x
    return "\n\n".join(x for x in (fx(head), fx(p1), fx(p2)) if x.strip()) + "\n\n" + url   # 03.12: пустой абзац (нет вступления или даты) не выводим


POLL = '\x00POLL'


def poll(q, options):
    """Опрос Telegram (анонимный, как всегда в каналах). В тексте поста — метка, чтобы отправка знала, что это опрос."""
    return POLL + json.dumps({'question': q, 'options': options}, ensure_ascii=False)


def posts_for(titles, today):
    P = []
    # A. событие дня (вчера-сегодня-завтра), один пост на тайтл
    for t in titles:
        near = [x for x in (t.get('intel') or {}).get('facts') or [] if x.get('type') in KINDS and pdate(x.get('date')) and abs((pdate(x['date']) - today).days) <= 1]
        near.sort(key=lambda x: abs((pdate(x['date']) - today).days))
        for x in near[:1]:
            pl = x.get('place') or ''
            pl = PL.loc(pl, LANG) if x['type'] in ('early_screening', 'world_premiere') and pl not in PL.GLOBAL else ''   # «(Global)» не пишем
            head = HEADS[x['type']].format(d=dstr(x['date']), n=name(t), p=f' ({pl})' if pl else '')
            lv, ac = level(t, today)
            now = T['now_till'].format(d=dstr(ac)) if lv else ''
            P.append((1, f"{t['slug']}|{x['type']}|{x['date']}|{x.get('place') or ''}", post(head, MEANS[x['type']] + now, DO(t), link(t))))
    # C. сцена после титров (фильм вышел за последнюю неделю, ответ подтверждён)
    for t in titles:
        c = (t.get('intel') or {}).get('credits')
        rd = (t.get('release') or {}).get('date')
        if t['media'] != 'movies' or not c or c.get('status') != 'confirmed' or not pdate(rd) or not 0 <= (today - pdate(rd)).days <= 7:
            continue
        ans = T['cr_none'] if not c.get('mid') and not c.get('post') else \
            (T['cr_mid'] if c.get('mid') and not c.get('post') else
             T['cr_post'] if c.get('post') and not c.get('mid') else T['cr_both'])
        only = (t.get('credits_check') or {}).get('only_in')   # 26.12: сцена не во всех залах
        if only and c.get('post'): ans = T['cr_only'].format(fmt=only)
        P.append((2, f"{t['slug']}|credits", post(T['cr_head'].format(n=name(t)), ans, T['cr_tail'], link(t))))
    # L. шум вокруг тайтла вырос (02.12, Антон: «когда что-то большое — по уровню шума можно больше постов»):
    #    в день перехода тихо → шепчутся → утекает → все знают — пост о том, что изменилось
    LVH = T['lvh']
    for t in titles:
        th = (t.get('intel') or {}).get('threat') or {}
        for lv, fk in (('everyone_knows', 'everyone_knows_from'), ('leaking', 'leaking_from'), ('whispers', 'whispers_from')):
            if th.get(fk) == today.isoformat() and not any(p[1].startswith(t['slug'] + '|') for p in P):   # уже есть пост о событии этого тайтла сегодня
                h, p = LVH[lv]
                wh = ((t.get('texts') or {}).get(LANG) or {}).get('why_h') or ''
                wh = wh.rstrip('.?!') if wh and not re.match(T['risk_skip'], wh) else ''   # 03.12: заголовок-вопрос сюда не ставим; регистр не трогаем (имена: «Японія»)
                risk = T['risk'].format(w=wh) if wh else ''
                ac = th.get('all_clear')
                till = T['till'].format(d=dstr(ac)) if ac else ''
                P.append((1, f"level|{t['slug']}|{lv}|{today.isoformat()}", post(h.format(n=name(t)), (p + '.' + risk + till).strip(), DO(t), link(t))))
                break
    # G. серия к большим релизам (data/channel-big.json): T-10 расписание, T-1 как не нарваться, T+3 спойлеры уже везде
    try:
        BIG = set(json.loads((R / 'data/channel-big.json').read_text(encoding='utf-8')).get('slugs', []))
    except (OSError, ValueError):
        BIG = set()
    same = {}
    for t in titles:
        rd = pdate((t.get('release') or {}).get('date'))
        if t['slug'] not in BIG or not rd:
            continue
        off = (rd - today).days
        th = (t.get('intel') or {}).get('threat') or {}
        ac, lk = th.get('all_clear'), th.get('leaking_from')
        if off == 10:
            same.setdefault(10, []).append(t)
        elif off in (1, 0, -3):   # 0 = день выхода (02.12, Антон: «большие релизы в день релиза получают свой пост»)
            same.setdefault(off, []).append(t)
    for off, ts in same.items():
        t = ts[0]
        nm = T['names_join'].join(f'{QO}{name(x)}{QC}' for x in ts)
        many = len(ts) > 1
        if off == 10:   # T-10: расписание событий до выхода (02.12: два релиза в один день — один пост на оба)
            seen, rows = set(), []
            for x in ts:
                rd = pdate(x['release']['date'])
                for d, f in sorted(((pdate(f['date']), f) for f in (x.get('intel') or {}).get('facts') or [] if f.get('type') in KINDS and pdate(f.get('date')) and today <= pdate(f['date']) < rd), key=lambda p: p[0]):
                    if (x['slug'], d, f['type']) in seen:
                        continue
                    seen.add((x['slug'], d, f['type']))
                    pl = f.get('place') or ''
                    pl = PL.loc(pl, LANG) if pl.lower() not in ('global', 'worldwide', 'world') and f['type'] in ('early_screening', 'world_premiere') else ''
                    rows.append((d, f"{dstr(d.isoformat())}: {KINDS[f['type']].lower()}{f' ({pl})' if pl else ''}{f', {name(x)}' if many else ''}"))
            rd = pdate(t['release']['date'])
            rows = [r for _, r in sorted(rows, key=lambda r: r[0])][:7] + [T['kind_out'].format(d=dstr(rd.isoformat()))]
            th = (t.get('intel') or {}).get('threat') or {}
            lk = min((((x.get('intel') or {}).get('threat') or {}).get('leaking_from') or '9999') for x in ts)
            ac = max((((x.get('intel') or {}).get('threat') or {}).get('all_clear') or '') for x in ts)
            tail = ((T['leak_now'] if lk <= today.isoformat() else T['leak_from'].format(d=dstr(lk))) if lk != '9999' else '') + (T['safe_from'].format(d=dstr(ac)) if ac else '')
            P.append((1, f"big|{'+'.join(x['slug'] for x in ts)}|T-10", post(T['t10_head'].format(nm=nm), '\n'.join(rows), tail or DO(t, ts[1:]), link(t) if not many else f'{BASE}/calendar/')))
            continue
        if off == 0:
            ac = min(((x.get('intel') or {}).get('threat') or {}).get('all_clear') or '9999' for x in ts)
            c = (t.get('intel') or {}).get('credits') or {}
            cr = ('\n' + T['cr_label'] + T['cr_short']['none' if not c.get('mid') and not c.get('post') else 'yes']) if not many and c.get('status') == 'confirmed' else ''
            P.append((0, f"big|{'+'.join(x['slug'] for x in ts)}|T0", post(T['t0_head'][1 if many else 0].format(nm=nm),
                 T['t0_p1'] + (T['t0_till'].format(d=dstr(ac)) if ac != '9999' else ''),
                 T['t0_p2'] + DO(t, ts[1:]) + cr, link(t) if not many else f'{BASE}/')))
            continue
        if off == 1:
            c = (t.get('intel') or {}).get('credits') or {}
            cr = (T['cr_label'] + T['cr_short']['none' if not c.get('mid') and not c.get('post') else 'yes']) if not many and c.get('status') == 'confirmed' else T['t1_unknown']
            a1, one, two, a2 = T['t1_p1']
            P.append((1, f"big|{'+'.join(x['slug'] for x in ts)}|T-1", post(T['t1_head'].format(nm=nm),
                 a1 + (two if many else one) + a2, cr, link(t) if not many else f'{BASE}/')))
        else:
            ac = min(((x.get('intel') or {}).get('threat') or {}).get('all_clear') or '9999' for x in ts)
            if ac == '9999':
                continue
            P.append((1, f"big|{'+'.join(x['slug'] for x in ts)}|T+3", post(T['t3_head'].format(nm=nm), T['t3_p1'].format(d=dstr(ac)), T['t3_p2'], link(t) if not many else f'{BASE}/')))
    # N. новый тайтл на сайте (02.12, Антон: «о каждом новом крупный пост в тг»): опубликован за последние 7 дней
    for t in titles:
        pub = pdate(t.get('published'))
        if not pub or not 0 <= (today - pub).days <= 7:
            continue
        u = t['texts'][LANG]
        lead = ' '.join(x for x in re.split(r'(?<=[.!?])\s+', u.get('lead') or '') if not re.search(T['lead_skip'], x, re.I))   # фразы-анонсы страницы («що заглушити, де саме…») в канале не к месту
        rd = pdate((t.get('release') or {}).get('date'))
        when = T['new_out'].format(d=dstr(rd.isoformat())) if rd and rd >= today else (T['new_was'].format(d=dstr(rd.isoformat())) if rd else '')
        lv, ac = level(t, today)
        safe = T['new_safe'].format(d=dstr(ac)) if lv else ''
        ev = sorted(((pdate(x['date']), x) for x in (t.get('intel') or {}).get('facts') or [] if x.get('type') in KINDS and pdate(x.get('date')) and pdate(x['date']) >= today), key=lambda p: p[0])   # 03.12: два события в один день роняли робота (сравнение словарей)
        evl = '\n'.join(f"{dstr(d.isoformat())}: {KINDS[x['type']].lower()}" for d, x in ev[:3])
        p2 = (when + safe).strip() + ((T['new_when'] + evl) if evl else '')
        P.append((1, f"new|{t['slug']}", post(T['new_head'].get(t['media'], T['new_head']['']).format(n=name(t)), lead, '\n\n'.join(x for x in (p2, DO(t)) if x), link(t))))   # 03.12: без даты был пустой абзац
    # E. «сьогодні нові серії» (02.12, Антон): серии, которые выходят сегодня по Киеву (data/episodes.json, только номер и время)
    try:
        EP = json.loads((R / 'data/episodes.json').read_text(encoding='utf-8')).get('titles', {})
    except (OSError, ValueError):
        EP = {}
    by = {t['slug']: t for t in titles}
    eps = []
    for slug, e in EP.items():
        if slug not in by or (e.get('total') or 0) <= 1:
            continue
        for num, ts in e.get('eps') or []:
            when = dt.datetime.fromtimestamp(ts, TZ)
            if when.date() == today:
                eps.append((when, by[slug], num))
    if eps:
        eps.sort(key=lambda x: x[0])
        lines = '\n'.join(T['ep_line'].format(n=name(t), e=n, t=f'{w:%H:%M}') for w, t, n in eps[:6])
        P.append((2, f'episodes|{today.isoformat()}', post(T['ep_head'], lines, T['ep_p2'], f'{BASE}/calendar/')))
    # B. «небезпечно цього тижня»
    hot = []
    for t in titles:
        lv, ac = level(t, today)
        if lv in ('whispers', 'leaking', 'everyone_knows'):
            hot.append((list(LV).index(lv), ac, t, lv))
    hot.sort(key=lambda h: (-h[0], h[1]))
    if hot:
        lines = '\n'.join(T['until'].format(n=name(t), d=dstr(ac)) for _, ac, t, lv in hot[:3])
        P.append((3, f'danger|{today.isocalendar()[0]}-W{today.isocalendar()[1]:02d}', post(T['danger_head'], lines, T['danger_p2'], f'{BASE}/')))
    # D. що виходить найближчими днями
    soon = sorted(((pdate(t['release']['date']), t) for t in titles if pdate((t.get('release') or {}).get('date')) and 0 <= (pdate(t['release']['date']) - today).days <= 7), key=lambda x: x[0])
    if soon:
        lines = '\n'.join(f"{name(t)}, {dstr(d.isoformat())}" for d, t in soon[:5])
        P.append((4, f'soon|{today.isocalendar()[0]}-W{today.isocalendar()[1]:02d}', post(T['soon_head'], lines, T['soon_p2'], f'{BASE}/calendar/')))
    # P. опрос недели (02.12, план Антона: «опрос в канале раз в неделю»): пт–вс, когда свободен слот; три вида по очереди
    wk = today.isocalendar()
    if today.weekday() >= 4:
        kind = wk[1] % 3
        if kind == 0:
            pick, seen = [], set()
            for t in sorted(titles, key=lambda t: pdate((t.get('release') or {}).get('date')) or dt.date.max):
                rd = pdate((t.get('release') or {}).get('date'))
                lv, _ = level(t, today)
                if t['slug'] in seen or not ((rd and -14 <= (rd - today).days <= 7) or lv in ('whispers', 'leaking')):
                    continue
                seen.add(t['slug']); pick.append(name(t)[:90])
            for _, t, _n in eps if eps else []:
                if t['slug'] not in seen:
                    seen.add(t['slug']); pick.append(name(t)[:90])
            if len(pick) >= 2:
                P.append((3, f'poll|{wk[0]}-W{wk[1]:02d}', poll(T['poll0'][0], pick[:6] + [T['poll0'][1]])))
        elif kind == 1:
            P.append((3, f'poll|{wk[0]}-W{wk[1]:02d}', poll(*T['poll1'])))
        else:
            P.append((3, f'poll|{wk[0]}-W{wk[1]:02d}', poll(*T['poll2'])))
    # W. «тайтл тижня» (пн, главный пост с погодой): большой релиз в ближайшие 14 дней, иначе самый шумный
    wk = today.isocalendar()
    try:
        BIGW = set(json.loads((R / 'data/channel-big.json').read_text(encoding='utf-8')).get('slugs', []))
    except (OSError, ValueError):
        BIGW = set()
    LVN = T['lvn']
    def score(t):
        lv, _ = level(t, today)
        rd = pdate((t.get('release') or {}).get('date'))
        big = t['slug'] in BIGW and rd and 0 <= (rd - today).days <= 14
        return (0 if big else 1, -(list(LV).index(lv) if lv in LV else -1), (rd - today).days if rd and rd >= today else 999)
    act = [t for t in titles if level(t, today)[0]]
    if act:
        t = sorted(act, key=score)[0]
        lv, ac = level(t, today)
        th = (t.get('intel') or {}).get('threat') or {}
        rd = pdate((t.get('release') or {}).get('date'))
        nxt = next(((T['nxt'][f], th[f]) for f in ('leaking_from', 'everyone_knows_from') if th.get(f) and th[f] > today.isoformat()), None)
        p1 = T['week_now'].format(lv=LVN.get(lv, '')) + (T['week_nxt'].format(k=nxt[0].capitalize(), d=dstr(nxt[1])) if nxt else '') + (T['week_safe'].format(d=dstr(ac)) if ac else '')
        when = (T['week_out'].format(d=dstr(rd.isoformat())) if rd and rd >= today else '')
        P.append((3, f"week|{t['slug']}|{wk[0]}-W{wk[1]:02d}", post(T['week_head'].format(n=name(t)), when + p1, DO(t), link(t))))
    # U. «шуму стає більше» (ср): у тайтла за последние 7 дней поднялся уровень
    rise = []
    for t in titles:
        th = (t.get('intel') or {}).get('threat') or {}
        for i, (lvk, fk) in enumerate((('everyone_knows', 'everyone_knows_from'), ('leaking', 'leaking_from'), ('whispers', 'whispers_from'))):
            d0 = pdate(th.get(fk))
            if d0 and 0 <= (today - d0).days <= 6 and today.isoformat() < (th.get('all_clear') or ''):
                rise.append((i, -(d0.toordinal()), t, lvk)); break
    if rise:
        _, _, t, lvk = sorted(rise, key=lambda r: (r[0], r[1]))[0]
        ac = ((t.get('intel') or {}).get('threat') or {}).get('all_clear')
        RH, RB = T['rh'], T['rb']
        P.append((3, f"rise|{t['slug']}|{wk[0]}-W{wk[1]:02d}", post(T['rise_head'] + RH[lvk].format(n=name(t)), RB[lvk] + (T['week_safe'].format(d=dstr(ac)) if ac else ''), DO(t), link(t))))
    # S. «що виходить наступного тижня» (нд)
    mon = today + dt.timedelta(days=7 - today.weekday())
    nxtw = sorted(((pdate(t['release']['date']), t) for t in titles if pdate((t.get('release') or {}).get('date')) and mon <= pdate(t['release']['date']) < mon + dt.timedelta(days=7)), key=lambda x: x[0])
    if nxtw:
        lines = '\n'.join(f"{name(t)}, {dstr(d.isoformat())}" for d, t in nxtw[:6])
        P.append((4, f'soonnext|{wk[0]}-W{wk[1]:02d}', post(T['next_head'], lines, T['next_p2'], f'{BASE}/calendar/')))
    return sorted(P, key=lambda p: p[0])


TIPH = T['tiph']


# Советы без привязки к тайтлу (02.12, Антон: «чтобы 3 поста по кд не были похожи»): 6 гайдов соцсетей + поведенческие советы.
# Только то, что точно работает и не требует угадывать меню. Совет не повторяется 21 день.
TIPS = T['tips']
TIP_KEYS = [f'g:{k}' for k in GUIDES] + [f't:{k}' for k in TIPS]


def tip(today, done=None):
    """Совет: по очереди гайды соцсетей и поведенческие советы; тот же совет не раньше чем через 21 день."""
    done = done or {}
    last = {}
    for k, v in done.items():
        if k.startswith('tip|'):
            last[k.split('|')[1]] = max(last.get(k.split('|')[1], ''), v)
    start = today.toordinal() % len(TIP_KEYS)
    order = TIP_KEYS[start:] + TIP_KEYS[:start]
    cut = (today - dt.timedelta(days=21)).isoformat()
    pick = next((k for k in order if last.get(k, '') < cut), order[0])
    kind, k = pick.split(':', 1)
    if kind == 'g':
        G = GUIDES[k][LANG]
        steps = '\n'.join(f'{i}. {x}' for i, x in enumerate(G['steps'][:5], 1))
        return (9, f'tip|{pick}|{today.isoformat()}', post(TIPH.get(k, G['h1']), steps, T['tip_guide_tail'], f'{BASE}/guides/{k}/'))
    h, body, tail = TIPS[k]
    return (9, f'tip|{pick}|{today.isoformat()}', post(h, body, tail or T['tip_tail'], f'{BASE}/guides/'))


def card_for(key, titles, today):
    """Картинка (02.12, Антон: «с изюминкой, чтобы менялось, к посту»): вид по типу поста, данные — прогноз на сегодня.
    тайтл недели, новый тайтл, «шепчутся» → погода; «утекает»/«знают все», день выхода, 3 дня в прокате → лента; 10 дней и завтра → отсчёт."""
    by = {t['slug']: t for t in titles}
    k = key.split('|')
    if k[0] not in ('new', 'big', 'level', 'week', 'rise') or len(k) < 2:
        return None
    ts = [by[x] for x in k[1].split('+') if x in by]
    if not ts:
        return None
    t = ts[0]
    forecast.level_now(t, today)
    lv = ((t.get('intel') or {}).get('threat') or {}).get('level')
    if k[0] == 'big':
        style = 'count' if k[-1] in ('T-10', 'T-1') else 'feed'
    elif k[0] in ('level', 'rise'):
        style = 'feed' if lv in ('leaking', 'everyone_knows') else 'weather'
    else:
        style = 'weather'
    if not ((t.get('intel') or {}).get('threat') or {}).get('all_clear'):
        return None   # без прогноза картинке нечего показать
    import importlib.util
    m = importlib.util.spec_from_file_location('channel_card', R / 'tools/channel-card.py'); card = importlib.util.module_from_spec(m); m.loader.exec_module(card)
    spec = card.spec_from_title(t, style, today, T['words_join'].join(name(x) for x in ts))   # в картинке название в кавычках, для двух: «А» і «Б»
    if len(ts) > 1 and style == 'weather':
        return None
    if style == 'count' and not spec['release']:
        return None
    return spec


def CARDS_OK(key, slot, done=None, today=None):
    """Картинка максимум одна в день: у главного поста (15:00) или у поста в день большого релиза (тогда у 15:00 её нет)."""
    if rub(key) == 'big0':
        return True
    big0_today = any(rub(k) == 'big0' and v == (today.isoformat() if today else '') for k, v in (done or {}).items())
    return slot == 1 and not big0_today


def send_photo(tok, chat, png, caption):
    """sendPhoto одним multipart-запросом (без внешних библиотек)."""
    import uuid
    b = uuid.uuid4().hex
    parts = []
    for n, v in (('chat_id', chat), ('caption', caption), ('parse_mode', 'HTML')):
        parts.append(f'--{b}\r\nContent-Disposition: form-data; name="{n}"\r\n\r\n{v}\r\n'.encode())
    parts.append(f'--{b}\r\nContent-Disposition: form-data; name="photo"; filename="card.png"\r\nContent-Type: image/png\r\n\r\n'.encode() + Path(png).read_bytes() + b'\r\n')
    parts.append(f'--{b}--\r\n'.encode())
    return urllib.request.Request(f'https://api.telegram.org/bot{tok}/sendPhoto', data=b''.join(parts), headers={'content-type': f'multipart/form-data; boundary={b}'})


def tg_html(text):
    """01.12, Антон: голая ссылка и большая карточка сайта внизу выглядят помойно.
    Последний абзац-ссылку превращаем в короткую текстовую ссылку, карточку отключаем."""
    import html
    body, _, url = text.rpartition('\n\n')
    if not url.startswith('http'):
        return html.escape(text)
    label = T['link_guides'] if '/guides/' in url else T['link_title']
    return f'{html.escape(body)}\n\n<a href="{html.escape(url)}">{label} →</a>'


# ---------- расписание (02.12.2026, Антон: «чтобы 3 поста за день не были похожи», «график по дням», «в день релиза свой пост»)
# слоты: 0 = 09:00, 1 = 15:00 (главный пост, только у него картинка), 2 = 20:00 по Киеву. Пусто = слот пропускаем.
SCHED = {0: (['soon'], ['week'], ['tip']),            # пн: что выходит на неделе / тайтл недели / совет
         1: (['episodes'], ['event'], ['credits', 'tip']),
         2: (['event'], ['rise'], ['tip']),           # ср: у кого вырос шум
         3: (['episodes'], ['danger'], ['event']),
         4: (['event'], ['poll'], ['new']),
         5: (['episodes'], ['tip'], ['event']),
         6: (['rise'], ['soonnext'], ['poll'])}       # нд: 3 поста (06.12, Антон: «выходные полные»)
URGENT = {0: ['big0', 'event'], 1: ['big'], 2: ['event', 'level']}   # срочное занимает слот раньше расписания
FALLBACK = ['level', 'new', 'rise', 'tip']
RUBS = ('danger', 'soon', 'soonnext', 'tip', 'episodes', 'new', 'level', 'poll', 'week', 'rise')


def rub(k):
    r = k.split('|')[0]
    if r == 'big':
        return 'big0' if k.endswith('|T0') else 'big'
    return r if r in RUBS else ('credits' if k.endswith('|credits') else 'event')


def slugs_of(k):
    r, parts = rub(k), k.split('|')
    if r in ('event', 'credits'):
        return set(parts[:1])
    if r in ('level', 'new', 'big', 'big0', 'week', 'rise'):
        return set(parts[1].split('+'))
    return set()


# ---------- Сторож постов (03.12.2026, Антон: «эти проверки — ультракачественно»). Бот постит сам, без глаза Антона,
# поэтому каждый пост перед отправкой сверяется с данными сайта теми же правилами, что R20–R23 на сайте. Не прошёл — не идёт,
# бот берёт следующий, а причина уходит Антону в Telegram (out/channel-guard.txt → tools/notify.mjs в workflow).
_MI = {m: i + 1 for i, m in enumerate(MON)}
_EN_WORDS = re.compile(r'(?<![\w@/.])(out|release|premiere|worldwide|global|screenings?|reviews?|later|announced|None|null|undefined|TBA|PC players)(?![\w.])', re.I)


def _known_dates(slugs, today):
    ds = set()
    for t in TITLES:
        if slugs and t['slug'] not in slugs:
            continue
        r = t.get('release') or {}
        for k in ('date', 'first_anywhere'):
            if pdate(r.get(k)): ds.add(pdate(r[k]))
        th = (t.get('intel') or {}).get('threat') or {}
        for k in ('whispers_from', 'leaking_from', 'everyone_knows_from', 'all_clear'):
            if pdate(th.get(k)): ds.add(pdate(th[k]))
        for x in (t.get('intel') or {}).get('facts') or []:
            if pdate(x.get('date')): ds.add(pdate(x['date']))
    ep = R / 'data/episodes.json'
    if ep.exists():
        for v in (json.loads(ep.read_text(encoding='utf-8')).get('titles') or {}).values():
            for k in ('next', 'last', 'airing', 'date'):
                x = v.get(k) if isinstance(v, dict) else None
                d = pdate((x or {}).get('date') if isinstance(x, dict) else x)
                if d: ds.add(d)
    return ds


def guard(key, text, today):
    """Список проблем поста (пусто = можно постить)."""
    if text.startswith(POLL):
        text = ' '.join([json.loads(text[len(POLL):])['question']] + json.loads(text[len(POLL):])['options'])
    body = text.rsplit('\n\n', 1)[0] if text.rstrip().split('\n')[-1].startswith('http') else text
    names = {w.lower() for t in TITLES for n in t['names'].values() for w in re.findall(r"[A-Za-z][\w'’\-]*", n)}
    out = []
    if re.search(r'\(\s*\)|«\s*»|„\s*”|\{|\}|\bNone\b|: ·|· ·', body):
        out.append('пустое место в шаблоне')
    for m in _EN_WORDS.finditer(body):
        if m.group(1).lower() not in names:
            out.append(f'английское слово «{m.group(1)}»'); break
    nb = body   # 03.12: город внутри названия тайтла (Tokyo Revengers) — не место
    for t in TITLES:
        for n in {t['names'].get(LANG), t['names'].get('en')} - {None}:
            nb = re.sub(re.escape(n), ' ', nb, flags=re.I)
    for pl, tr in PL.PLACES.items():
        if tr.get(LANG) != pl and re.search(r'(?<![\w-])' + re.escape(pl) + r'(?![\w-])', nb):
            out.append(f"{T['guard_place']}: «{pl}»"); break
    sl = slugs_of(key)
    known = _known_dates(sl, today) if sl else _known_dates(set(), today)
    for d, mon in re.findall(r'(?<!\d)(\d{1,2}) (' + '|'.join(MON) + r')', body):
        cands = {dt.date(today.year + k, _MI[mon], int(d)) for k in (-1, 0, 1) if int(d) <= 31 and _ok_day(today.year + k, _MI[mon], int(d))}
        if sl and not (cands & known):
            out.append(f'дата «{d} {mon}» не из данных тайтла ({",".join(sorted(sl))})'); break
    m = re.search(T['guard_till_re'].format(mon='|'.join(MON)), body)
    if m:
        d = dt.date(today.year, _MI[m.group(2)], int(m.group(1)))
        if d < today - dt.timedelta(days=200): d = dt.date(today.year + 1, d.month, d.day)
        if d < today: out.append(f"{T['guard_till_msg']} {d}")
    for t in TITLES:
        if t['slug'] in sl:
            th = (t.get('intel') or {}).get('threat') or {}
            for x in (t.get('intel') or {}).get('facts') or []:
                if x.get('type') == 'release_country' and not (x.get('place') or '').strip() and x.get('date') and dstr(x['date']) in body and pdate(x['date']) != pdate((t.get('release') or {}).get('date')):
                    out.append(f'выход без страны {x["date"]} ({(x.get("note") or "")[:40]})'); break
    return out


def _ok_day(y, m, d):
    try:
        dt.date(y, m, d); return True
    except ValueError:
        return False


def guarded(cand, today, log):
    ok = []
    for p in cand:
        bad = guard(p[1], p[2], today)
        if bad:
            log.append(f"{p[1]}: {'; '.join(bad)}")
        else:
            ok.append(p)
    return ok


def pick_for_slot(cand, done, today, slot):
    """Один пост на слот: срочное → по расписанию дня → запасное. Тайтл и рубрика не чаще раза в день; вытесненная рубрика переносится на следующий слот."""
    tday = [k for k, v in done.items() if v == today.isoformat() and not k.startswith('slot|')]
    used_s = set().union(*(slugs_of(k) for k in tday)) if tday else set()
    used_r = [rub(k) for k in tday]
    def ok(p):
        r = rub(p[1])
        if p[1] in done or used_r.count(r) >= 1:   # каждая рубрика раз в день, чтобы 3 поста не были похожи
            return False
        if slugs_of(p[1]) & used_s and not (r in ('week', 'big', 'big0') and all(rub(k) == 'event' for k in tday if slugs_of(k) & slugs_of(p[1]))):
            return False   # главный пост о тайтле можно и после новости о нём, остальное — один тайтл в день
        return not (r == 'big0' and slot != 0 and any(rub(k) == 'big0' for k in tday))
    wd = today.weekday()
    later = {g for sl in range(slot + 1, 3) for g in SCHED[wd][sl]} if slot != 1 else set()   # запасное не забирает то, что стоит позже (кроме главного слота: он важнее)
    urgent = URGENT[slot]
    missed = [g for sl in range(slot) for g in SCHED[wd][sl] if g not in used_r]   # рубрику утра вытеснила срочная новость — переносим
    main = SCHED[wd][slot] + missed if slot == 1 else missed + SCHED[wd][slot]   # главный слот держит своё, перенос после
    order = urgent + main + [g for g in FALLBACK if g not in later] + [g for g in FALLBACK if g in later]   # 06.12: пустой слот хуже, чем рубрика, взятая раньше срока
    for n, g in enumerate(order):
        urg_event = g == 'event' and n < len(urgent)   # срочная новость — только если событие сегодня; остальные ждут своего слота
        got = sorted((p for p in cand if rub(p[1]) == g and ok(p) and (not urg_event or p[1].split('|')[2] == today.isoformat())), key=lambda p: p[0])
        if got:
            return got[0]
    if not tday and slot >= 1:   # хотя бы один пост в день
        t = [p for p in cand if rub(p[1]) == 'tip' and ok(p)]
        return t[0] if t else None
    # 06.12, Антон «выходные полные»: слот не пустует — второй совет за день (другой, не повтор)
    if tday:   # другой тайтл в запасной рубрике, даже если рубрика сегодня уже была
        t = sorted((p for p in cand if rub(p[1]) in ('level', 'rise', 'new') and p[1] not in done and not (slugs_of(p[1]) & used_s)), key=lambda p: p[0])
        if t:
            return t[0]
    if tday and [rub(k) for k in tday].count('tip') < 2:   # максимум 2 совета в день
        t = [p for p in cand if rub(p[1]) == 'tip' and p[1] not in done]
        return t[0] if t else None
    return None


def report_guard(glog):
    """Что сторож не пустил: в лог и в out/channel-guard.txt (workflow шлёт Антону). Одно сообщение на запуск."""
    if not glog:
        return
    for g in glog: print('СТОРОЖ не пустил:', g)
    (R / 'out').mkdir(exist_ok=True)
    (R / T['guard_file']).write_text(T['guard_head'] + '\n'.join(glog[:5]), encoding='utf-8')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--date'); ap.add_argument('--max', type=int, default=1); ap.add_argument('--send', action='store_true')
    ap.add_argument('--slot', type=int, choices=(0, 1, 2), help='0 = утро, 1 = день, 2 = вечер (по умолчанию по часу в часовом поясе канала)')
    ap.add_argument('--plan', type=int, default=0, help='показать расписание на N дней вперёд (ничего не отправляет)')
    ap.add_argument('--only', default='', help='ручной запуск: рубрики через запятую: event,credits,level,big,big0,new,episodes,danger,soon,soonnext,poll,week,rise,tip')
    a = ap.parse_args()
    now = dt.datetime.now(TZ)
    today = dt.date.fromisoformat(a.date) if a.date else now.date()   # день по часовому поясу канала (uk: Киев, pl: Варшава), а не по UTC сервера
    slot = a.slot if a.slot is not None else (0 if now.hour < 12 else 1 if now.hour < 18 else 2)
    done = json.loads(POSTED_F.read_text(encoding='utf-8') or '{}') if POSTED_F.exists() else {}
    global TITLES
    TITLES = load()
    if a.plan:   # проверка расписания: N дней × 3 слота с воображаемой памятью
        sim = dict(done)
        for i in range(a.plan):
            d = today + dt.timedelta(days=i)
            glog = []
            base = guarded(posts_for(TITLES, d), d, glog)
            for g in glog: print(f'  сторож {d}: {g}')
            row = []
            for sl in range(3):
                cand = base + guarded([tip(d, sim)], d, [])   # совет выбирается с учётом уже вышедших сегодня (как в настоящем запуске)
                p = pick_for_slot(cand, sim, d, sl)
                if p:
                    sim[p[1]] = d.isoformat()
                    img = ' [картинка]' if CARDS_OK(p[1], sl, sim, d) and card_for(p[1], TITLES, d) else ''
                    row.append(f"{('09','15','20')[sl]}: {p[1]}{img}")
                else:
                    row.append(f"{('09','15','20')[sl]}: —")
            print(f"{d} {T['wd'][d.weekday()]}\n  " + '\n  '.join(row))
        return
    if a.only:   # ручной запуск: только нужные рубрики, без расписания
        want = set(a.only.split(','))
        glog = []
        fresh = [p for p in guarded(posts_for(TITLES, today) + [tip(today, done)], today, glog) if rub(p[1]) in want and p[1] not in done][:a.max]
        report_guard(glog)
    else:
        if f'slot|{today.isoformat()}|{slot}' in done:
            print('этот слот уже был (догонялка не постит второй раз)'); return
        glog = []
        p = pick_for_slot(guarded(posts_for(TITLES, today) + [tip(today, done)], today, glog), done, today, slot)
        fresh = [p] if p else []
        report_guard(glog)
    if not fresh:
        print('в этот слот писать нечего, пропускаю (воды не льём)'); return
    # 02.12.2026, Антон: ссылку чередуем — каждый второй пост без неё, если текст полезен и без перехода
    # (советы-инструкции и новые тайтлы — всегда со ссылкой; текст, который отсылает «тут», — тоже).
    def nolink(key, text):
        body, _, url = text.rpartition('\n\n')
        if len(done) % 2 == 0 or not url.startswith('http') or key.split('|')[0] in ('tip', 'new', 'danger', 'soon') or body.rstrip().endswith(T['here']):
            return text
        return body
    fresh = [(p, k, nolink(k, t)) for p, k, t in fresh]
    for _, key, text in fresh:
        if text.startswith(POLL):
            q = json.loads(text[len(POLL):])
            text = '📊 ' + q['question'] + '\n' + '\n'.join('  ○ ' + o for o in q['options'])
        print(f'--- {key}' + (f"  [картинка: {card_for(key, TITLES, today)['style']}]" if CARDS_OK(key, slot, done, today) and card_for(key, TITLES, today) else '') + f'\n{text}\n')
    if not a.send:
        return
    tok, chat = os.environ.get('TELEGRAM_BOT_TOKEN'), os.environ.get('TELEGRAM_CHANNEL_ID')
    if not tok or not chat:
        print('нет TELEGRAM_BOT_TOKEN или TELEGRAM_CHANNEL_ID, ничего не отправил'); sys.exit(1)
    for _, key, text in fresh:
        if text.startswith(POLL):
            q = json.loads(text[len(POLL):])
            req = urllib.request.Request(f'https://api.telegram.org/bot{tok}/sendPoll', data=json.dumps({'chat_id': chat, 'question': q['question'], 'options': [{'text': o} for o in q['options']], 'is_anonymous': True}).encode(), headers={'content-type': 'application/json'})
        elif CARDS and CARDS_OK(key, slot if not a.only else 1, done, today) and (spec := card_for(key, TITLES, today)) and len(tg_html(text)) <= 1024:
            import importlib.util
            m = importlib.util.spec_from_file_location('card', R / 'tools/channel-card.py'); card = importlib.util.module_from_spec(m); m.loader.exec_module(card)
            req = send_photo(tok, chat, card.card_png(spec, R / 'out' / 'channel-card.png'), tg_html(text))
        else:
            req = urllib.request.Request(f'https://api.telegram.org/bot{tok}/sendMessage', data=json.dumps({'chat_id': chat, 'text': tg_html(text), 'parse_mode': 'HTML', 'link_preview_options': {'is_disabled': True}}).encode(), headers={'content-type': 'application/json'})
        try:
            r = json.load(urllib.request.urlopen(req, timeout=30))
        except urllib.error.HTTPError as e:   # 01.12: бот не админ, канал переименован и т.п. — падаем громко, сторож скажет Антону
            r = {'ok': False, 'description': e.read().decode('utf-8', 'replace')[:200]}
        if not r.get('ok'):
            POSTED_F.write_text(json.dumps(done, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
            print(f"Telegram не принял пост {key}: {r.get('description')}"); sys.exit(1)
        done[key] = today.isoformat()   # ok
        if not a.only:
            done[f'slot|{today.isoformat()}|{slot}'] = today.isoformat()
    POSTED_F.write_text(json.dumps(done, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
