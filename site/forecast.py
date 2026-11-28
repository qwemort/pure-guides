"""Блок «прогноз угрозы» вверху страницы тайтла (28.11.2026, docs/SITE-PLAN.md п. 2, 3, 3a в pure-extensions).
Строится ТОЛЬКО из поля `intel` (робот tools/title-intel.mjs, факты с цитатами, мерж Антона). Нет intel → блока нет.
Пока только английские страницы: тексты блока на других языках добавим отдельно.
"""
import re
from datetime import date
from html import escape

LEVELS = [('quiet', 'Quiet'), ('whispers', 'Whispers'), ('leaking', 'Leaking'), ('everyone_knows', 'Everyone knows')]
MAIN = {'united states', 'us', 'usa', 'worldwide', ''}


def _d(iso):
    try:
        y, m, d = map(int, iso.split('-')); return date(y, m, d)
    except Exception:
        return None


def _fmt(iso):
    x = _d(iso)
    return f"{x.strftime('%b')} {x.day}" if x else ''


def _items(t, facts, today):
    rel = t['release'].get('date')
    out = []
    early = {}
    for f in facts:
        if f['type'] == 'release_country' and f.get('date') and rel and f['date'] < rel and f.get('place', '').lower() not in MAIN:
            early.setdefault(f['date'], []).append(f['place'])
    for f in facts:
        dt, ty, pl = f.get('date', ''), f['type'], f.get('place', '')
        if dt and _d(dt) and _d(dt) < today:
            continue
        when = _fmt(dt) if dt else 'Announced'
        if ty == 'world_premiere':
            out.append((dt or '0', f"{when} · world premiere" + (f" in {escape(pl)}" if pl else ''), 'first social reactions can land that night'))
        elif ty == 'review_embargo':
            out.append((dt or '0', f"{when} · reviews go live", 'headlines and thumbnails can name surprises'))
        elif ty == 'social_embargo':
            out.append((dt or '0', f"{when} · first reactions allowed", 'posts from the premiere crowd start that day'))
        elif ty == 'early_screening':
            if dt and rel and _d(dt) and _d(rel) and (_d(rel) - _d(dt)).days > 10:
                continue   # ранний показ дальше 10 дней до выхода — узкий зал, не волна (Dune, 28.11)
            out.append((dt or '0', f"{when} · early screenings" + (f" ({escape(pl)})" if pl else ''), 'people who saw it start posting'))
        elif ty == 'platform_later':
            out.append((dt or '0', f"{when} · {escape(pl or 'later platform')}", escape(f.get('note', ''))))
        elif ty in ('leak', 'merch_leak'):
            out.append(('0', 'Now · ' + ('toys and merch' if ty == 'merch_leak' else 'leaks'), escape(f.get('note', ''))))
    for dt, places in sorted(early.items()):
        n = (_d(rel) - _d(dt)).days
        out.append((dt, f"{_fmt(dt)} · out in {escape(', '.join(sorted(set(places))[:4]))}",
                    f"full plot online {n} day{'s' if n != 1 else ''} before the US. In the US? Your danger starts {_fmt(dt)}"))
    seen, uniq = set(), []
    for it in sorted(out, key=lambda x: x[0]):
        if it[1] not in seen:
            seen.add(it[1]); uniq.append(it)
    return uniq[:5]


