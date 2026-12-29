"""Блок «прогноз угрозы» вверху страницы тайтла (28.11.2026, docs/SITE-PLAN.md п. 2, 3, 3a в pure-extensions).
Строится ТОЛЬКО из поля `intel` (робот tools/title-intel.mjs, факты с цитатами, мерж Антона). Нет intel → блока нет.
Пока только английские страницы: тексты блока на других языках добавим отдельно.
"""
import re, json
from datetime import date
from html import escape
from pathlib import Path

_FC = json.loads((Path(__file__).resolve().parent.parent / 'i18n' / 'ms-forecast.json').read_text(encoding='utf-8'))['strings']


def L(lang):
    """Строки блока прогноза для языка (нет перевода → английский)."""
    return {**_FC['en'], **_FC.get(lang, {})}   # 29.12: у fr/es переведены только строки страницы тайтла

LEVELS = [('quiet', 'Quiet'), ('whispers', 'Whispers'), ('leaking', 'Leaking'), ('everyone_knows', 'Everyone knows')]
import places as PL   # 03.12: места на языке страницы (data/places.json)
MAIN = {'united states', 'us', 'usa', 'worldwide', 'global', 'world', ''}
GLOBAL = {'worldwide', 'global', 'world', 'international', 'everywhere'}   # 03.12: «world premiere in Global» (Гемини)
is_global = lambda pl: (pl or '').strip().lower() in GLOBAL
is_pc = lambda pl: 'pc' in (pl or '').lower().replace('-', ' ').split() or (pl or '').strip().lower() in ('pc', 'windows', 'steam')


def _d(iso):
    try:
        y, m, d = map(int, iso.split('-')); return date(y, m, d)
    except Exception:
        return None


def _fmt(iso, lang='en'):
    x = _d(iso)
    return fmtd(x, lang) if x else ''


def fmtd(x, lang='en', year=False):
    l = L(lang)
    return l['date_y' if year else 'date'].format(m=l['months'][x.month - 1], d=x.day, y=x.year)


def _dn(n, l):
    return (l['dn1'] if n == 1 else l['dn']).format(n=n)


def _items(t, facts, today, lang='en'):
    l = L(lang)
    f_ = lambda iso: _fmt(iso, lang)
    rel = t['release'].get('date')
    out = []
    early = {}
    for f in facts:
        if f['type'] == 'release_country' and f.get('date') and rel and f['date'] < rel and f.get('place', '').lower() not in MAIN and not PL.junk(f.get('place')):
            early.setdefault(f['date'], []).append(PL.loc(f['place'], lang))
    for f in facts:
        dt, ty, raw = f.get('date', ''), f['type'], f.get('place', '')
        pl = PL.loc(raw, lang)
        if dt and _d(dt) and _d(dt) < today:
            continue
        when = f_(dt) if dt else l['announced']
        if ty == 'world_premiere':
            out.append((dt or '0', (l['world_in'].format(when=when, p=escape(pl)) if pl and not is_global(raw) else l['world'].format(when=when)), l['world_s']))
        elif ty == 'review_embargo':
            out.append((dt or '0', l['review'].format(when=when), l['review_s']))
        elif ty == 'social_embargo':
            out.append((dt or '0', l['social'].format(when=when), l['social_s']))
        elif ty == 'early_screening':
            if not dt and any(g['type'] == 'early_screening' and g.get('date') for g in facts):
                continue   # 03.12: «Announced · early screenings» рядом с датированными показами — дубль
            if dt and rel and _d(dt) and _d(rel) and (_d(rel) - _d(dt)).days > 10:
                continue   # ранний показ дальше 10 дней до выхода — узкий зал, не волна (Dune, 28.11)
            out.append((dt or '0', (l['early_in'].format(when=when, p=escape(pl)) if pl else l['early'].format(when=when)), l['early_s']))
        elif ty == 'platform_later':
            out.append((dt or '0', f"{when} · {escape(pl or l['later_def'])}", escape(f.get('note', '')) if lang == 'en' else ''))   # 03.12: заметки разведки только английские
        elif ty in ('leak', 'merch_leak'):
            if dt and _d(dt) and (today - _d(dt)).days > 180: continue
            out.append(('0', l['now_merch'] if ty == 'merch_leak' else l['now_leaks'], escape(f.get('note', '')) if lang == 'en' else ''))
    for dt, places in sorted(early.items()):
        n = (_d(rel) - _d(dt)).days
        out.append((dt, l['out_in'].format(when=f_(dt), p=escape(', '.join(sorted(set(places))[:4]))),
                    l['out_s'].format(n=_dn(n, l), when=f_(dt))))
    seen, uniq = set(), []
    for it in sorted(out, key=lambda x: x[0]):
        if it[1] not in seen:
            seen.add(it[1]); uniq.append(it)
    return uniq[:5]


