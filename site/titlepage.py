"""Страница тайтла нового сайта (шаг 3). Вид = утверждённый дизайн A (style.css + title.css, 18.11),
плюс модули MVP: BLUF, таблица дат со статусом, блок соцсетей (X очередью, строкой, корни), сверка, соседи, @graph.
Тексты: i18n/title.<язык>.json (общие), i18n/ms-title.json (новые строки), data/titles/<slug>.json (свои)."""
import datetime as dt, json, re
from html import escape as _e
from pathlib import Path
import deep
import tested

R = Path(__file__).resolve().parent.parent
try:   # 02.12.2026: ссылка-приглашение «site» в Telegram-канал (только uk-страницы)
    _CL = json.loads((R / 'data/channel-links.json').read_text(encoding='utf-8'))
    TG_SITE, TG_PL = _CL.get('site', ''), _CL.get('site_pl', '')
except (OSError, ValueError):
    TG_SITE = TG_PL = ''
# Тайтлы с готовым списком ВНУТРИ расширения (28.11, Антон: «чтобы синхронизировалось везде»). Новые тайтлы сайта
# попадают в расширение только со следующей версией — до тех пор страница честно говорит «добавь вручную».
try:
    EXT = set(json.loads((R / 'data/extension-lists.json').read_text(encoding='utf-8'))['slugs'])
except Exception:
    EXT = None   # файла нет — считаем, что в расширении есть всё (как было до 28.11)
in_ext = lambda slug: EXT is None or slug in EXT
EN_S = json.loads((R / 'i18n/title.en.json').read_text(encoding='utf-8'))   # запасные строки для языков без перевода
MS = json.loads((R / 'i18n/ms-title.json').read_text(encoding='utf-8'))['strings']
TYPE = {'games': 'VideoGame', 'movies': 'Movie', 'tv': 'TVSeries', 'anime': 'TVSeries'}
CH = 'https://chromewebstore.google.com/detail/aloilpojkoblacapdlknacjiljgjibng?utm_source=mutespoilers&utm_medium=title&utm_campaign='
FF = 'https://addons.mozilla.org/firefox/addon/pure-mute/?utm_source=mutespoilers&utm_medium=title&utm_campaign='


def esc(s): return _e(str(s), quote=True)
DISCORD_INVITE = 'https://discord.com/oauth2/authorize?client_id=1581049047458906235&amp;scope=bot+applications.commands&amp;permissions=32'   # 11.12: бот MuteSpoilers
DISCORD_LANGS = {'ru', 'uk', 'pl', 'pt-BR'}   # языки, где есть /<lang>/discord/


# 06.12.2026, Антон: ссылку на Telegram-канал выделить и на телефоне поднять выше (порядок в ms.css). uk и pl (из Польши больше всего кликов из поиска).
TG_CARD = {
    'uk': lambda: (f'<a class="ms-tgc" href="{esc(TG_SITE)}" rel="noopener"><b>Де спойлер? у Telegram</b>Пишемо, коли виходять рецензії, ранні покази й зливи, і до якої дати не сидіти в соцмережах →</a>' if TG_SITE else ''),
    'pl': lambda: (f'<a class="ms-tgc" href="{esc(TG_PL)}" rel="noopener"><b>Gdzie spoiler? na Telegramie</b>Piszemy, kiedy wychodzą recenzje, wczesne pokazy i przecieki, i do kiedy lepiej nie wchodzić w social media →</a>' if TG_PL else ''),
}


def fmt(S, d, long=False, year=False):
    m = (S['months'] if long else S['months_s'])[d.month - 1]
    return S['date_l' if year else 'date_s'].format(d=d.day, m=m, y=d.year)


def chips(ws, cls='chip'):
    return '<div class="chips">' + ''.join(f'<button class="{cls}" type="button">{esc(w)}</button>' for w in ws) + '</div>'


