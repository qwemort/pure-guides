#!/usr/bin/env python3
"""Посты для украинского Telegram-канала (Антон 01.12.2026: «бот сам ебашит по 2-3 полезных поста в день, я писать не хочу»).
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

BASE = 'https://mutespoilers.com/uk'
MON = ['січня','лютого','березня','квітня','травня','червня','липня','серпня','вересня','жовтня','листопада','грудня']
# простыми словами для обычных людей (Антон 01.12: «знають усі» непонятно)
LV = {'quiet': 'спойлерів майже немає', 'whispers': 'спойлери поки трапляються рідко', 'leaking': 'спойлери вже ходять у коментарях і відео', 'everyone_knows': 'спойлери вже скрізь: у відео, коментарях і постах'}
H = json.loads((R / 'i18n/ms-hubs.json').read_text(encoding='utf-8'))['strings']['uk']['home']
KINDS, PLACES = H['feed_t'], H['feed_pl']
# что это значит для человека (одна фраза на тип события)
MEANS = {
    'review_embargo': 'частина критиків може розказати сюжет, а потім це піде по тіктоку, ютубу і коментарях',
    'early_screening': 'хто подивиться першим, одразу напише про це в мережі, і не завжди без спойлерів',
    'world_premiere': 'після неї в мережі одразу з’являться кадри й реакції гостей, не завжди без спойлерів',
    'leak': 'дещо вже витекло в мережу',
    'merch_leak': 'через мерч у мережу вже потрапило те, чого ще не показували',
}
HEADS = {
    'review_embargo': '{d} виходять рецензії на «{n}»',
    'early_screening': '{d} ранній показ «{n}»{p}',
    'world_premiere': '{d} світова прем’єра «{n}»{p}',
    'leak': 'про «{n}» уже дещо витекло',
    'merch_leak': 'про «{n}» уже дещо витекло через мерч',
}
# 02.12.2026, Антон: люди не понимают «заглушити слова». Говорим результатом и даём шаги прямо в посте.
DOS = [
    'Щоб тікток не підсовував такі відео: профіль → меню → «Налаштування та приватність» → «Налаштування контенту» → «Фільтр ключових слів» → «Додати» → впиши «{n}»',
    'Щоб інста не показувала такі рілси й пости: профіль → меню → «Налаштування контенту» → «Певні слова та фрази» → впиши «{n}»',
    'Щоб у X не вилазили такі пости: «Сповіщення» → шестірня → «Ігноровані» → «Ігноровані слова» → плюс → впиши «{n}»',
]
def DO(t):
    w = ((t.get('words') or {}).get('uk') or {}).get('basic') or [name(t).lower()]
    return DOS[sum(map(ord, t['slug'])) % 3].format(n=w[0])
LINK = ''
# Картинки к крупным постам (tools/channel-card.py) — включаются переменной CHANNEL_CARDS=1 (после «да» Антона по виду)
CARDS = os.environ.get('CHANNEL_CARDS') == '1'
TITLES = []
POSTED_F = R / 'data/channel-posted.json'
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
        if (t.get('run') or {}).get('state') == 'ended' or 'uk' not in (t.get('texts') or {}):
            continue
        out.append(t)
    return out


def name(t):
    return t['names'].get('uk') or t['names']['en']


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
    return fx(head) + "\n\n" + fx(p1) + "\n\n" + fx(p2) + "\n\n" + url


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
            pl = PLACES.get(pl, pl) if pl and '.' not in pl and x['type'] in ('early_screening', 'world_premiere') else ''
            head = HEADS[x['type']].format(d=dstr(x['date']), n=name(t), p=f' ({pl})' if pl else '')
            lv, ac = level(t, today)
            now = f". до {dstr(ac)} краще не сидіти в соцмережах" if lv else ''
            P.append((1, f"{t['slug']}|{x['type']}|{x['date']}|{x.get('place') or ''}", post(head, MEANS[x['type']] + now, DO(t), link(t))))
    # C. сцена после титров (фильм вышел за последнюю неделю, ответ подтверждён)
    for t in titles:
        c = (t.get('intel') or {}).get('credits')
        rd = (t.get('release') or {}).get('date')
        if t['media'] != 'movies' or not c or c.get('status') != 'confirmed' or not pdate(rd) or not 0 <= (today - pdate(rd)).days <= 7:
            continue
        ans = 'сцен після титрів немає, можна йти, щойно почнуться титри' if not c.get('mid') and not c.get('post') else \
            ('є сцена посеред титрів' if c.get('mid') and not c.get('post') else
             'є сцена після титрів, посидь до кінця' if c.get('post') and not c.get('mid') else 'є сцена посеред титрів і ще одна після них, посидь до кінця')
        P.append((2, f"{t['slug']}|credits", post(f"Чи є сцена після титрів у «{name(t)}»?", ans, 'Перевірено за кількома джерелами. Що саме в сцені, не розповідаємо. Спойлерів тут немає.', link(t))))
    # L. шум вокруг тайтла вырос (02.12, Антон: «когда что-то большое — по уровню шума можно больше постов»):
    #    в день перехода тихо → шепчутся → утекает → все знают — пост о том, что изменилось
    LVH = {'whispers': ('Про «{n}» почали шепотітися', 'Поки це поодинокі пости й чутки, але чим ближче вихід, тим більше'),
           'leaking': ('Про «{n}» уже спойлерять', 'Почалось: у тіктоку, рілсах і коментарях з’являються подробиці'),
           'everyone_knows': ('«{n}»: спойлери тепер усюди', 'Тепер про це пишуть навіть у назвах відео й на обкладинках рілсів')}
    for t in titles:
        th = (t.get('intel') or {}).get('threat') or {}
        for lv, fk in (('everyone_knows', 'everyone_knows_from'), ('leaking', 'leaking_from'), ('whispers', 'whispers_from')):
            if th.get(fk) == today.isoformat() and not any(p[1].startswith(t['slug'] + '|') for p in P):   # уже есть пост о событии этого тайтла сегодня
                h, p = LVH[lv]
                wh = ((t.get('texts') or {}).get('uk') or {}).get('why_h') or ''
                risk = f" Головне, що спойлерять: {wh[0].lower() + wh[1:]}." if wh else ''
                ac = th.get('all_clear')
                till = f" Спокійно стане приблизно з {dstr(ac)}" if ac else ''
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
            ev = sorted(((pdate(x['date']), x) for x in (t.get('intel') or {}).get('facts') or [] if x.get('type') in KINDS and pdate(x.get('date')) and today <= pdate(x['date']) <= rd), key=lambda p: p[0])
            seen, rows = set(), []
            for d, x in ev:
                k = (d, x['type'])
                if k in seen or d == rd:   # в день выхода — только строка «вихід»
                    continue
                seen.add(k)
                pl = x.get('place') or ''
                pl = PLACES.get(pl, pl) if pl and '.' not in pl and pl.lower() not in ('global', 'worldwide') and x['type'] in ('early_screening', 'world_premiere') else ''
                rows.append(f"{dstr(d.isoformat())}: {KINDS[x['type']].lower()}{f' ({pl})' if pl else ''}")
            rows.append(f"{dstr(rd.isoformat())}: вихід")
            tail = (('Спойлери вже трапляються в стрічках. ' if lk <= today.isoformat() else f"З {dstr(lk)} спойлери вже будуть у стрічках. ") if lk else '') + (f"Спокійно в соцмережах буде з {dstr(ac)}" if ac else '')
            P.append((1, f"big|{t['slug']}|T-10", post(f"До «{name(t)}» 10 днів. Коли полетять спойлери", '\n'.join(rows[:7]), tail or DO(t), link(t))))
        elif off in (1, -3):
            same.setdefault(off, []).append(t)
    for off, ts in same.items():
        t = ts[0]
        nm = ' і '.join(f'«{name(x)}»' for x in ts)
        many = len(ts) > 1
        if off == 1:
            c = (t.get('intel') or {}).get('credits') or {}
            cr = ('Сцени після титрів: ' + ('немає, можна йти' if not c.get('mid') and not c.get('post') else 'є, посидь до кінця')) if not many and c.get('status') == 'confirmed' else 'Чи є сцена після титрів, напишемо, щойно це буде точно відомо'
            P.append((1, f"big|{'+'.join(x['slug'] for x in ts)}|T-1", post(f"Завтра {nm}. Як не нарватись на спойлер",
                 'Прибери спойлери з тіктоку й інсти сьогодні, а не після перегляду: зранку стрічка вже буде в реакціях.\nНе відкривай коментарі під трейлерами й постами про ' + ('ці фільми' if many else 'фільм') + '.\nНе вбивай назву в пошук ютуба: підказки допишуть зайве раніше, ніж натиснеш Enter', cr, link(t) if not many else f'{BASE}/')))
        else:
            ac = min(((x.get('intel') or {}).get('threat') or {}).get('all_clear') or '9999' for x in ts)
            if ac == '9999':
                continue
            P.append((1, f"big|{'+'.join(x['slug'] for x in ts)}|T+3", post(f"{nm} вже 3 дні в прокаті", f"Тепер спойлери скрізь: у тіктоку, рілсах, коментарях і навіть у назвах відео. Так буде приблизно до {dstr(ac)}", 'Ще не дивився? Найбезпечніше зараз: не відкривати коменти й рілси про фільм. Як прибрати такі відео з тіктоку й інсти, тут', link(t) if not many else f'{BASE}/')))
    # N. новый тайтл на сайте (02.12, Антон: «о каждом новом крупный пост в тг»): опубликован за последние 7 дней
    MW = {'games': 'гра', 'movies': 'фільм', 'tv': 'серіал', 'anime': 'аніме'}
    for t in titles:
        pub = pdate(t.get('published'))
        if not pub or not 0 <= (today - pub).days <= 7:
            continue
        u = t['texts']['uk']
        lead = ' '.join(x for x in re.split(r'(?<=[.!?])\s+', u.get('lead') or '') if not re.search(r'заглуш|налаштуван', x, re.I))   # фразы-анонсы страницы («що заглушити, де саме…») в канале не к месту
        rd = pdate((t.get('release') or {}).get('date'))
        when = f"Виходить {dstr(rd.isoformat())}." if rd and rd >= today else (f"Вийшов {dstr(rd.isoformat())}." if rd else '')
        lv, ac = level(t, today)
        safe = f" Спокійно в соцмережах буде з {dstr(ac)}." if lv else ''
        ev = sorted((pdate(x['date']), x) for x in (t.get('intel') or {}).get('facts') or [] if x.get('type') in KINDS and pdate(x.get('date')) and pdate(x['date']) >= today)
        evl = '\n'.join(f"{dstr(d.isoformat())}: {KINDS[x['type']].lower()}" for d, x in ev[:3])
        p2 = (when + safe).strip() + (('\nКоли чекати спойлерів:\n' + evl) if evl else '')
        P.append((1, f"new|{t['slug']}", post(f"На сайті новий {MW.get(t['media'], 'тайтл')}: «{name(t)}»", lead, p2 + '\n\n' + DO(t), link(t))))
    # E. «сьогодні нові серії» (02.12, Антон): серии, которые выходят сегодня по Киеву (data/episodes.json, только номер и время)
    try:
        EP = json.loads((R / 'data/episodes.json').read_text(encoding='utf-8')).get('titles', {})
    except (OSError, ValueError):
        EP = {}
    kyiv = ZoneInfo('Europe/Kyiv')
    by = {t['slug']: t for t in titles}
    eps = []
    for slug, e in EP.items():
        if slug not in by or (e.get('total') or 0) <= 1:
            continue
        for num, ts in e.get('eps') or []:
            when = dt.datetime.fromtimestamp(ts, kyiv)
            if when.date() == today:
                eps.append((when, by[slug], num))
    if eps:
        eps.sort(key=lambda x: x[0])
        lines = '\n'.join(f"{name(t)}: {n} серія, о {w:%H:%M} за Києвом" for w, t, n in eps[:6])
        P.append((2, f'episodes|{today.isoformat()}', post('Сьогодні виходять нові серії', lines, 'Одразу після виходу в коментарях і тіктоку пишуть, що сталося. Дивишся пізніше, сьогодні краще туди не заходити', f'{BASE}/calendar/')))
    # B. «небезпечно цього тижня»
    hot = []
    for t in titles:
        lv, ac = level(t, today)
        if lv in ('whispers', 'leaking', 'everyone_knows'):
            hot.append((list(LV).index(lv), ac, t, lv))
    hot.sort(key=lambda h: (-h[0], h[1]))
    if hot:
        lines = '\n'.join(f"{name(t)}: до {dstr(ac)}" for _, ac, t, lv in hot[:3])
        P.append((3, f'danger|{today.isocalendar()[0]}-W{today.isocalendar()[1]:02d}', post('цього тижня найбільше спойлерять', lines, 'до цих дат у тіктоку, рілсах і коментарях повно спойлерів. як прибрати їх зі стрічки, по кожному окремо, тут', f'{BASE}/')))
    # D. що виходить найближчими днями
    soon = sorted(((pdate(t['release']['date']), t) for t in titles if pdate((t.get('release') or {}).get('date')) and 0 <= (pdate(t['release']['date']) - today).days <= 7), key=lambda x: x[0])
    if soon:
        lines = '\n'.join(f"{name(t)}, {dstr(d.isoformat())}" for d, t in soon[:5])
        P.append((4, f'soon|{today.isocalendar()[0]}-W{today.isocalendar()[1]:02d}', post('цього тижня виходить', lines, 'саме перед виходом спойлерів найбільше: скріншоти, реакції, обговорення. як прибрати їх зі стрічки, тут', f'{BASE}/calendar/')))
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
                P.append((3, f'poll|{wk[0]}-W{wk[1]:02d}', poll('Що дивишся або граєш цими вихідними?', pick[:6] + ['Щось інше'])))
        elif kind == 1:
            P.append((3, f'poll|{wk[0]}-W{wk[1]:02d}', poll('Де тебе спойлерили востаннє?', ['Тікток', 'Рілси та Instagram', 'YouTube: прев’ю й коментарі', 'Telegram-чати', 'Друзі або знайомі', 'Мене ще не спойлерили'])))
        else:
            P.append((3, f'poll|{wk[0]}-W{wk[1]:02d}', poll('Коли зазвичай дивишся новий фільм чи серію?', ['У перший же день', 'Протягом тижня', 'Через місяць і пізніше', 'Коли всі вже забудуть'])))
    return sorted(P, key=lambda p: p[0])


TIPH = {'x': 'Як прибрати спойлери зі стрічки X', 'tiktok': 'Як зробити, щоб тікток не показував спойлери', 'instagram': 'Як прибрати спойлери з рілсів і стрічки Instagram',
        'threads': 'Як прибрати спойлери з Threads', 'bluesky': 'Як прибрати спойлери з Bluesky', 'youtube': 'Як не впіймати спойлер на YouTube'}


def tip(today):
    """Запасной пост (минимум один пост в день, Антон 01.12): как убрать спойлеры из соцсети, шаги из гайдов сайта."""
    keys = list(GUIDES)
    k = keys[today.toordinal() % len(keys)]
    G = GUIDES[k]['uk']
    steps = '\n'.join(f'{i}. {x}' for i, x in enumerate(G['steps'][:5], 1))
    return (9, f'tip|{today.isoformat()}', post(TIPH.get(k, G['h1']), steps, 'так нову серію чи фільм не зіпсують чужі пости й коментарі, поки сам не подивишся', f'{BASE}/guides/{k}/'))


def card_for(key, titles, today):
    """Картинка внутри крупных постов (02.12, Антон: «с изюминкой, чтобы менялось, к посту»): вид по типу поста, данные — прогноз на сегодня.
    новый тайтл и «шепчутся» → погода; «утекает»/«знают все» и «3 дня в прокате» → лента с размытым спойлером; 10 дней и завтра → отсчёт."""
    by = {t['slug']: t for t in titles}
    k = key.split('|')
    t = by.get(k[1]) if len(k) > 1 else None
    if k[0] not in ('new', 'big', 'level') or not t:
        return None
    forecast.level_now(t, today)
    if k[0] == 'big':
        style = 'feed' if k[-1] == 'T+3' else 'count'
    elif k[0] == 'level':
        style = 'feed' if k[2] in ('leaking', 'everyone_knows') else 'weather'
    else:
        style = 'weather'
    if not ((t.get('intel') or {}).get('threat') or {}).get('all_clear'):
        return None   # без прогноза картинке нечего показать
    import importlib.util
    m = importlib.util.spec_from_file_location('channel_card', R / 'tools/channel-card.py'); card = importlib.util.module_from_spec(m); m.loader.exec_module(card)
    if style == 'count' and not card.spec_from_title(t, style, today, name(t))['release']:
        return None
    return card.spec_from_title(t, style, today, name(t))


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
    label = 'Покроково для всіх соцмереж' if '/guides/' in url else 'Що прибрати і до якої дати'
    return f'{html.escape(body)}\n\n<a href="{html.escape(url)}">{label} →</a>'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--date'); ap.add_argument('--max', type=int, default=3); ap.add_argument('--send', action='store_true'); ap.add_argument('--only', default='', help='рубрики через запятую: event,credits,level,big,new,episodes,danger,soon,poll,tip (ручной запуск)')
    a = ap.parse_args()
    today = dt.date.fromisoformat(a.date) if a.date else dt.datetime.now(ZoneInfo('Europe/Kyiv')).date()   # день по Киеву, а не по UTC сервера
    done = json.loads(POSTED_F.read_text(encoding='utf-8') or '{}') if POSTED_F.exists() else {}
    posted_today = any(v == today.isoformat() for v in done.values())
    global TITLES
    TITLES = load()
    cand = [p for p in posts_for(TITLES, today) if p[1] not in done]
    if a.only:   # ручной запуск: только нужные рубрики (tip можно и когда сегодня уже был пост)
        want = set(a.only.split(','))
        rub = lambda k: k.split('|')[0] if k.split('|')[0] in ('danger', 'soon', 'tip', 'episodes', 'new', 'big', 'level', 'poll') else ('credits' if k.endswith('|credits') else 'event')
        cand = [p for p in cand + ([tip(today)] if 'tip' in want else []) if rub(p[1]) in want and p[1] not in done]
    if not cand and not a.only and not posted_today and tip(today)[1] not in done:
        cand = [tip(today)]   # хотя бы один пост в день
    fresh = cand[:a.max]
    if not fresh:
        print('сегодня писать нечего, пропускаю (воды не льём)'); return
    # 02.12.2026, Антон: ссылку чередуем — каждый второй пост без неё, если текст полезен и без перехода
    # (советы-инструкции и новые тайтлы — всегда со ссылкой; текст, который отсылает «тут», — тоже).
    def nolink(key, text):
        body, _, url = text.rpartition('\n\n')
        if len(done) % 2 == 0 or not url.startswith('http') or key.split('|')[0] in ('tip', 'new', 'danger', 'soon') or body.rstrip().endswith('тут'):
            return text
        return body
    fresh = [(p, k, nolink(k, t)) for p, k, t in fresh]
    for _, key, text in fresh:
        if text.startswith(POLL):
            q = json.loads(text[len(POLL):])
            text = '📊 ' + q['question'] + '\n' + '\n'.join('  ○ ' + o for o in q['options'])
        print(f'--- {key}' + (f"  [картинка: {card_for(key, TITLES, today)['style']}]" if card_for(key, TITLES, today) else '') + f'\n{text}\n')
    if not a.send:
        return
    tok, chat = os.environ.get('TELEGRAM_BOT_TOKEN'), os.environ.get('TELEGRAM_CHANNEL_ID')
    if not tok or not chat:
        print('нет TELEGRAM_BOT_TOKEN или TELEGRAM_CHANNEL_ID, ничего не отправил'); sys.exit(1)
    for _, key, text in fresh:
        if text.startswith(POLL):
            q = json.loads(text[len(POLL):])
            req = urllib.request.Request(f'https://api.telegram.org/bot{tok}/sendPoll', data=json.dumps({'chat_id': chat, 'question': q['question'], 'options': [{'text': o} for o in q['options']], 'is_anonymous': True}).encode(), headers={'content-type': 'application/json'})
        elif CARDS and (spec := card_for(key, TITLES, today)) and len(tg_html(text)) <= 1024:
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
    POSTED_F.write_text(json.dumps(done, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')


main()