def render(t, chips, cta_href, lang='en', today=None):
    intel = t.get('intel') or {}
    th, facts = intel.get('threat'), intel.get('facts') or []
    if lang != 'en':
        return ''
    if not th and not t['release'].get('date'):
        return nodate_html(t, facts, chips, cta_href, intel, today or date.today())
    if not th or not facts or th.get('level') == 'archive':
        return ''
    today = today or date.today()
    rel = t['release'].get('date')
    lvl = th['level']
    spans = {'quiet': 'over' if lvl != 'quiet' else f"to {_fmt(th['whispers_from'])}",
             'whispers': f"to {_fmt(th['leaking_from'])}",
             'leaking': f"{_fmt(th['leaking_from'])} to {_fmt(th['everyone_knows_from'])}",
             'everyone_knows': f"to {_fmt(th['all_clear'])}"}
    scale = ''.join(f'<li{" class=\"on\"" if k == lvl else ""}>{"<i>now</i>" if k == lvl else ""}<b>{n}</b><span>{spans[k]}</span></li>' for k, n in LEVELS)
    leaks = [f for f in facts if f['type'] in ('leak', 'merch_leak')]
    left = (_d(rel) - today).days if _d(rel) else None
    if leaks:
        why = 'Leaks are already out: ' + '; '.join(escape(f['note'].rstrip('.')) for f in leaks[:2]) + '. Stay off leak accounts and toy news.'
    elif left is not None and left > 0:
        why = f"{left} days to release. Nothing has leaked that we could confirm yet."
    else:
        why = 'It is out. Spoilers are in titles, thumbnails and comments.'
    items = _items(t, facts, today)
    lis = ''.join(f'<li><b>{a}</b><span>{b}</span></li>' for _, a, b in items) or '<li><b>Nothing dated yet</b><span>we check every day</span></li>'
    rows = []
    for f in sorted([f for f in facts if f['type'] == 'release_country' and f.get('date')], key=lambda f: f['date']):
        if len(rows) < 3 and f['place'] not in [r[0] for r in rows]:
            rows.append((f['place'], _fmt(f['date'])))
    hosts = sorted({s['host'] for f in facts for s in f.get('sources', []) if s.get('host')})
    dl = ''.join(f'<div><dt>{escape(p)}</dt><dd>{d}</dd></div>' for p, d in rows)
    dl += f'<div><dt>Checked</dt><dd>{_fmt(intel.get("checked", ""))} · {len(hosts)} sources</dd></div>'
    src = ' · '.join(f'<a href="{escape(s["url"])}" rel="nofollow noopener">{escape(s["host"])}</a>'
                     for s in {s['host']: s for f in facts for s in f.get('sources', []) if s.get('url')}.values())
    chips_html = ''.join(f'<button class="chip q" type="button">{escape(c)}</button>' for c in chips[:6])
    return f'''<section class="fc" aria-label="Spoiler forecast">
<div class="fc-now"><p class="fc-label">Threat now</p><p class="fc-level">{dict(LEVELS)[lvl]}</p>
<ol class="fc-scale" aria-label="Threat scale">{scale}</ol><p class="fc-why">{why}</p></div>
<div class="fc-from"><p class="fc-label">Where it comes from, by date</p><ul>{lis}</ul></div>
<div class="fc-clear"><p class="fc-label">All clear</p><p class="fc-date">{_fmt(th["all_clear"])}</p>
<p class="fc-note">3 weeks after release. Watching later? Keep filters on until you have seen it.</p><dl class="fc-facts">{dl}</dl></div>
</section>
<p class="fc-src muted">Sources: {src}. Dates marked "reported" come from one outlet.</p>
<section class="fc-plan" aria-label="2-minute plan">
<div class="fc-phone"><p class="fc-label">On your phone · 1 minute</p><p>Copy these into muted words. Full lists per app below.</p>
<div class="chips">{chips_html}</div><a class="fc-link" href="#where">X, Instagram, TikTok, Bluesky: step by step</a></div>
<div class="fc-pc"><p class="fc-label">On your computer · 1 click</p><p>{_ext_line(t)}</p>
<a class="cta" href="{escape(cta_href)}">Add to Chrome, free</a><small>Also for Firefox. No account, nothing leaves your browser.</small></div>
</section>'''