def mods_body(t, M, name, P):
    """Discord и Reddit: сначала бот MuteSpoilers (одна команда), ниже готовые файлы для тех, кто ставит фильтры руками (11.12)."""
    return (f'<div class="ms-bot"><p>{esc(M["mods_bot"].format(name=name))}</p>'
            f'<p class="ms-bot-act"><a class="ms-btn" href="{DISCORD_INVITE}" rel="noopener">{esc(M["mods_bot_btn"])}</a> '
            f'<a href="{P}/discord/">{esc(M["mods_bot_more"])}</a></p></div>'
            f'<p>{esc(M["mods"])}</p><p class="muted">{esc(M["mods_how"])}</p>'
            f'<p><a href="/lists/{t["slug"]}/discord.txt">Discord AutoMod</a> · <a href="/lists/{t["slug"]}/reddit-automod.yaml">Reddit AutoModerator</a> · <a href="/lists/{t["slug"]}/ublock.txt">uBlock Origin</a></p>')


def mods_short(t, name):
    """То же для глубокой страницы (только EN): без общих объяснений, они есть на /discord/ и в самих файлах."""
    f = f'/lists/{t["slug"]}'
    return (f'<h2>Your own server or subreddit</h2><p>Type <b>/protect {esc(name)}</b> in our free Discord bot, or take a ready file for your mod tools.</p>'
            f'<p class="ms-bot-act"><a class="ms-btn" href="{DISCORD_INVITE}" rel="noopener">Add the bot</a> <a href="/discord/">About the bot</a></p>'
            f'<p><a href="{f}/discord.txt">Discord AutoMod</a> · <a href="{f}/reddit-automod.yaml">Reddit AutoModerator</a> · <a href="{f}/ublock.txt">uBlock Origin</a></p>')


def gen_texts(t, lang, S, name):
    """Общие тексты по типу + свои тексты тайтла (свои важнее). Как в старом gen-title.py."""
    L = t['legacy']
    kind = L.get('tmpl') or {'movie': 'film'}.get(L.get('kind', 'film'), L.get('kind', 'film'))
    gen = json.loads(json.dumps(S['gen'][kind]).replace('{name}', name.replace('"', '\\"')))
    if not t['release'].get('date'):
        gen = {**gen, **{k[3:]: v for k, v in gen.items() if k.startswith('nd_')}}
    return kind, {**gen, **t['texts'][lang]}