def _leaks(facts, today):
    """Утечки, которые ещё актуальны: без даты или не старше 180 дней (01.12: у TLOU висела утечка игры 2020 года)."""
    return [f for f in facts if f['type'] in ('leak', 'merch_leak') and not (f.get('date') and _d(f['date']) and (today - _d(f['date'])).days > 180)]


def _leak_why(leaks, l, lang, key):
    # заметки из разведки только на английском: на других языках — общая фраза, без английского текста
    if lang != 'en': return l['why_leaks_plain']
    return l[key].format(x='; '.join(escape(f['note'].rstrip('.')) for f in leaks[:2]))


def _plan(t, chips, cta_href, l, cta_text):
    chips_html = ''.join(f'<button class="chip q" type="button">{escape(c)}</button>' for c in chips[:6])
    return f'''<section class="fc-plan" aria-label="{l['aria_plan']}">
<div class="fc-phone"><p class="fc-label">{l['l_phone']}</p><p>{l['phone_p']}</p>
<div class="chips">{chips_html}</div><a class="fc-link" href="#where">{l['phone_link']}</a></div>
<div class="fc-pc"><p class="fc-label">{l['l_pc']}</p><p>{_ext_line(t, l)}</p>
<a class="cta" href="{escape(cta_href)}">{cta_text or l['cta']}</a><small>{l['pc_small']}</small></div>
</section>'''


def render(t, chips, cta_href, lang='en', today=None, cta_text=None):
    l = L(lang)
    f_ = lambda iso: _fmt(iso, lang)
    LV = list(zip([k for k, _ in LEVELS], l['levels']))
    intel = t.get('intel') or {}
    th, facts = intel.get('threat'), intel.get('facts') or []
    if not th and not t['release'].get('date'):
        return nodate_html(t, facts, chips, cta_href, intel, today or date.today(), lang, cta_text)
    if not th or not facts or th.get('level') == 'archive':
        return ''
    today = today or date.today()
    rel = t['release'].get('date')
    lvl = th['level']
    spans = {'quiet': l['over'] if lvl != 'quiet' else l['to'].format(d=f_(th['whispers_from'])),
             'whispers': l['to'].format(d=f_(th['leaking_from'])),
             'leaking': l['range'].format(a=f_(th['leaking_from']), b=f_(th['everyone_knows_from'])),
             'everyone_knows': l['to'].format(d=f_(th['all_clear']))}
    scale = ''.join(f'<li{" class=\"on\"" if k == lvl else ""}>{"<i>" + l["now"] + "</i>" if k == lvl else ""}<b>{n}</b><span>{spans[k]}</span></li>' for k, n in LV)
    leaks = _leaks(facts, today)
    left = (_d(rel) - today).days if _d(rel) else None
    if leaks:
        why = _leak_why(leaks, l, lang, 'why_leaks')
    elif left is not None and left > 0:
        why = l['why_days'].format(n=_dn(left, l))
    else:
        why = l['why_out']
    last = th.get('last_ep')
    if last and left is not None and left <= 0 and _d(last) >= today and (intel.get('weekly') or {}).get('official_day') in WD:
        why = l['why_out'] + ' ' + l['why_week'].format(kind=l['kind_ep'], every=l['every'][_off(t, lang)])   # 29.12: сериал идёт, главное тут новые серии
    items = _items(t, facts, today, lang)
    lis = ''.join(f'<li><b>{a}</b><span>{b}</span></li>' for _, a, b in items) or f"<li><b>{l['nothing']}</b><span>{l['nothing_s']}</span></li>"
    rows = []
    for f in sorted([f for f in facts if f['type'] == 'release_country' and f.get('date') and not PL.junk(f.get('place'))], key=lambda f: f['date']):
        if len(rows) < 3 and PL.loc(f['place'], lang) and f['place'] not in [r[2] for r in rows]:
            rows.append((PL.loc(f['place'], lang), f_(f['date']), f['place']))
    # 03.12 (Гемини): страна раньше главного выхода — с подписью «Раньше всех», иначе «Czech Republic» выглядит как ошибка
    if len(rows) > 1 and rel:
        f0 = min((f for f in facts if f['type'] == 'release_country' and f.get('place') == rows[0][2] and f.get('date')), key=lambda f: f['date'])
        if f0['date'] < rel and rows[0][2].lower() not in MAIN:
            rows[0] = (l['earliest'].format(p=rows[0][0]), rows[0][1], rows[0][2])
    hosts = sorted({s['host'] for f in facts for s in f.get('sources', []) if s.get('host')})
    dl = ''.join(f'<div><dt>{escape(p)}</dt><dd>{d}</dd></div>' for p, d, _ in rows)
    dl += f'<div><dt>{l["checked"]}</dt><dd>{f_(intel.get("checked", ""))} · {l["sources_n"].format(n=len(hosts))}</dd></div>'
    src = ' · '.join(f'<a href="{escape(s["url"])}" rel="nofollow noopener">{escape(s["host"])}</a>'
                     for s in {s['host']: s for f in facts for s in f.get('sources', []) if s.get('url')}.values())
    return f'''<section class="fc" aria-label="{l['aria_fc']}">
<div class="fc-now"><p class="fc-label">{l['l_threat']}</p><p class="fc-level">{dict(LV)[lvl]}</p>
<ol class="fc-scale" aria-label="{l['aria_scale']}">{scale}</ol><p class="fc-why">{why}</p></div>
<div class="fc-from"><p class="fc-label">{l['l_from_date']}</p><ul>{lis}</ul></div>
<div class="fc-clear"><p class="fc-label">{l['l_clear']}</p><p class="fc-date">{f_(th["all_clear"])}</p>
<p class="fc-note">{l['clear_note_ep'].format(d=f_(last)) if last else l['clear_note']}</p><dl class="fc-facts">{dl}</dl></div>
</section>
<p class="fc-src muted">{l['src_pre'].format(src=src)}</p>
''' + _plan(t, chips, cta_href, l, cta_text)


