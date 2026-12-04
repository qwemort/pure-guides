"""Проверки смысла сайта R20–R23 (03.12.2026, после разборов Гемини; Антон: «сделай ультракачественными»).
Вызывается из site/check.py (блокирует выкладку) и из tools/meaning-test.py (самопроверка на подставных страницах:
каждая ошибка обязана ловиться, иначе проверка «ослепла»).
  R20 смысл подписей (премьера в Global, старая шапка, выход без страны, ПК у не-игры, надпись обложки в тексте)
  R21 одна правда о дате (каталог/календарь/главная = дата страницы тайтла)
  R22 порядок времени (ступени угрозы, статус vs сегодня, «Скоро/Уже вышло»)
  R23 язык (на uk/ru/pl/pt-BR нет английских мест и заметок разведки; место без перевода — блок)
  R24 зрение проверок: если разметка поменялась и правило ничего не нашло там, где должно, — блок (иначе молча слепнет)."""
import datetime as _dt
import re


def check(pages, titles, wave0, B, W, today=None):
    today = today or _dt.date.today()
    seen = {'home_rows': 0, 'cards': 0, 'cal_rows': 0, 'zones_uk': 0, 'dates_read': 0}
    # R20 смысл (03.12.2026, после разбора Гемини: «нахуя нам сотни проверок, если такое проходит»). Блокирует выкладку.
    import html as _h
    for u, (f, raw, d) in pages.items():
        txt = _h.unescape(re.sub(r'<[^>]+>', ' ', raw))
        if re.search(r'\b(in|:)\s+(Global|Worldwide|World)\b', txt) and re.search(r'premiere|прем|premiera|estreia', txt, re.I):
            m = re.search(r'.{0,40}\b(in|:)\s+(Global|Worldwide|World)\b.{0,10}', txt)
            if m and re.search(r'premiere|прем|premiera|estreia', m.group(0), re.I): B('R20', f'{u}: «премьера в Global» — для всего мира своя фраза: «{m.group(0).strip()}»')
        if re.search(r'Spoiler index|GTA 6 guide|<header class="top">', raw) and re.search(r'<header', raw):   # 04.12: новая шапка 22 = class="top h22", в ней законно есть «Mute lists»
            B('R20', f'{u}: старая шапка/подвал сайта')
        for row in re.findall(r'<tr class="lv-[^"]+">.*?</tr>', raw, re.S):
            seen['home_rows'] += 1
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

    # R21 одна правда о дате (03.12.2026, контроль №2): у тайтла везде (каталоги, календарь, главная) та же главная дата, что на его странице.
    #     Самый ранний показ в мире можно показать только с подписью («раньше всех»), не вместо главной даты.
    href_t = {}
    for t in titles:
        for lg in wave0:
            href_t[('' if lg == 'en' else '/' + lg.lower()) + f"/{t['media']}/{t['slug']}/"] = t
    # Месяцы всех языков сайта (как их пишут шаблоны: title.{lang}.json и строки прогноза), без точек и регистра
    import json
    from pathlib import Path
    _R = Path(__file__).resolve().parent.parent
    _fc = json.loads((_R / 'i18n/ms-forecast.json').read_text(encoding='utf-8'))['strings']
    MON = {}
    for lg in wave0:
        p = _R / 'i18n' / f'title.{lg}.json'
        S = json.loads(p.read_text(encoding='utf-8')) if p.exists() else {}
        names = {}
        for lst in (S.get('months') or [], S.get('months_s') or [], (_fc.get(lg) or {}).get('months') or []):
            for i, mname in enumerate(lst):
                names[mname.lower().strip('.').strip()] = i + 1
        MON[lg] = names
    lang_of = lambda u: next((lg for lg in wave0 if lg != 'en' and u.startswith('/' + lg.lower() + '/')), 'en')

    def read_date(shown, lg):
        """(день, месяц, год|None) из подписи на языке страницы; None — если не прочитать."""
        low = shown.lower()
        dd = re.findall(r'(?<!\d)(\d{1,2})(?!\d)', low)
        yy = re.findall(r'(?<!\d)(20\d\d)(?!\d)', low)
        mm = None
        for mname, i in sorted(MON.get(lg, {}).items(), key=lambda kv: -len(kv[0])):
            if mname and re.search(r'(?<![\w])' + re.escape(mname) + r'(?![\w])', low):
                mm = i; break
        if not dd or not mm:
            return None
        return int(dd[0]), mm, int(yy[0]) if yy else None

    pats = [(r'<a class="h22-card hub-card[^"]*" href="([^"]+)">\s*<span class="h22-row"><span class="tag[^"]*">[^<]*</span><span class="h22-num[^"]*">([^<]+)</span>', 'каталог'),   # 04.12: карточки дизайна 22
            (r'<span class="ms-st[^"]*">([^<]+)</span></span><a href="([^"]+)">', 'календарь'),
            (r'<tr class="lv-[^"]+">\s*<td><a (?:class="g-t" )?href="([^"]+)">(?:<b>)?[^<]*(?:</b>)?</a><span class="(?:muted|g-sub)">([^<]+)</span>', 'главная')]
    for u, (f, raw, d) in pages.items():
        lg = lang_of(u)
        for rx, where in pats:
            for m in re.finditer(rx, raw):
                a, b = m.group(1), m.group(2)
                href, shown = (b, a) if where == 'календарь' else (a, b)
                seen['cards' if where == 'каталог' else 'cal_rows' if where == 'календарь' else 'home_rows'] += 0 if where == 'главная' else 1
                t = href_t.get(href)
                rel = t and t['release'].get('date')
                if not rel or not re.match(r'\d{4}-\d\d-\d\d$', rel): continue
                if not re.search(r'\d', shown): continue   # «ДАТЫ НЕТ», «ЗАВЕРШЁН» — без даты, сверять нечего
                got = read_date(shown, lg)
                if got is None:
                    B('R21', f"{u} ({where}): не смог прочитать дату «{shown.strip()}» у «{t['names']['en']}» — новый формат? обнови site/meaning.py"); continue
                seen['dates_read'] += 1
                want = (int(rel[8:]), int(rel[5:7]), int(rel[:4]))
                if got[:2] != want[:2] or (got[2] and got[2] != want[2]):
                    B('R21', f"{u} ({where}): у «{t['names']['en']}» дата «{shown.strip()}», а на его странице {rel}")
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
        fo = th.get('first_out')
        for x in (t.get('intel') or {}).get('facts', []):
            if fo and x['type'] in ('world_premiere', 'release_country') and re.match(r'\d{4}-\d\d-\d\d$', x.get('date') or '') and x['date'][8:] != '00':
                if abs((_dt.date.fromisoformat(x['date']) - _dt.date.fromisoformat(fo)).days) > 300:
                    W('R22w', f"{t['slug']}: факт «{x['type']}» {x['date']} и прогноз (первый выход {fo}) разошлись больше чем на 300 дней — проверить год")
                    break
        run = (t.get('run') or {}).get('state')
        if run == 'ended' and lv in ('whispers', 'leaking') and not (rel and rel >= today.isoformat()):
            W('R22w', f"{t['slug']}: закончился, но уровень «{lv}» — проверить разведку")
    for u, (f, raw, d) in pages.items():
        kind = 'up' if re.search(r'/upcoming/$', u) else 'out' if re.search(r'/out-now/$', u) else None
        if not kind: continue
        for href in re.findall(r'<a class="h22-card hub-card[^"]*" href="([^"]+)"', raw):
            t = href_t.get(href); rel = t and t['release'].get('date')
            if not rel: continue
            if kind == 'up' and rel < today.isoformat(): B('R22', f"{u}: «{t['names']['en']}» уже вышел ({rel}), а стоит в «Скоро выйдет»")
            if kind == 'out' and rel >= today.isoformat(): B('R22', f"{u}: «{t['names']['en']}» выходит {rel}, а стоит в «Уже вышло»")

    # R23 язык (03.12.2026, контроль №4): на uk/ru/pl/pt-BR страницах нет английских мест и английских заметок разведки.
    #     Места переводятся через data/places.json (site/places.py); новое место без перевода — блок, пока не добавят все 4 языка.
    import places as PLm
    used = {}
    for t in titles:
        for x in (t.get('intel') or {}).get('facts', []):
            pl = (x.get('place') or '').strip()
            if pl and not PLm.junk(pl): used.setdefault(pl, t['slug'])
            if x.get('note') and len(x['note']) > 25: used.setdefault('\0note\0' + x['note'], t['slug'])
    for pl, slug in used.items():
        if not pl.startswith('\0') and not PLm.known(pl):
            W('R23w', f"место «{pl}» ({slug}) без перевода: на uk/ru/pl/pt-BR скрыто; добавить строку в tools/places-gen.py (4 языка) или в brands")
    en_places = [pl for pl in used if not pl.startswith('\0') and pl in PLm.PLACES and any(v != pl for v in PLm.PLACES[pl].values())]
    rx_pl = re.compile(r'(?<![\w-])(' + '|'.join(sorted(map(re.escape, en_places), key=len, reverse=True)) + r')(?![\w-])') if en_places else None
    notes = [k[6:-1] for k in used if k.startswith('\0note\0')]
    for u, (f, raw, d) in pages.items():
        lg = u.split('/')[1] if u.count('/') > 1 else ''
        if lg not in ('uk', 'ru', 'pl', 'pt-br'): continue
        body = re.sub(r'<(script|style)[\s\S]*?</\1>|<div class="chips">[\s\S]*?</div>|<a [^>]*rel="nofollow[^>]*>[\s\S]*?</a>', ' ', raw)
        zones = re.findall(r'<section class="fc[\s\S]*?</section>|<section class="hm-a[\s\S]*?</section>|<ol class="ms-cal[\s\S]*?</ol>|<div class="ms-feed[\s\S]*?</div>\s*</div>', body)
        txt = _h.unescape(re.sub(r'<[^>]+>', ' ', ' '.join(zones)))
        if lg == 'uk' and zones: seen['zones_uk'] += 1
        if rx_pl:
            m = rx_pl.search(txt)
            if m and PLm.PLACES[m.group(1)].get({'pt-br': 'pt-BR'}.get(lg, lg), m.group(1)) != m.group(1):
                B('R23', f"{u}: английское место «{m.group(1)}» на странице «{lg}»")
        full = _h.unescape(re.sub(r'<[^>]+>', ' ', body))
        for n in notes:
            if n in full: B('R23', f"{u}: английская заметка разведки на странице «{lg}»: «{n[:50]}»"); break
    # R24 зрение проверок
    if pages and any(u in pages for u in ('/', '/movies/', '/calendar/')):
        for k, what in (('home_rows', 'строки «Опасно на этой неделе» на главной'), ('cards', 'карточки каталога'),
                        ('cal_rows', 'строки календаря'), ('dates_read', 'ни одной прочитанной даты у тайтлов'), ('zones_uk', 'блоки прогноза/главной на украинских страницах')):
            if seen[k] == 0: B('R24', f'проверки смысла ослепли: не нашли {what} — разметка поменялась, обнови site/meaning.py')
    return seen
