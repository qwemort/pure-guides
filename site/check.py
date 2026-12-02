#!/usr/bin/env python3
"""Робот-контролёр нового сайта (шаг 7): проверяет готовый dist/ до выкладки. Правила Фазы 1 из плана (R01–R15), R17 — шаблоны страниц (site/pagespec.py).
BLOCK = выкладка запрещена (выход 1). WARN = записать и разобрать, но не блокирует.
Запуск: python3 site/check.py            (после site/build.py)
        python3 site/check.py --write    (обновить site/state/manifest.json — список адресов и отпечатков страниц)
"""
import hashlib, json, re, sys
from html.parser import HTMLParser
from pathlib import Path

R = Path(__file__).resolve().parent.parent
DIST = R / 'dist'
STATE = R / 'site/state/manifest.json'
C = json.loads((R / 'site/config.json').read_text(encoding='utf-8'))
BASE = C['base']
LANGP = re.compile(r'^/(' + '|'.join(sorted({l.lower() for l in C['wave0'] + C['gta_only']} - {'en'})) + r')/')
BAD_TEXT = ['{{', '}}', 'undefined', 'NaN', 'Lorem ipsum', 'Certainly!', 'As an AI', 'None</', '>None<']
blocks, warns = [], []
B = lambda r, m: blocks.append(f'{r} {m}')
W = lambda r, m: warns.append(f'{r} {m}')


class Doc(HTMLParser):
    def __init__(s):
        super().__init__(); s.links, s.alts, s.canon, s.h1, s.title, s.text, s.ld, s.meta_robots = [], {}, None, '', '', [], [], ''
        s._in = None; s._main = 0; s.main_text = []
    def handle_starttag(s, tag, a):
        a = dict(a)
        if tag == 'a' and a.get('href'): s.links.append(a['href'])
        if tag == 'link' and a.get('rel') == 'canonical': s.canon = a.get('href')
        if tag == 'link' and a.get('rel') == 'alternate' and a.get('hreflang'): s.alts[a['hreflang']] = a.get('href')
        if tag == 'meta' and a.get('name') == 'robots': s.meta_robots = a.get('content', '')
        if tag in ('h1', 'title'): s._in = tag
        if tag == 'script': s._in = 'ld' if a.get('type') == 'application/ld+json' else 'script'
        if tag == 'main': s._main += 1
    def handle_endtag(s, tag):
        if tag in ('h1', 'title', 'script'): s._in = None
        if tag == 'main': s._main -= 1
    def handle_data(s, d):
        if s._in == 'h1': s.h1 += d
        elif s._in == 'title': s.title += d
        elif s._in == 'ld': s.ld.append(d)
        if s._main and s._in not in ('ld', 'script'): s.main_text.append(d)


def url_of(f):
    rel = f.relative_to(DIST).as_posix()
    return '/' + (rel[:-len('index.html')] if rel.endswith('index.html') else rel)