def render_main(t, lang, S, titles, path_of_title, today=None):
    today = today or dt.date.today()
    M = MS.get(lang, MS['en'])
    name = t['names'].get(lang) or t['names']['en']
    kind, u = gen_texts(t, lang, S, name)
    P = f'/{lang.lower()}' if lang in DISCORD_LANGS else ''
    rel = t['release']
    d = dt.date.fromisoformat(rel['date']) if rel.get('date') else None
    first = dt.date.fromisoformat(rel['first_anywhere']) if rel.get('first_anywhere') else None
    start = min(d, first) if d and first else d
    words_a = tested.faq_words(t['words'][lang], S)          # 02.01.2027: ответ «какие слова скрыть» собирается из списка, а не пишется руками
    tok0 = (lambda x: x.replace('{D}', fmt(S, d, True, True)).replace('{D0}', fmt(S, d, True))) if d else (lambda x: x)
    tok = lambda x: tok0(x).replace('{WORDS}', words_a)
    full = fmt(S, d, False, True) if d else ''
    keep = u.get('keep_val', S['keep_season'] if t.get('season') and t['season'].get('every') else S['keep_val'])
    conf = rel.get('status') == 'confirmed'
    st = lambda ok: f'<span class="ms-st{" ok" if ok else ""}">{esc(M["st_conf"] if ok else M["st_est"])}</span>'

    # BLUF: свой лид + одно предложение из подтверждённых полей (без свободной генерации)
    if (t.get('run') or {}).get('state') == 'ended':
        bluf_tail = M['bluf_end']
    elif not d:
        bluf_tail = M['bluf_nd']
    elif today >= d:
        bluf_tail = M['bluf_out'].format(date=full, keep=keep)
    else:
        bluf_tail = M['bluf_soon'].format(date=full, **{'from': fmt(S, start - dt.timedelta(days=4)), 'keep': keep})

    # таблица дат (#release-timeline)
    rows = []
    if d:
        if first and first < d:
            rows.append((M['ev_first'], fmt(S, first, False, True), st(conf)))
            rows.append((M['ev_us'], full, st(conf)))
        else:
            rows.append((S['l_out'] if today >= d else S['l_release'], full, st(conf)))
        if today < d:
            rows.append((S['l_from'], '~' + fmt(S, start - dt.timedelta(days=4)), st(False)))
        else:
            rows.append((S['l_now'], S['now_val'], ''))
    else:
        rows.append((S['l_now'], S['nd_now_' + kind] if ('nd_now_' + kind) in S else S['now_val'], ''))
    rows.append((S['l_keep'], keep, ''))
    table = ('<table class="ms-dates"><thead><tr><th scope="col">' + esc(M['t_event']) + '</th><th scope="col">' + esc(M['t_date']) +
             '</th><th scope="col">' + esc(M['t_status']) + '</th></tr></thead><tbody>' +
             ''.join(f'<tr><th scope="row">{esc(a)}</th><td>{esc(b)}</td><td>{c}</td></tr>' for a, b, c in rows) + '</tbody></table>')
    bar = ''
    if d and not (today >= d and (today - d).days > 45):
        lo, hi = start - dt.timedelta(days=17), d + dt.timedelta(days=28)
        sp = (hi - lo).days
        pc = lambda x: round(min(max((x - lo).days, 0), sp) / sp * 100)
        a, b = start - dt.timedelta(days=4), d + dt.timedelta(days=14)
        mark = min(max(today, lo), hi) if today >= d else d
        bar = (f'<div class="t-bar" aria-hidden="true"><span style="left:{pc(a)}%;width:{max(pc(b) - pc(a), 2)}%"></span><i style="left:{pc(mark)}%"></i></div>'
               f'<div class="t-scale" aria-hidden="true"><span>{fmt(S, lo)}</span><span>{fmt(S, mark)}</span><span>{fmt(S, hi)}</span></div>')
    src = (f' · <a href="{esc(rel["source"])}" rel="nofollow">{esc(M["src"])}</a>' if rel.get('source') else '') if conf else ' · ' + esc(M['unconf'])
    checked = esc(M['checked'].format(date=fmt(S, dt.date.fromisoformat(t['checked']), False, True))) if t.get('checked') else ''

    # Сцена после титров (29.11): только «да/нет и сколько», без содержания; источники — имена сайтов без ссылок
    credits_html, cr_answer, cr_sure = '', '', False
    if t['media'] == 'movies' or t['legacy'].get('tmpl') == 'film':
        CS = {k: S.get(k) or EN_S.get(k) for k in ('cr_q', 'cr_yes', 'cr_none', 'cr_out', 'cr_soon', 'cr_src', 'cr_one', 'cr_only')}
        c = (t.get('intel') or {}).get('credits')
        if c and (first or d) and (today < (first or d) or (c.get('checked') or '') < (first or d).isoformat()): c = None   # 12.12: ответ про сцену после титров считается, только если проверен в день первого показа или позже (у Doomsday «да» до выхода оказалось про сцену Человека-паука)
        if c and (c.get('mid') or 0) + (c.get('post') or 0) > 0:
            cr_answer = CS['cr_yes'].format(mid=c.get('mid') if c.get('mid') is not None else '?', post=c.get('post') if c.get('post') is not None else '?')
        elif c and c.get('mid') == 0 and c.get('post') == 0:
            cr_answer = CS['cr_none']
        only = (t.get('credits_check') or {}).get('only_in')   # 26.12: сцену показывают не во всех залах (Doomsday: только Infinity Vision)
        if cr_answer and only and (c.get('post') or 0) > 0: cr_answer += ' ' + CS['cr_only'].format(fmt=only)
        cr_sure = bool(cr_answer) and c.get('status') == 'confirmed'   # два разных сайта; с одним — честно говорим и в заголовок не выносим
        if cr_answer and not cr_sure: cr_answer_shown = cr_answer + ' ' + CS['cr_one']
        else: cr_answer_shown = cr_answer
        cr_text = cr_answer_shown or (CS['cr_soon'].format(date=fmt(S, d, False, True)) if d and today < d else CS['cr_out'])
        cr_src = f' <small class="muted">{esc(CS["cr_src"].format(hosts=", ".join(x["host"] for x in c.get("sources", []))))}</small>' if cr_answer else ''
        credits_html = f'<section id="credits" class="ms-credits"><h2>{esc(CS["cr_q"].format(name=name))}</h2><p>{esc(cr_text)}{cr_src}</p></section>'

    dp = deep.page(t, lang, {**MS['en'], **M}, name, 'https://mutespoilers.com' + path_of_title(t, lang), credits_html)   # 02.01.2027: глубокая страница (data/deep), свой текст вместо общего

    # слова (02.01.2027): главный список = название и его написания. «Название + ending» убрали: на 3471 живом заголовке ловит 1%
    W = t['words'][lang]
    basic, names, line = W['basic'], W.get('balanced', []), tested.line(W)
    nm = (f'<details class="t-group ms-names"><summary><b>{esc(S["names_h"])}</b> <span class="muted">{esc(S["names_sub"])}</span></summary>{chips(names)}'
          f'<button class="copyall ghost" type="button">{esc(S["copy_names"])}</button></details>') if names else ''

    # блок соцсетей: вкладки, на телефоне идёт первым действием
    mail = 'mailto:?subject=' + re.sub(' ', '%20', 'Pure Spoiler Blocker') + '&body=' + (CH + t['slug']).replace('&', '%26').replace('?', '%3F').replace('=', '%3D')
    queue = (f'<div class="ms-queue" data-key="ms:{t["slug"]}:{lang}" data-done="{esc(M["x_done"])}">' + chips(basic, 'chip q') +
             f'<p class="ms-qline"><span class="ms-count" aria-live="polite"></span> <button type="button" class="ms-reset">{esc(M["x_reset"])}</button></p></div>')
    one = lambda ws: f'<p class="ms-line">{esc(ws)}</p><button class="copyall ms-copyline" type="button" data-text="{esc(ws)}">{esc(M["copy_line"])}</button>'
    tabs = [
        ('x', 'X', f'<p>{S["plat_x"]}</p><p class="muted">{esc(M["x_how"])}</p>'),
        ('threads', 'Threads · Instagram', f'<p>{S["plat_threads"]}</p><p class="muted">{esc(M["line_how"])}</p>' + one(line)),
        ('tiktok', 'TikTok', f'<p>{S["plat_tiktok"]}</p><p class="muted">{esc(M["tt_how"])}</p>' + one(', '.join(basic))),
        ('bluesky', 'Bluesky', f'<p>{esc(M["bsky"])}</p><p class="muted">{esc(M["x_how"]).replace("X", "Bluesky")}</p>'),
        ('mods', 'Discord · Reddit', mods_body(t, M, name, P)),
        ('youtube', 'YouTube', f'<p><b data-no="{esc(S["no_mute"])}">YouTube</b> {S["plat_youtube"]}</p><p>{esc(M["yt_more"])}</p>'
                               f'<a class="ms-mail" href="{esc(mail)}">{esc(M["send_pc"])}</a>'),
    ]
    tabbar = '<div class="ms-tabs" role="tablist">' + ''.join(
        f'<button role="tab" type="button" id="tab-{k}" aria-controls="pane-{k}" aria-selected="{"true" if i == 0 else "false"}"{"" if i == 0 else " tabindex=\"-1\""}>{esc(lab)}</button>'
        for i, (k, lab, _) in enumerate(tabs)) + '</div>'
    panes = ''.join(f'<div role="tabpanel" id="pane-{k}" aria-labelledby="tab-{k}"{"" if i == 0 else " hidden"}>{body}</div>' for i, (k, _, body) in enumerate(tabs))
    where = (f'<section id="where" class="ms-where"><h2>{esc(S["where_h"])}</h2><p class="muted">{esc(M["where_sub"])}</p>{tabbar}{panes}'
             f'<p class="ms-also muted"><b>Reddit</b> {S["plat_reddit"]}</p></section>')
    words = (f'<section id="mute-words" class="ms-words"><h2>{esc(S["words_h"])}</h2><p>{esc(S["w_why"])}</p><p class="muted">{esc(S["w_intro"])}</p>{queue}'
             f'<p class="dp-act"><button class="copyall ms-copyline" type="button" data-text="{esc(line)}">{esc(M["copy_line"])}</button> '
             f'<button type="button" class="ms-share" data-ok="{esc(S["copied"])}">{esc(M["share"])}</button></p>{nm}</section>')
    own = None if dp else tested.section(t, lang, S, M, name, nm)      # есть проверка на этом языке: таблица с числами вместо голого списка
    if own: words, where = own[0], own[1] or where

    # соседи (модуль 8): тот же тип, ближайшие даты
    def near(o):
        od = o['release'].get('date')
        return (0 if o['media'] == t['media'] else 1, abs((dt.date.fromisoformat(od) - d).days) if (od and d) else 9999, o['slug'])
    others = sorted((o for o in titles if o['slug'] != t['slug'] and lang in o['words'] and lang in o['texts']), key=near)[:5]
    rel_html = ''.join(f'<a href="{path_of_title(o, lang)}">{esc(o["names"].get(lang) or o["names"]["en"])}'
                       + (f' · {esc(fmt(S, dt.date.fromisoformat(o["release"]["date"])))}' if o['release'].get('date') else '') + '</a>' for o in others)

    faq = [(tok(q), tok(a)) for q, a in u.get('faq', [])]
    faq_html = ''.join(f'<details><summary>{esc(q)}</summary><p>{esc(a)}</p></details>' for q, a in faq)
    secs = u.get('sections', [])
    sec_html = ''.join(f'<section id="{x["id"]}"><h2>{esc(x["h"])}</h2>{tok(x["html"])}</section>' for x in secs)
    sec_nav = ''.join(f'<a href="#{x["id"]}">{esc(x["nav"])}</a>' for x in secs)
    # 26.12 (Антон «1 и 2 делай»): клики из поиска шли с «how to avoid … spoilers», поэтому заголовок всегда об этом;
    # ответ про сцену после титров остаётся своим блоком ниже и в вопросах для Google (было с 09.12 в заголовке)
    h1_tpl = S['h1']
    if dp: name_h = dp['h1']
    else: name_h = name
    h1 = h1_tpl.format(name=name_h)
    # 02.12: одно очень длинное слово («Сверхэкипированный») рвалось на телефоне — такому заголовку шрифт меньше
    h1_cls = ' class="h1-long"' if max((len(w) for w in re.split(r'\s+', h1)), default=0) > 15 else ''
    h1_html = re.sub('([«„《]?)\x00([»”》]?)', lambda m: ('<span class="nowrap">' if len(name_h) <= 24 else '<span>') + m.group(1) + esc(name_h) + m.group(2) + '</span>', esc(h1_tpl.format(name='\x00')))
    cover = re.sub(r'\s?:\s', ':<br>', esc(name), count=1)
    kicker = u.get('kicker', S['kicker_film']).format(date=full.upper()).rstrip(' ·')
    cover_tag = u.get('cover_tag', S['cover_tag_film']).format(date=full.upper()).rstrip(' ·')
    lead_html = f'{u["lead"]} {esc(bluf_tail)}'
    ext_p = (S["ext_p"] if in_ext(t["slug"]) or "ext_p_new" not in S else S["ext_p_new"]).format(name=esc(name))
    if dp: kicker, lead_html, ext_p, checked, src = dp['kicker'].upper(), dp['lead'], dp['ext'], '', ''

    # «что не поймает ни один фильтр»: на страницах с проверкой только своё, общие два совета стояли слово в слово на всех страницах
    miss_html = (f'<section id="miss"><h2>{esc(S["miss_h"])}</h2><p>{esc(u["unknown"])}</p></section>' if own else
                 f'<section id="miss"><h2>{esc(S["miss_h"])}</h2><div class="t-miss"><div><b>{S["miss1_b"]}</b>{S["miss1"]}</div><div><b>{S["miss2_b"]}</b>{esc(u["unknown"])}</div><div><b>{S["miss3_b"]}</b>{S["miss3"]}</div></div></section>')
    main = f'''<div class="ms-grid">
<div class="ms-col">
 <div class="ms-top">
  <p class="t-kicker">{esc(kicker)}</p>
  <h1{h1_cls}>{h1_html}</h1>
  <p {"data-dp " if dp else ""}class="t-lead ms-bluf">{lead_html}</p>
  <a class="ms-jump" href="#get-ext">{esc(M["jump_ext"])}</a>
  <p class="ms-checked muted">{checked}{src}</p>
 </div>
 {credits_html}
 {words}
 {where}
 <div class="ms-read">
  <section id="why"><h2>{esc(u["why_h"])}</h2>{tok(u["why"])}</section>
  {sec_html}
  {miss_html}
  {f'<section id="faq"><h2>{esc(S["faq_h"])}</h2><div class="t-faq">{faq_html}</div></section>' if faq else ''}
 </div>
</div>
<aside class="ms-rail">
 <div class="cv cv-{t["legacy"].get("kind", "film")} ms-cv" aria-hidden="true"><div class="cv-tag"><i></i>{esc(cover_tag)}</div><div class="cv-h">{cover}</div><div class="cv-line">{esc(u["cover_line"])} <span class="cv-bar" data-t="{esc(S["click"])}"></span></div></div>
 <div class="t-date ms-dates-card" id="release-timeline">{table}{bar}</div>
 <div class="t-ext ms-ext" id="get-ext"><h3>{esc(S["ext_h"])}</h3>
  <div class="t-demo">{esc(u["demo"])}<span class="veil">{S["ext_veil"].format(name=esc(name))}</span></div>
  <p>{ext_p}</p>
  <a class="cta" href="{CH}{t["slug"]}">{esc(S["cta"])}</a>
  <small>{S["ext_small"].replace("<a>", f'<a href="{FF}{t["slug"]}">')}</small>
  <p class="ms-ext-phone"><a class="cta ms-ff-android" href="{FF}{t["slug"]}-android" hidden>{esc(M["ff_android"])}</a><a class="ms-mail" href="{esc(mail)}">{esc(M["send_pc"])}</a></p></div>
 {TG_CARD.get(lang, lambda: '')()}
 <nav class="t-rel ms-rel" aria-label="{esc(M["more"])}"><p class="t-kicker">{esc(M["more"])}</p>{rel_html}</nav>
</aside>
</div>'''
    # JSON-LD @graph: крошки + произведение (sameAs Wikidata) + страница. FAQPage только если вопросы свои у тайтла.
    page_title, page_desc, faq_ld = u.get('title', h1), tok(u['desc']), (faq if 'faq' in t['texts'][lang] else [])
    # 02.12.2026 (Search Console: тайтлы на 7-й позиции почти без кликов): в описании для поиска — наши даты, которых нет у других:
    # когда начнутся спойлеры и с какого дня снова безопасно. Только пока прогноз действует и есть перевод строки.
    th = (t.get('intel') or {}).get('threat') or {}
    Ml = MS.get(lang, {})
    if th.get('leaking_from') and th.get('all_clear') and 'desc_fc_soon' in Ml and today.isoformat() < th['all_clear']:
        lf, ac = dt.date.fromisoformat(th['leaking_from']), dt.date.fromisoformat(th['all_clear'])
        page_desc = (Ml['desc_fc_soon'] if today < lf else Ml['desc_fc_now']).format(name=name, clear=fmt(S, ac, True), **{'from': fmt(S, lf, True)})
    if dp: page_title, page_desc, faq_ld = dp['title'], dp['desc'], dp['faq']
    if cr_answer and cr_sure:   # ответ подтверждён двумя сайтами — в вопросы для Google
        faq_ld = list(faq_ld) + [((S.get('cr_q') or EN_S['cr_q']).format(name=name), cr_answer)]
    if dp: dp['mods'], dp['faq_h'] = mods_short(t, name), S['faq_h']
    return main, dict(h1=h1, desc=page_desc, title=page_title, faq=faq_ld,
                      name=name, release=(rel.get('date') if conf else None), deep=dp)


def jsonld(t, lang, info, url, crumbs, base):
    work = {'@type': TYPE[t['media']] if not (t['media'] == 'anime' and t['legacy'].get('kind') == 'film') else 'Movie',
            '@id': f'{base}/{t["media"]}/{t["slug"]}/#work', 'name': t['names'].get('en')}
    if t.get('wikidata'): work['sameAs'] = [f'https://www.wikidata.org/wiki/{t["wikidata"]}']
    if info['release']: work['datePublished'] = info['release']
    page = {'@type': 'WebPage', '@id': url + '#page', 'url': url, 'name': info['title'], 'description': info['desc'], 'inLanguage': lang,
            'about': {'@id': work['@id']}, 'datePublished': t.get('published'), 'dateModified': t.get('modified') or t.get('published'),
            'publisher': {'@type': 'Organization', 'name': 'mutespoilers', 'url': base + '/'}}
    bc = {'@type': 'BreadcrumbList', 'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': n, 'item': base + h} for i, (n, h) in enumerate(crumbs)]}
    g = [bc, work, page]
    if info['faq']:
        g.append({'@type': 'FAQPage', 'inLanguage': lang, 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in info['faq']]})
    return json.dumps({'@context': 'https://schema.org', '@graph': g}, ensure_ascii=False)