def nodate_html(t, facts, chips, cta_href, intel, today, lang='en', cta_text=None):
    """Тайтл без даты выхода (28.11, Антон: «почему остальные не обновились»): честно — даты нет, угроза по фактам, план на 2 минуты."""
    l = L(lang)
    LV = list(zip([k for k, _ in LEVELS], l['levels']))
    w = intel.get('weekly')
    leaks = _leaks(facts, today)
    lvl = 'whispers' if leaks else 'quiet'
    sd = None
    if t['media'] in ('tv', 'anime') and not (w and w.get('official_day') in WD):
        import episodes
        sd = episodes.season_done(t['slug'])
    if sd:
        lvl = 'everyone_knows'
        why = l['why_season'].format(s=sd[0] or '')
    elif w and w.get('official_day') in WD:
        kind = l['kind_ch'] if 'manga' in (w.get('platform') or '').lower() else l['kind_ep']
        why = l['why_week'].format(kind=kind, every=l['every'][WD.index(w['official_day'])])
    elif leaks:
        why = _leak_why(leaks, l, lang, 'why_leaks_nd')
    elif (t.get('run') or {}).get('state') == 'ended':
        why = l['why_end']   # 01.12: завершённый тайтл (Атака титанов), ждать нового нечего
    else:
        why = l['why_none']
    items = _items(t, facts, today, lang)
    lis = ''.join(f'<li><b>{a}</b><span>{b}</span></li>' for _, a, b in items) or f"<li><b>{l['nodate']}</b><span>{l['nodate_s']}</span></li>"
    scale = ''.join(f'<li{" class=\"on\"" if k == lvl else ""}>{"<i>" + l["now"] + "</i>" if k == lvl else ""}<b>{n}</b><span>{"" if k != lvl else l["now"]}</span></li>' for k, n in LV)
    chk = _fmt(intel.get('checked', ''), lang) if intel.get('checked') else ''
    return f'''<section class="fc" aria-label="{l['aria_fc']}">
<div class="fc-now"><p class="fc-label">{l['l_threat']}</p><p class="fc-level">{dict(LV)[lvl]}</p>
<ol class="fc-scale" aria-label="{l['aria_scale']}">{scale}</ol><p class="fc-why">{why}</p></div>
<div class="fc-from"><p class="fc-label">{l['l_from']}</p><ul>{lis}</ul></div>
<div class="fc-clear" data-nd="1"><p class="fc-label">{l['l_season'].format(s=sd[0] or '') if sd else l['l_reldate']}</p><p class="fc-date">{l['season_out'] if sd else l['notset']}</p>
<p class="fc-note">{l['season_note'].format(n=sd[1], d=fmtd(sd[2].date(), lang, sd[2].year != today.year)).replace('..', '.') if sd else l['nd_note']}</p>
<dl class="fc-facts"><div><dt>{l['checked']}</dt><dd>{chk or l['weekly']}</dd></div></dl></div>
</section>
''' + _plan(t, chips, cta_href, l, cta_text)