def nodate_html(t, facts, chips, cta_href, intel, today):
    """Тайтл без даты выхода (28.11, Антон: «почему остальные не обновились»): честно — даты нет, угроза по фактам, план на 2 минуты."""
    w = intel.get('weekly')
    leaks = [f for f in facts if f['type'] in ('leak', 'merch_leak')]
    lvl = 'whispers' if leaks else 'quiet'
    if w and w.get('official_day') in WD:
        why = f"New {'chapters' if 'manga' in (w.get('platform') or '').lower() else 'episodes'} come out every {w['official_day'].capitalize()}. The weekly window is below."
    elif leaks:
        why = 'Leaks are already out: ' + '; '.join(escape(f['note'].rstrip('.')) for f in leaks[:2]) + '.'
    else:
        why = 'No release date is announced, and nothing has leaked that we could confirm.'
    items = _items(t, facts, today)
    lis = ''.join(f'<li><b>{a}</b><span>{b}</span></li>' for _, a, b in items) or '<li><b>No date announced yet</b><span>the forecast starts 14 days before release</span></li>'
    scale = ''.join(f'<li{" class=\"on\"" if k == lvl else ""}>{"<i>now</i>" if k == lvl else ""}<b>{n}</b><span>{"" if k != lvl else "now"}</span></li>' for k, n in LEVELS)
    chk = _fmt(intel.get('checked', '')) if intel.get('checked') else ''
    chips_html = ''.join(f'<button class="chip q" type="button">{escape(c)}</button>' for c in chips[:6])
    return f'''<section class="fc" aria-label="Spoiler forecast">
<div class="fc-now"><p class="fc-label">Threat now</p><p class="fc-level">{dict(LEVELS)[lvl]}</p>
<ol class="fc-scale" aria-label="Threat scale">{scale}</ol><p class="fc-why">{why}</p></div>
<div class="fc-from"><p class="fc-label">Where it comes from</p><ul>{lis}</ul></div>
<div class="fc-clear"><p class="fc-label">Release date</p><p class="fc-date">Not set</p>
<p class="fc-note">When a date is announced, this page shows when spoilers start and when it is all clear.</p>
<dl class="fc-facts"><div><dt>Checked</dt><dd>{chk or 'weekly'}</dd></div></dl></div>
</section>
<section class="fc-plan" aria-label="2-minute plan">
<div class="fc-phone"><p class="fc-label">On your phone · 1 minute</p><p>Copy these into muted words. Full lists per app below.</p>
<div class="chips">{chips_html}</div><a class="fc-link" href="#where">X, Instagram, TikTok, Bluesky: step by step</a></div>
<div class="fc-pc"><p class="fc-label">On your computer · 1 click</p><p>{_ext_line(t)}</p>
<a class="cta" href="{escape(cta_href)}">Add to Chrome, free</a><small>Also for Firefox. No account, nothing leaves your browser.</small></div>
</section>'''


def level_now(t, today=None):
    """Уровень угрозы на сегодня по датам прогноза (28.11): сайт пересобирается каждый день, уровень растёт сам, без мержа."""
    th = (t.get('intel') or {}).get('threat')
    if not th:
        return
    today = (today or date.today()).isoformat()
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


def _ext_line(t):
    from titlepage import in_ext
    if in_ext(t['slug']):
        return 'Pure Spoiler Blocker has a ready list for this title. It blurs matching videos, posts and comments on YouTube, Reddit and X.'
    return ('The ready list for this title comes with the next update of Pure Spoiler Blocker. Until then, add it yourself in about 10 seconds: '
            '“+ Add a game, show, film or anime”, then type the title. It blurs matching videos, posts and comments on YouTube, Reddit and X.')


WD = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']


