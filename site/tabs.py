"""Страница тайтла в вкладках (Антон 01.12.2026: «чтобы не было перегружено», макет design/mockups/tabs/ утверждён).
Берёт готовый HTML страницы (titlepage.render_main + forecast.inject + блок стримеров) и раскладывает по схеме:
шапка → карточка быстрых ответов → вкладки (Сейчас / Слова / Стримерам / Вопросы) → справа расширение и похожие.
Ничего не выдумывает: каждая клетка карточки строится из уже существующих данных страницы. Не нашёл метку → страница без изменений."""
import re
from html import escape
import episodes

E = lambda s: escape(str(s), quote=True)
DEF = {'vd_rel': 'Release', 'vd_notset': 'Not set', 'vd_out': 'Out', 'tab_now': 'Now', 'tab_words': 'Words to mute', 'tab_streamers': 'Streamers and mods', 'tab_faq': 'Questions',
       'vd_threat': 'Threat now', 'vd_clear': 'All clear', 'vd_credits': 'Post-credits scene', 'vd_yes': 'Yes', 'vd_cr_only': '{fmt} only', 'vd_no': 'No',
       'vd_details': 'Details', 'src_h': 'Sources and how we checked', 'vd_label': 'Quick answers', 'tabs_label': 'Page sections'}


DEEP_ORDER = ('words', 'now', 'faq', 'streamers')


def _cut(s, start, end=None, incl_end=True):
    """Кусок s от маркера start до маркера end (end включается). None если метки нет."""
    i = s.find(start)
    if i < 0: return None
    if end is None: return s[i:]
    j = s.find(end, i + len(start))
    if j < 0: return None
    return s[i:j + (len(end) if incl_end else 0)]