def _us_day(at):
    """День выхода по Нью-Йорку: вечер в США — это уже следующий день по UTC."""
    from datetime import datetime, timezone, timedelta
    return (datetime.fromtimestamp(at, timezone.utc) - timedelta(hours=5)).date()


def last_ep(t, base):
    """Дата последней объявленной серии сезона, который вышел в `base`; None, если серий нет или они не про этот выход.
    29.12.2026: «всё чисто» считалось от первой серии (Гарри Поттер: 15 января при финале 7 февраля)."""
    if t['media'] not in ('tv', 'anime') or not base:
        return None
    import episodes
    from datetime import datetime, timezone
    e = episodes.load()['titles'].get(t['slug'])
    if not e or not e.get('eps'):
        return None
    day = _us_day if e.get('src') == 'tvmaze' else (lambda at: datetime.fromtimestamp(at, timezone.utc).date())
    n0, first, last = e['eps'][0][0], day(e['eps'][0][1]), day(e['eps'][-1][1])
    if n0 == 1 and abs((first - base).days) > 10:
        return None
    return last if 0 < (last - base).days <= 200 else None


def clear_after_last(t):
    """Пока выходят серии, «всё чисто» не раньше чем через 3 недели после последней объявленной. Меняет t в памяти, повторный вызов ничего не портит.
    Зовут сайт (level_now) и посты канала (tools/channel-posts.py load), чтобы дата везде была одна."""
    from datetime import timedelta
    th = (t.get('intel') or {}).get('threat')
    if not th or th.get('last_ep') or not _d(th.get('all_clear') or ''):
        return
    base = _d((t.get('release') or {}).get('date') or '') or _d(th['all_clear']) - timedelta(days=21)
    le = last_ep(t, base)
    if le and (le + timedelta(days=21)).isoformat() > th['all_clear']:
        th['last_ep'], th['all_clear'] = le.isoformat(), (le + timedelta(days=21)).isoformat()


def _off(t, lang):
    """День выхода серий на языке страницы: воскресный вечер в США — это понедельник в Европе (поле air_day тайтла)."""
    d = (t.get('air_day') or {}).get(lang) or t['intel']['weekly']['official_day']
    return WD.index(d)


def level_now(t, today=None):
    """Уровень угрозы на сегодня по датам прогноза (28.11): сайт пересобирается каждый день, уровень растёт сам, без мержа."""
    th = (t.get('intel') or {}).get('threat')
    if not th:
        return
    today = (today or date.today()).isoformat()
    clear_after_last(t)
    # 03.12 (R22): ступени идут по порядку. Ранняя утечка двигает «утекает» вперёд — тогда и «шепчутся» не позже неё.
    ks = [k for k in ('whispers_from', 'leaking_from', 'everyone_knows_from', 'all_clear') if th.get(k)]
    for i in range(len(ks) - 2, -1, -1):
        if th[ks[i]] > th[ks[i + 1]]:
            th[ks[i]] = th[ks[i + 1]]
    leak = any(f['type'] in ('leak', 'merch_leak') for f in (t.get('intel') or {}).get('facts', []))
    if today >= th['all_clear']:
        lv = 'archive'
    elif today >= th['everyone_knows_from']:
        lv = 'everyone_knows'
    elif today >= th['leaking_from']:
        lv = 'leaking'
    elif today >= th['whispers_from'] or leak:
        lv = 'whispers'
    else:
        lv = 'quiet'
    th['level'] = lv