def weekly_html(t, lang='en', today=None):
    """Еженедельное окно, вариант 1 (Антон 28.11): 7 клеток текущей недели. Только из intel.weekly (цитаты проверены роботом)."""
    from datetime import timedelta
    w = (t.get('intel') or {}).get('weekly')
    if lang != 'en' or not w or w.get('official_day') not in WD:
        return ''
    today = today or date.today()
    mon = today - timedelta(days=today.weekday())
    if w.get('break_until') and _d(w['break_until']) and _d(w['break_until']) > today:
        return (f'<section class="wk1" aria-label="Weekly spoiler window"><p class="fc-label">Weekly · {escape(w.get("platform", ""))}</p>'
                f'<h2>On a break until {_fmt(w["break_until"])}</h2><p class="muted">No new {"chapters" if "manga" in w.get("platform", "").lower() else "episodes"} until then, so the weekly leak cycle is paused too.</p></section>')
    off = WD.index(w['official_day'])
    leak = WD.index(w['leak_day']) if w.get('leak_day') in WD else None
    scan = WD.index(w['scan_day']) if w.get('scan_day') in WD else None
    cells = []
    for i in range(7):
        d = mon + timedelta(days=i)
        # опасные дни: от дня утечек до дня официального выхода (по кругу недели)
        if i == off:
            st, ev = 'official', f'new one on {escape(w.get("platform") or "release")}'
        elif leak is not None and ((leak <= i < off) if leak < off else (i >= leak or i < off)):
            st = 'leaking'
            ev = 'raw scans leak' if scan is not None and i == scan else ('text summaries leak' if i == leak else 'leaks spread')
        else:
            st, ev = 'quiet', 'calm day'
        now = d == today
        cells.append(f'<li class="d-{st}{" now" if now else ""}">{"<i>today</i>" if now else ""}<b>{d.strftime("%a")}</b><span class="dt">{_fmt(d.isoformat())}</span>'
                     f'<span class="st">{ {"official": "Official", "leaking": "Leaking", "quiet": "Quiet"}[st] }</span><span class="ev">{ev}</span></li>')
    safe = f'Safe to open your feed: <b>after you watch or read it on {w["official_day"].capitalize()}</b>.' + (f' Mute from {w["leak_day"].capitalize()}.' if leak is not None else '')
    src = ' · '.join(f'<a href="{escape(x["url"])}" rel="nofollow noopener">{escape(x["host"])}</a>' for x in w.get('sources', []))
    return (f'<section class="wk1" aria-label="Weekly spoiler window"><p class="fc-label">Weekly · {escape(w.get("platform", ""))}</p><h2>This week</h2>'
            f'<ol class="wk1-days">{"".join(cells)}</ol><p class="wk1-safe">{safe}</p><p class="fc-src muted">Sources: {src}</p></section>')


def inject(main_html, t, lang='en', today=None):
    """Ставит прогноз над двумя колонками: заголовок страницы, потом прогноз, потом остальное."""
    chips = re.findall(r'<button class="chip q" type="button">([^<]+)</button>', main_html)
    cta = re.search(r'<a class="cta" href="([^"]+)"', main_html)
    block = render(t, chips, cta.group(1) if cta else '#', lang, today) + weekly_html(t, lang, today)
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
        head = re.sub(r'Spoilers usually start[^.]*\.', f"Spoilers start around {_fmt(th['leaking_from'])}.", head)
        head = re.sub(r'Keep filters on:[^.<]*\.?', f"Keep filters on until {_fmt(th['all_clear'])}.", head)
    head = re.sub(r'<p class="ms-checked[\s\S]*?</p>', '', head)
    return rest.replace('<div class="ms-grid">', head + block + '<div class="ms-grid">', 1)


# ---------- главная: «Опасно на этой неделе» (Антон 28.11: A на компьютере, шкала C + список A на телефоне)
LVN = dict(LEVELS)
EVN = {'world_premiere': 'world premiere', 'review_embargo': 'reviews go live', 'social_embargo': 'first reactions',
       'early_screening': 'early screenings', 'release_country': 'out', 'platform_later': 'later platform'}
MEDIA1 = {'games': 'Game', 'movies': 'Film', 'tv': 'TV show', 'anime': 'Anime'}