def restructure(main_html, t, lang, M, S_fmt=None, deep=None):
    """deep: куски глубокой страницы (site/deep.py page()) — тогда вкладки Now / Words / Questions берутся из неё, а не из общего шаблона."""
    g = lambda k: M.get(k) or DEF[k]
    head_end = main_html.find('<div class="ms-grid">')
    if head_end < 0: return main_html
    top = re.search(r'<div class="ms-top">[\s\S]*?</div>\s*', main_html)
    credits = re.search(r'<section id="credits"[\s\S]*?</section>', main_html)
    where = re.search(r'<section id="where"[\s\S]*?</section>', main_html)
    words = re.search(r'<section id="mute-words"[\s\S]*?</section>', main_html)
    read = _cut(main_html, '<div class="ms-read">', '\n </div>\n</div>\n<aside class="ms-rail">', incl_end=False)
    cover = _cut(main_html, '<div class="cv cv-', '\n <div class="t-date ms-dates-card"', incl_end=False)
    dates = _cut(main_html, '<div class="t-date ms-dates-card"', '\n <div class="t-ext ms-ext"', incl_end=False)
    ext = _cut(main_html, '<div class="t-ext ms-ext"', '\n <nav class="t-rel ms-rel"', incl_end=False)
    rel = _cut(main_html, '<nav class="t-rel ms-rel"', '</nav>')
    if not (top and where and words and read and cover and dates and ext and rel):
        print('tabs: нет метки у', t['slug'], lang, '— страница без вкладок'); return main_html
    read_inner = read[len('<div class="ms-read">'):]
    faq = re.search(r'<section id="faq">[\s\S]*?</section>', read_inner)
    read_rest = read_inner.replace(faq.group(0), '', 1) if faq else read_inner

    # прогноз (только EN): забираем уровень и дату, из блока убираем колонку «угроза» и план «телефон/компьютер»
    fc = re.search(r'<section class="fc"[\s\S]*?</section>', main_html)
    fc_html = fc.group(0) if fc else ''
    level_txt = scale_i = clear_date = ''
    if fc_html:
        m = re.search(r'<p class="fc-level">([^<]*)</p>', fc_html); level_txt = m.group(1) if m else ''
        ol = re.search(r'<ol class="fc-scale"[\s\S]*?</ol>', fc_html)
        lis = re.findall(r'<li( class="on")?>', ol.group(0)) if ol else []
        scale_i = [i for i, x in enumerate(lis) if x]
        m = re.search(r'<p class="fc-date">([^<]*)</p>', fc_html); clear_date = m.group(1) if (m and 'data-nd="1"' not in fc_html) else ''
        why = re.search(r'<p class="fc-why">[\s\S]*?</p>', fc_html)
        fc_html = re.sub(r'<div class="fc-now">[\s\S]*?</div>\n?', '', fc_html, count=1)
        fc_html = fc_html.replace('<section class="fc"', '<section class="fc fc2"', 1)
    wk = re.search(r'<section class="wk1"[\s\S]*?</section>', main_html)
    src = re.search(r'<p class="fc-src muted">[\s\S]*?</p>', main_html)
    st = re.search(r'<div class="st-block">[\s\S]*?</a></div>', main_html)

    # карточка быстрых ответов
    cells = []
    if level_txt:
        n = len(lis)
        bars = ''.join(f'<i{" class=on" if i == (scale_i[0] if scale_i else -1) else ""}></i>' for i in range(n))
        cells.append(f'<div class="ms-vd-lv"><p class="ms-vk">{E(g("vd_threat"))}</p><p class="ms-vv">{E(level_txt)}</p><div class="ms-vbars" aria-hidden="true">{bars}</div></div>')
    if not level_txt:                                    # шаблон (01.12): карточка ответов есть у КАЖДОЙ страницы; нет прогноза → хотя бы дата выхода
        rd = t['release'].get('date')
        if rd and S_fmt:
            from datetime import date as _date
            dd = _date.fromisoformat(rd)
            cells.append(f'<div class="ms-vd-rel"><p class="ms-vk">{E(g("vd_out") if dd <= _date.today() else g("vd_rel"))}</p><p class="ms-vv">{E(S_fmt(dd, year=dd.year != _date.today().year))}</p></div>')
        elif not rd:
            cells.append(f'<div class="ms-vd-rel"><p class="ms-vk">{E(g("vd_rel"))}</p><p class="ms-vv">{E(g("vd_notset"))}</p></div>')
    if clear_date:
        cells.append(f'<div><p class="ms-vk">{E(g("vd_clear"))}</p><p class="ms-vv">{E(clear_date)}</p></div>')
    c = (t.get('intel') or {}).get('credits')
    if credits and c and c.get('mid') is not None and c.get('post') is not None:
        yes = (c['mid'] + c['post']) > 0
        sure = c.get('status') == 'confirmed'
        only = (t.get('credits_check') or {}).get('only_in') if yes else None   # 26.12: не во всех залах
        note = E(g('vd_cr_only').format(fmt=only)) + ' · ' if only else ''
        cells.append(f'<div><p class="ms-vk">{E(g("vd_credits"))}</p><p class="ms-vv">{E(g("vd_yes") if yes else g("vd_no"))}</p>'
                     f'<p class="ms-vs">{note}<a href="#credits">{E(g("vd_details"))}</a></p></div>')
    if S_fmt:                                           # «следующая серия»: из data/episodes.json (робот tools/episodes.mjs)
        ep = episodes.cell(t['slug'], S_fmt, M, lang)
        if ep: cells.append(ep)
    if deep and deep.get('cells'):                      # у глубокой страницы карточка может быть своя (фильм: когда первые показы, кино, Netflix)
        cells = [f'<div><p class="ms-vk">{E(c[0])}</p><p class="ms-vv">{E(c[1])}</p>' + (f'<p class="ms-vs">{E(c[2])}</p>' if len(c) > 2 else '') + '</div>' for c in deep['cells']]
    verdict = f'<section class="ms-vd" aria-label="{E(g("vd_label"))}" data-n="{len(cells)}">{"".join(cells)}</section>' if cells else ''

    # вкладки
    now_parts = [(why.group(0).replace('class="fc-why"', 'class="fc-why muted"') if fc_html and why else ''), fc_html, wk.group(0) if wk else '',
                 credits.group(0) if credits else '', dates,
                 (f'<details class="ms-more"><summary>{E(g("src_h"))}</summary>{src.group(0)}</details>' if src else '')]
    panes = [('now', g('tab_now'), ''.join(now_parts)),
             ('words', g('tab_words'), words.group(0) + where.group(0))]   # 02.01.2027: сначала что скрыть, потом куда вставить
    if st: panes.append(('streamers', g('tab_streamers'), st.group(0)))
    panes.append(('faq', g('tab_faq'), (faq.group(0) if faq else '') + '<div class="ms-read">' + read_rest + '</div>'))
    if deep:                                            # 02.01.2027: глубокая страница
        qa = ''.join(f'<details open><summary>{E(q)}</summary><p>{E(a)}</p></details>' for q, a in deep['faq'])
        own = {'now': deep['now'], 'words': deep['words'],
               'streamers': (st.group(0) if st else '') + f'<section class="ms-where dp dp-mods">{deep["mods"]}</section>',
               'faq': f'<section id="faq" class="dp"><h2>{E(deep["faq_h"])}</h2><div class="t-faq">{qa}</div></section>' + deep['how']}
        names = {k: lab for k, lab, _ in panes}; names['now'] = deep.get('tab_now') or names['now']
        panes = [(k, names[k], own[k]) for k in DEEP_ORDER if k in names]   # действие (слова) первым и на компьютере: лид обещает «фразы ниже»
    tabbar = f'<div class="ms-tabs ms-ptabs" role="tablist" aria-label="{E(g("tabs_label"))}">' + ''.join(
        f'<button role="tab" type="button" id="ptab-{k}" aria-controls="ppane-{k}" aria-selected="{"true" if i == 0 else "false"}"{"" if i == 0 else " tabindex=\"-1\""}>{E(lab)}</button>'
        for i, (k, lab, _) in enumerate(panes)) + '</div>'
    body = ''.join(f'<div role="tabpanel" class="ms-pane" id="ppane-{k}" aria-labelledby="ptab-{k}"{"" if i == 0 else " hidden"}>{html}</div>' for i, (k, _, html) in enumerate(panes))
    phone = ('<script>(function(){if(location.hash||!matchMedia("(max-width:820px)").matches)return;var a=document.getElementById("ptab-words"),b=document.getElementById("ptab-now");'
             'if(!a||!b)return;b.setAttribute("aria-selected","false");b.tabIndex=-1;a.setAttribute("aria-selected","true");a.tabIndex=0;'
             'document.getElementById("ppane-now").hidden=true;document.getElementById("ppane-words").hidden=false})()</script>')
    return (top.group(0) + f'<div class="ms-grid">\n<div class="ms-col">\n{verdict}{tabbar}{body}{phone}\n</div>\n'
            f'<aside class="ms-rail">\n {cover}\n {ext}\n {rel}\n</aside>\n</div>')