def _ext_line(t, l):
    from titlepage import in_ext
    return l['ext_yes'] if in_ext(t['slug']) else l['ext_no']


WD = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']


def weekly_html(t, lang='en', today=None):
    """Еженедельное окно, вариант 1 (Антон 28.11): 7 клеток текущей недели. Только из intel.weekly (цитаты проверены роботом)."""
    from datetime import timedelta
    l = L(lang)
    w = (t.get('intel') or {}).get('weekly')
    if not w or w.get('official_day') not in WD:
        return ''
    today, air = today or date.today(), None
    # Сериал ещё не вышел: «эта неделя» с «сегодня выход» — неправда (Гарри Поттер, 06.12). Блок появится с первого дня выхода.
    i = t.get('intel') or {}
    first = _d((i.get('threat') or {}).get('first_out') or '') or _d((t.get('release') or {}).get('date') or '')
    if first and first > today:
        return ''
    if t['media'] == 'tv':   # 29.12: сезон кончился — «новая серия в воскресенье» уже неправда
        import episodes
        eps = (episodes.load()['titles'].get(t['slug']) or {}).get('eps')
        if eps:   # дни выхода: вечер в США, на языках из air_day уже следующий день
            shift = 1 if (t.get('air_day') or {}).get(lang) else 0
            air = {date.fromordinal(d.toordinal() + shift) for d in (_us_day(at) for _, at in eps)}
            if max(air) < today:
                return ''
    mon = today - timedelta(days=today.weekday())
    kind = l['kind_ch'] if 'manga' in (w.get('platform') or '').lower() else l['kind_ep']
    if w.get('break_until') and _d(w['break_until']) and _d(w['break_until']) > today:
        return (f'<section class="wk1" aria-label="{l["aria_wk"]}"><p class="fc-label">{l["l_wk"].format(p=escape(w.get("platform", "")))}</p>'
                f'<h2>{l["break_h"].format(d=_fmt(w["break_until"], lang))}</h2><p class="muted">{l["break_p"].format(kind=kind)}</p></section>')
    off = _off(t, lang)
    leak = WD.index(w['leak_day']) if w.get('leak_day') in WD else None
    scan = WD.index(w['scan_day']) if w.get('scan_day') in WD else None
    cells = []
    for i in range(7):
        d = mon + timedelta(days=i)
        # опасные дни: от дня утечек до дня официального выхода (по кругу недели)
        if i == off and (air is None or d in air):   # 29.12: у Поттера 27 декабря серии не было, а клетка говорила «выходит»
            st, ev = 'official', l['wk_official'].format(p=escape(w.get('platform') or l['wk_release']))
        elif leak is not None and ((leak <= i < off) if leak < off else (i >= leak or i < off)):
            st = 'leaking'
            ev = l['ev_scan'] if scan is not None and i == scan else (l['ev_text'] if i == leak else l['ev_spread'])
        else:
            st, ev = 'quiet', l['ev_calm']
        now = d == today
        cells.append(f'<li class="d-{st}{" now" if now else ""}">{"<i>" + l["today"] + "</i>" if now else ""}<b>{l["wd"][i]}</b><span class="dt">{fmtd(d, lang)}</span>'
                     f'<span class="wk-st">{l["st_" + st]}</span><span class="ev">{ev}</span></li>')
    safe = l['safe'].format(on=l['on'][off]) + (l['mute_from'].format(day=l['frm'][leak]) if leak is not None else '')
    src = ' · '.join(f'<a href="{escape(x["url"])}" rel="nofollow noopener">{escape(x["host"])}</a>' for x in w.get('sources', []))
    return (f'<section class="wk1" aria-label="{l["aria_wk"]}"><p class="fc-label">{l["l_wk"].format(p=escape(w.get("platform", "")))}</p><h2>{l["this_week"]}</h2>'
            f'<div class="wk1-row"><ol class="wk1-days">{"".join(cells)}</ol>'
            f'<button class="wk1-arr wk1-prev" type="button" aria-label="{l["wk_prev"]}" hidden>←</button>'
            f'<button class="wk1-arr wk1-next" type="button" aria-label="{l["wk_next"]}" hidden>→</button></div>'
            f'<p class="wk1-safe">{safe}</p><p class="fc-src muted">{l["sources"].format(src=src)}</p></section>')