def main():
    if not DIST.exists():
        sys.exit('нет dist/: сначала python3 site/build.py')
    pages = {}
    for f in sorted(DIST.rglob('*.html')):
        raw = f.read_text(encoding='utf-8')
        d = Doc(); d.feed(raw)
        pages[url_of(f)] = (f, raw, d)
    exists = lambda u: u in pages or (DIST / u.lstrip('/')).is_file()
    titles = [json.loads(p.read_text(encoding='utf-8')) for p in sorted((R / 'data/titles').glob('*.json'))]
    # R17: шаблон страницы по типу (игры/фильмы/сериалы/аниме) на всех языках — site/pagespec.py (01.12.2026)
    sys.path.insert(0, str(R / 'site'))
    import pagespec, forecast
    from build import title_langs
    for t in titles: forecast.level_now(t)
    pagespec.check(pages, titles, C['wave0'], title_langs, B)
    import factcheck; factcheck.check(titles, B); factcheck.check_run(titles, B, W)   # R18, R19: факты разведки на здравый смысл
    tmap = {f"/{t['media']}/{t['slug']}/": t for t in titles}
    vocab = json.loads((R / 'data/vocab.json').read_text(encoding='utf-8'))['vocab']

    # R02 размер
    for f in DIST.rglob('*'):
        if f.is_file() and f.suffix == '.html' and f.stat().st_size > 1_500_000: B('R02', f'{f} больше 1,5 МБ')
        if f.is_file() and f.suffix in ('.png', '.jpg', '.jpeg', '.webp') and f.stat().st_size > 1_000_000: B('R02', f'{f} картинка больше 1 МБ')

    seen = {}
    inbound = {u: 0 for u in pages}
    for u, (f, raw, d) in pages.items():
        lang = re.search(r'<html lang="([^"]+)"', raw).group(1)
        main_txt = re.sub(r'\s+', ' ', ' '.join(d.main_text)).strip()
        # R03 утечки шаблонов (только видимый текст и заголовки)
        for bad in BAD_TEXT:
            if bad in main_txt or bad in d.title or bad in d.h1: B('R03', f'{u}: «{bad}» в тексте')
        # R14 случайный noindex
        key0 = LANGP.sub('/', u)
        if 'noindex' in d.meta_robots and key0 not in tmap and u not in ('/bye/', '/badge/'): B('R14', f'{u}: noindex в HTML')   # /bye/ (после удаления расширения) и /badge/ (плашка для OBS) закрыты нарочно
        # R11 canonical
        if d.canon != BASE + u: B('R11', f'{u}: canonical {d.canon}')
        # R11 hreflang в обе стороны
        if d.alts:
            if 'x-default' not in d.alts: B('R11', f'{u}: нет x-default')
            for code, href in d.alts.items():
                v = href.replace(BASE, '')
                if v not in pages: B('R11', f'{u}: hreflang {code} → нет страницы {v}'); continue
                if code != 'x-default' and pages[v][2].alts.get(lang) != BASE + u: B('R11', f'{u}: {v} не ссылается обратно ({lang})')
        # R12 битые внутренние ссылки + входящие
        for h in d.links:
            if h.startswith('/'):
                h0 = h.split('#')[0].split('?')[0]
                if not exists(h0): B('R12', f'{u}: битая ссылка {h0}')
                elif h0 in inbound and h0 != u: inbound[h0] += 1
        # R13 мусорные адреса
        if re.search(r'/tag/|/search', u): B('R13', f'{u}: запрещённый адрес')
        # R06 уникальность внутри языка
        for kind, val in (('title', d.title.strip()), ('h1', d.h1.strip()), ('первые 120', main_txt[:120])):
            key = (lang, kind, val)
            if val and key in seen: B('R06', f'{u}: одинаковый {kind} с {seen[key]}')
            seen[key] = u
        # R08 JSON-LD
        for blob in d.ld:
            try:
                j = json.loads(blob)
            except Exception as e:
                B('R08', f'{u}: JSON-LD не читается ({e})'); continue
            for node in j.get('@graph', [j]):
                if node.get('@type') == 'WebPage' and node.get('url') != BASE + u: B('R08', f'{u}: WebPage.url {node.get("url")}')
        # страницы тайтлов
        key = LANGP.sub('/', u)
        t = tmap.get(key)
        if t:
            lg = {'pt-br': 'pt-BR'}.get(lang.lower(), lang) if lang != 'pt-BR' else lang
            # R01 главное в сыром HTML
            bluf = re.search(r'class="t-lead ms-bluf">(.*?)</p>', raw, re.S)
            nw = len(re.sub(r'<[^>]+>', ' ', bluf.group(1)).split()) if bluf else 0
            if nw < 35: (B if lang == 'en' else W)('R01', f'{u}: сводка {nw} слов (<35)')
            if 'class="ms-dates"' not in raw: B('R01', f'{u}: нет таблицы дат')
            if raw.count('class="chip') < 12: B('R01', f'{u}: слов в HTML меньше 12')
            # R04 порог данных: без своего текста страница обязана быть noindex; слов не меньше 12
            w = t['words'].get(lg, {})
            nwords = len(w.get('basic', [])) + len(w.get('balanced', [])) + len(vocab.get(lg, []))
            thin = not t['texts'].get('en', {}).get('lead')
            if thin and 'noindex' not in d.meta_robots: B('R04', f'{u}: только шаблонный текст, а страница открыта для индекса')
            if not thin and 'noindex' in d.meta_robots: B('R04', f'{u}: свой текст есть, но стоит noindex')
            if thin: W('R04', f'{key}: закрыт от индекса, пока нет своего текста')
            if nwords < 12: B('R04', f'{u}: слов {nwords} (<12)')
            # R16 честность про расширение (28.11): у тайтла, которого нет во встроенных списках, не писать «готовый список есть»
            ext = json.loads((R / 'data/extension-lists.json').read_text(encoding='utf-8'))['slugs'] if (R / 'data/extension-lists.json').exists() else None
            if ext is not None and t['slug'] not in ext and re.search(r'has a ready list for|есть готовый список для|ma gotową listę|tem uma lista pronta', raw):
                B('R16', f'{u}: пишет «готовый список есть», а в расширении его ещё нет')
            # R07 спойлеры в списках
            chips = ' | '.join(re.findall(r'class="chip[^"]*" type="button">([^<]+)<', raw)).lower()
            for bad in t.get('spoiler_blocklist', []):
                if bad.lower() in chips: B('R07', f'{u}: запрещённое слово «{bad}» в списке')
            if not t.get('spoiler_safe_verified'): W('R07', f'{key}: списки ещё не отмечены человеком как проверенные')
            # R08 паритет даты
            for blob in d.ld:
                for node in json.loads(blob).get('@graph', []):
                    if node.get('@type') in ('VideoGame', 'Movie', 'TVSeries') and node.get('datePublished') and node['datePublished'] != t['release'].get('date'):
                        B('R08', f'{u}: datePublished {node["datePublished"]} ≠ {t["release"].get("date")}')
    for u, n in inbound.items():
        if n == 0 and u != '/': W('R12', f'{u}: ни одной входящей ссылки')

    # R14 robots и sitemap
    robots = (DIST / 'robots.txt').read_text(encoding='utf-8')
    for bot in ('Googlebot', 'Bingbot', 'OAI-SearchBot', 'ClaudeBot', 'PerplexityBot'):
        if f'User-agent: {bot}\nAllow: /' not in robots: B('R14', f'robots.txt не пускает {bot}')
    if 'Disallow: /\n' in robots: B('R14', 'robots.txt закрывает сайт')
    sm_urls = set()
    for sm in DIST.glob('sitemap-*.xml'):
        locs = re.findall(r'<loc>([^<]+)</loc>', sm.read_text(encoding='utf-8'))
        if len(locs) > 45000: B('R14', f'{sm.name}: больше 45 000 адресов')
        for loc in locs:
            p = loc.replace(BASE, '')
            sm_urls.add(p)
            if '?' in p: B('R13', f'{sm.name}: адрес с параметрами {p}')
            if p not in pages: B('R14', f'{sm.name}: {p} нет в сборке')
    for u, (f, raw, d) in pages.items():
        if u not in sm_urls and 'noindex' not in d.meta_robots: B('R14', f'{u}: нет в sitemap')
        if u in sm_urls and 'noindex' in d.meta_robots: B('R14', f'{u}: noindex, но в sitemap')

    # R20 смысл (03.12.2026, после разбора Гемини: «нахуя нам сотни проверок, если такое проходит»). Блокирует выкладку.
    import html as _h
    for u, (f, raw, d) in pages.items():
        txt = _h.unescape(re.sub(r'<[^>]+>', ' ', raw))
        if re.search(r'\b(in|:)\s+(Global|Worldwide|World)\b', txt) and re.search(r'premiere|прем|premiera|estreia', txt, re.I):
            m = re.search(r'.{0,40}\b(in|:)\s+(Global|Worldwide|World)\b.{0,10}', txt)
            if m and re.search(r'premiere|прем|premiera|estreia', m.group(0), re.I): B('R20', f'{u}: «премьера в Global» — для всего мира своя фраза: «{m.group(0).strip()}»')
        if re.search(r'Spoiler index|GTA 6 guide|Mute lists</a>', raw) and re.search(r'<header', raw): B('R20', f'{u}: старая шапка/подвал сайта')
        for row in re.findall(r'<tr class="lv-[^"]+">.*?</tr>', raw, re.S):
            cells = re.findall(r'<td>(.*?)</td>', row, re.S)
            if len(cells) >= 4:
                ct = lambda c: re.sub(r'\s+', ' ', _h.unescape(re.sub(r'<[^>]+>', ' ', c))).strip()
                nxt, clr = ct(cells[2]), ct(cells[3])
                if re.match(r'^\S+ \d+ · \S+$', nxt) and nxt.split(' · ')[1] in ('out', 'вихід', 'выход', 'premiera', 'lançamento'):
                    B('R20', f'{u}: «следующая опасность» без страны: «{nxt}»')
                if 'PC' in clr or 'ПК' in clr:
                    if not re.search(r'Game|Игра|Гра|Gra|Jogo', ct(cells[0])): B('R20', f'{u}: подпись про ПК у не-игры: «{ct(cells[0])[:40]}»')
        if 'class="cv-bar">' in raw and re.search(r'class="cv-bar">[^<]+<', raw): B('R20', f'{u}: надпись обложки попала в текст страницы (описание в поиске)')
    # следующая опасность позже «всё чисто» — по данным, на всех тайтлах
    for t in titles:
        th = (t.get('intel') or {}).get('threat') or {}
        for x in (t.get('intel') or {}).get('facts', []):
            if x['type'] == 'release_country' and x.get('date') and not (x.get('place') or '').strip():
                W('R20w', f"{t['slug']}: выход {x['date']} без страны/платформы ({(x.get('note') or '')[:50]}) — на сайте не показывается")
        if not t['release'].get('date') and not (t.get('run') or {}).get('state') and t['media'] in ('tv', 'anime'):
            W('R20w', f"{t['slug']}: нет даты и нет «идёт/закончился» — в каталоге будет «даты нет»")

    # R21 одна правда о дате (03.12.2026, контроль №2): у тайтла везде (каталоги, календарь, главная) та же главная дата, что на его странице.
    #     Самый ранний показ в мире можно показать только с подписью («раньше всех»), не вместо главной даты.
    import datetime as _dt
    today = _dt.date.today()
    href_t = {}
    for t in titles:
        for lg in C['wave0']:
            href_t[('' if lg == 'en' else '/' + lg.lower()) + f"/{t['media']}/{t['slug']}/"] = t
    day = lambda iso: int(iso[8:10])
    pats = [(r'<a class="cv [^"]*ms-card" href="([^"]+)"><span class="cv-tag"><i[^>]*></i>([^<]+)</span>', 'каталог'),
            (r'<span class="ms-st[^"]*">([^<]+)</span></span><a href="([^"]+)">', 'календарь'),
            (r'<tr class="lv-[^"]+"><td><a href="([^"]+)"><b>[^<]*</b></a><span class="muted">([^<]+)</span>', 'главная')]
    for u, (f, raw, d) in pages.items():
        for rx, where in pats:
            for m in re.finditer(rx, raw):
                a, b = m.group(1), m.group(2)
                href, shown = (b, a) if where == 'календарь' else (a, b)
                t = href_t.get(href)
                if not t or not t['release'].get('date'): continue
                nums = [int(x) for x in re.findall(r'\b(\d{1,2})\b', shown)]
                if nums and day(t['release']['date']) not in nums:
                    B('R21', f"{u} ({where}): у «{t['names']['en']}» дата «{shown.strip()}», а на его странице {t['release']['date']}")
    # R22 порядок времени (03.12.2026, контроль №3): даты угрозы идут по порядку, статус не противоречит сегодняшнему дню,
    #     «Скоро выйдет» — только будущее, «Уже вышло» — только прошедшее.
    for t in titles:
        th = (t.get('intel') or {}).get('threat') or {}
        rel = t['release'].get('date')
        seq = [(k, th.get(k)) for k in ('whispers_from', 'leaking_from', 'everyone_knows_from', 'all_clear') if th.get(k)]
        for (k1, d1), (k2, d2) in zip(seq, seq[1:]):
            if d1 > d2: B('R22', f"{t['slug']}: {k1} {d1} позже {k2} {d2}")
        if rel and th.get('all_clear') and th['all_clear'] < rel: B('R22', f"{t['slug']}: «всё чисто» {th['all_clear']} раньше выхода {rel}")
        lv = th.get('level')
        if rel and lv == 'everyone_knows' and rel > today.isoformat() and (t['release'].get('first_anywhere') or rel) > today.isoformat():
            B('R22', f"{t['slug']}: «все знают», а выход только {rel}")
        if rel and lv == 'quiet' and rel <= today.isoformat() and th.get('all_clear', '9') > today.isoformat():
            B('R22', f"{t['slug']}: «тихо», а уже вышел {rel}")
        run = (t.get('run') or {}).get('state')
        if run == 'ended' and lv in ('whispers', 'leaking') and not (rel and rel >= today.isoformat()):
            W('R22w', f"{t['slug']}: закончился, но уровень «{lv}» — проверить разведку")
    for u, (f, raw, d) in pages.items():
        kind = 'up' if re.search(r'/upcoming/$', u) else 'out' if re.search(r'/out-now/$', u) else None
        if not kind: continue
        for href in re.findall(r'<a class="cv [^"]*ms-card" href="([^"]+)"', raw):
            t = href_t.get(href); rel = t and t['release'].get('date')
            if not rel: continue
            if kind == 'up' and rel < today.isoformat(): B('R22', f"{u}: «{t['names']['en']}» уже вышел ({rel}), а стоит в «Скоро выйдет»")
            if kind == 'out' and rel >= today.isoformat(): B('R22', f"{u}: «{t['names']['en']}» выходит {rel}, а стоит в «Уже вышло»")

    # R09 + R15: сравнение с прошлой сборкой
    redirects = {l.split()[0] for l in (DIST / '_redirects').read_text(encoding='utf-8').splitlines() if l and not l.startswith('#')}
    now = {u: {'h': hashlib.sha256(re.sub(r'\s+', ' ', ' '.join(d.main_text)).encode()).hexdigest()[:16],
               'm': (re.search(r'"dateModified": "([^"]+)"', raw) or [None, None])[1]} for u, (f, raw, d) in pages.items()}
    if STATE.exists():
        old = json.loads(STATE.read_text(encoding='utf-8'))['pages']
        for u, o in old.items():
            if u not in now and u not in redirects: B('R15', f'{u} пропал без 301')
            elif u in now and o['m'] and now[u]['m'] and now[u]['m'] != o['m'] and now[u]['h'] == o['h']:
                B('R09', f'{u}: дата обновления сменилась, а текст нет')
    if '--write' in sys.argv:
        STATE.parent.mkdir(parents=True, exist_ok=True)
        STATE.write_text(json.dumps({'_note': 'Отпечаток прошлой сборки для R09/R15. Обновляет site/check.py --write.', 'pages': now}, ensure_ascii=False, indent=0) + '\n', encoding='utf-8')

    for x in blocks[:60]: print('✗', x)
    wr = {}
    for x in warns: wr.setdefault(x.split()[0], []).append(x)
    for r, xs in wr.items(): print(f'! {r}: {len(xs)} предупр., например: {xs[0]}')
    print(f'\nСтраниц: {len(pages)}, правил 301: {len(redirects)}, блокирующих ошибок: {len(blocks)}, предупреждений: {len(warns)}')
    return 1 if blocks else 0


if __name__ == '__main__':
    sys.exit(main())