def home_rows(titles, href_of, today=None):
    from datetime import timedelta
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
            if abs((_d(x['date']) - rel).days) <= 30 or x['type'] == 'platform_later':
                pl = x.get('place', '')
                if x['type'] == 'platform_later':
                    lab = f"{pl} release"
                elif pl and x['type'] in ('release_country', 'world_premiere'):
                    lab = EVN[x['type']] + (' worldwide' if pl.lower() == 'worldwide' else f' in {pl}')
                else:
                    lab = EVN[x['type']]
                nxt = (_d(x['date']), lab)
                break
        rows.append(dict(name=t['names']['en'], href=href_of(t), media=MEDIA1.get(t['media'], t['media']), rel=rel, lv=th['level'],
                         wh=_d(th['whispers_from']), lk=max(_d(th['leaking_from']), rel - timedelta(days=30)), ek=_d(th['everyone_knows_from']),
                         clear=_d(th['all_clear']), nxt=nxt, pc=any(x['type'] == 'platform_later' for x in it.get('facts', []))))
    order = {'leaking': 0, 'whispers': 1, 'quiet': 2, 'everyone_knows': 3}
    rows.sort(key=lambda r: (order.get(r['lv'], 9), r['rel']))
    return rows


def home_html(rows, today=None):
    from datetime import timedelta
    if not rows:
        return ''
    today = today or date.today()
    f = lambda d: f"{d.strftime('%b')} {d.day}"
    nx = lambda r: f"{f(r['nxt'][0])} · {escape(r['nxt'][1])}" if r['nxt'] else f"all clear {f(r['clear'])}"
    bar = lambda r: ''.join(f'<i class="b-{k}{" on" if k == r["lv"] else ""}"></i>' for k, _ in LEVELS)
    tr = ''.join(
        f'<tr class="lv-{r["lv"]}"><td><a href="{r["href"]}"><b>{escape(r["name"])}</b></a><span class="muted">{r["media"]} · out {f(r["rel"])}</span></td>'
        f'<td><span class="lvl">{LVN[r["lv"]]}</span><span class="bar">{bar(r)}</span></td><td>{nx(r)}</td>'
        f'<td><b>{f(r["clear"])}</b>{"<span class=muted>PC players: later</span>" if r["pc"] else ""}</td><td><a class="hm-go" href="{r["href"]}">Mute it</a></td></tr>'
        for r in rows)
    start = today - timedelta(days=today.weekday()); span = 49
    pct = lambda d: max(0.0, min(100.0, (d - start).days / span * 100))
    axis = ''.join(f'<span style="left:{pct(start + timedelta(days=7 * w)):.2f}%">{f(start + timedelta(days=7 * w))}</span>' for w in range(0, 7, 2))
    tl = ''.join(
        f'<li class="lv-{r["lv"]}"><a href="{r["href"]}"><span class="m-top"><b>{escape(r["name"])}</b><span class="lvl">{LVN[r["lv"]]}</span></span>'
        f'<span class="m-track">' + ''.join(f'<i class="b-{k}" style="left:{pct(a):.2f}%;width:{max(0.0, pct(b) - pct(a)):.2f}%"></i>'
                                          for k, a, b in (('whispers', r['wh'], r['lk']), ('leaking', r['lk'], r['ek']), ('everyone_knows', r['ek'], r['clear'])))
        + f'<em style="left:{pct(today):.2f}%"></em></span><span class="m-next">' + (f'Next: {nx(r)} · all clear {f(r["clear"])}' if r['nxt'] else f'All clear {f(r["clear"])}') + '</span></a></li>'
        for r in rows)
    return f'''<section class="hm-a" aria-labelledby="danger-h"><div class="hm-h"><h2 id="danger-h">Dangerous this week</h2><p class="muted">Updated daily from news and release dates · {f(today)}</p></div>
<table class="hm-table"><thead><tr><th>Title</th><th>Threat now</th><th>Next danger</th><th>All clear</th><th></th></tr></thead><tbody>{tr}</tbody></table>
<div class="hm-m"><p class="m-legend muted"><i class="sw b-whispers"></i>Whispers <i class="sw b-leaking"></i>Leaking <i class="sw b-everyone_knows"></i>Everyone knows</p>
<div class="m-axis">{axis}</div><ul class="m-list">{tl}</ul></div></section>'''