def inject(main_html, t, lang='en', today=None):
    """Ставит прогноз над двумя колонками: заголовок страницы, потом прогноз, потом остальное."""
    l = L(lang)
    chips = re.findall(r'<button class="chip q" type="button">([^<]+)</button>', main_html)
    cta = re.search(r'<a class="cta" href="([^"]+)"[^>]*>([^<]*)</a>', main_html)
    cta_text = cta.group(2) if (cta and lang != 'en') else None
    block = render(t, chips, cta.group(1) if cta else '#', lang, today, cta_text) + weekly_html(t, lang, today)
    if not block:
        return main_html
    top = re.search(r'<div class="ms-top">[\s\S]*?</div>\s*', main_html)
    if not top:
        return main_html
    rest = main_html.replace(top.group(0), '', 1)
    head = top.group(0)
    # старые оценки «спойлеры примерно с …» и «держите фильтры N недель» заменяет прогноз — убираем, чтобы не спорили с ним
    th = (t.get('intel') or {}).get('threat')
    if th and render(t, chips, '#', lang, today):
        head = re.sub(l['start_re'], l['start_new'].format(d=_fmt(th['leaking_from'], lang)), head)
        head = re.sub(l['keep_re'], l['keep_new'].format(d=_fmt(th['all_clear'], lang)), head)
    head = re.sub(r'<p class="ms-checked[\s\S]*?</p>', '', head)
    return rest.replace('<div class="ms-grid">', head + block + '<div class="ms-grid">', 1)


# ---------- главная: «Опасно на этой неделе» (Антон 28.11: A на компьютере, шкала C + список A на телефоне)
LVN = dict(LEVELS)
EVN = {'world_premiere': 'world premiere', 'review_embargo': 'reviews go live', 'social_embargo': 'first reactions',
       'early_screening': 'early screenings', 'release_country': 'out', 'platform_later': 'later platform'}
MEDIA1 = {'games': 'Game', 'movies': 'Film', 'tv': 'TV show', 'anime': 'Anime'}


def home_rows(titles, href_of, today=None, lang='en'):
    from datetime import timedelta
    l = L(lang)
    today = today or date.today()
    rows = []
    for t in titles:
        it = t.get('intel') or {}
        th = it.get('threat')
        if not th or th.get('level') in (None, 'archive') or not _d(t['release'].get('date') or ''):
            continue
        rel = _d(t['release']['date'])
        if today >= _d(th['all_clear']):
            continue
        nxt = None
        for x in sorted([x for x in it.get('facts', []) if x.get('date') and x['type'] in EVN and _d(x['date']) and _d(x['date']) >= today], key=lambda x: x['date']):
            if x['type'] == 'early_screening' and (rel - _d(x['date'])).days > 10:
                continue
            raw = (x.get('place') or '').strip()
            pl = PL.loc(raw, lang)
            if x['type'] in ('release_country', 'platform_later') and not pl:
                continue   # 03.12: «Dec 11 · out» без страны (у GTA 6 это был саундтрек) — не событие опасности
            if _d(x['date']) > _d(th['all_clear']) and x['type'] != 'platform_later':
                continue   # 03.12: следующая опасность не может быть позже «всё чисто»
            if abs((_d(x['date']) - rel).days) <= 30 or x['type'] == 'platform_later':
                if x['type'] == 'platform_later':
                    lab = l['plat_rel'].format(p=pl)
                elif pl and x['type'] in ('release_country', 'world_premiere'):
                    lab = l['evn'][x['type']] if (x['type'] == 'world_premiere' and is_global(raw)) else l['evn'][x['type']] + (l['worldwide'] if is_global(raw) else l['in_p'].format(p=pl))
                else:
                    lab = l['evn'][x['type']]
                nxt = (_d(x['date']), lab)
                break
        rows.append(dict(name=t['names'].get(lang) or t['names']['en'], href=href_of(t), slug=t['slug'], mk=t['media'], media=l['media'].get(t['media'], t['media']), rel=rel, lv=th['level'],
                         wh=_d(th['whispers_from']), lk=max(_d(th['leaking_from']), rel - timedelta(days=30)), ek=_d(th['everyone_knows_from']),
                         clear=_d(th['all_clear']), nxt=nxt, pc=t['media'] == 'games' and any(x['type'] == 'platform_later' and is_pc(x.get('place')) for x in it.get('facts', []))))   # 03.12: «PC players» только у игр с выходом на ПК
    order = {'leaking': 0, 'whispers': 1, 'quiet': 2, 'everyone_knows': 3}
    rows.sort(key=lambda r: (order.get(r['lv'], 9), r['rel']))
    return rows


def home_html(rows, today=None, lang='en'):
    from datetime import timedelta
    if not rows:
        return ''
    l = L(lang)
    LVN = dict(zip([k for k, _ in LEVELS], l['levels']))
    today = today or date.today()
    f = lambda d: fmtd(d, lang)
    nx = lambda r: f"{f(r['nxt'][0])} · {escape(r['nxt'][1])}" if r['nxt'] else '<span class="muted" aria-label="—">—</span>'   # 03.12: не дублировать соседнюю колонку «всё чисто"
    KI = [k for k, _ in LEVELS]
    bar = lambda r: ''.join(f'<i class="b-{k}{" on" if i <= KI.index(r["lv"]) else ""}"></i>' for i, k in enumerate(KI))   # 03.12: шкала заполняется по нарастающей
    sep = lambda i, r: (f'<tr class="hm-sep"><th colspan="5" scope="rowgroup">{escape(l["out_sep"])}</th></tr>'
                        if r['lv'] == 'everyone_knows' and (i == 0 or rows[i - 1]['lv'] != 'everyone_knows') else '')   # 03.12: вышедшее — отдельной группой
    tr = ''.join(
        sep(i, r) + f'<tr class="lv-{r["lv"]}"><td><a href="{r["href"]}"><b>{escape(r["name"])}</b></a><span class="muted">{r["media"]} · {l["out_d"].format(d=f(r["rel"]))}</span></td>'
        f'<td><span class="lvl">{LVN[r["lv"]]}</span><span class="bar">{bar(r)}</span></td><td>{nx(r)}</td>'
        f'<td><b>{f(r["clear"])}</b>{"<span class=muted>" + l["pc_later"] + "</span>" if r["pc"] else ""}</td><td><a class="hm-go" href="{r["href"]}">{l["mute_it"]}</a></td></tr>'
        for i, r in enumerate(rows))
    start = today - timedelta(days=today.weekday()); span = 49
    pct = lambda d: max(0.0, min(100.0, (d - start).days / span * 100))
    axis = ''.join(f'<span style="left:{pct(start + timedelta(days=7 * w)):.2f}%">{f(start + timedelta(days=7 * w))}</span>' for w in range(0, 7, 2))
    tl = ''.join(
        f'<li class="lv-{r["lv"]}"><a href="{r["href"]}"><span class="m-top"><b>{escape(r["name"])}</b><span class="lvl">{LVN[r["lv"]]}</span></span>'
        f'<span class="m-track">' + ''.join(f'<i class="b-{k}" style="left:{pct(a):.2f}%;width:{max(0.0, pct(b) - pct(a)):.2f}%"></i>'
                                          for k, a, b in (('whispers', r['wh'], r['lk']), ('leaking', r['lk'], r['ek']), ('everyone_knows', r['ek'], r['clear'])))
        + f'<em style="left:{pct(today):.2f}%"></em></span><span class="m-next">' + (l['next_pre'].format(x=nx(r), d=f(r['clear'])) if r['nxt'] else l['clear_only'].format(d=f(r['clear']))) + '</span></a></li>'
        for r in rows)
    lg = l['legend']
    return f'''<section class="hm-a" aria-labelledby="danger-h"><div class="hm-h"><h2 id="danger-h">{l['h_danger']}</h2><p class="muted">{l['h_upd'].format(d=f(today))}</p></div>
<table class="hm-table"><thead><tr><th>{l['th_title']}</th><th>{l['th_threat']}</th><th>{l['th_next']}</th><th>{l['th_clear']}</th><th></th></tr></thead><tbody>{tr}</tbody></table>
<div class="hm-m"><p class="m-legend muted"><i class="sw b-whispers"></i>{lg[0]} <i class="sw b-leaking"></i>{lg[1]} <i class="sw b-everyone_knows"></i>{lg[2]}</p>
<div class="m-axis">{axis}</div><ul class="m-list">{tl}</ul></div></section>'''
