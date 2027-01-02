#!/usr/bin/env python3
"""Станок нового сайта mutespoilers.com (шаг 2 переезда). Старый сайт github.io НЕ трогает.

Читает data/titles/*.json + data/vocab.json + i18n/title.<язык>.json, пишет готовый сайт в dist/:
  /{media}/{slug}/ (EN в корне), /{lang}/{media}/{slug}/, хабы /{media}/, главную (пока простая),
  robots.txt, sitemap.xml (индекс) + sitemap-{lang}.xml, _headers (pages.dev закрыт от Google), _redirects.
Запуск: pip install jinja2 && python3 site/build.py
Дизайн и модули карточки — шаги 3–5 (по скиллу pure-design). Здесь только адреса и структура.
"""
import json, re, shutil, sys
from pathlib import Path
from xml.sax.saxutils import escape
from jinja2 import Environment, FileSystemLoader, StrictUndefined
sys.path.insert(0, str(Path(__file__).resolve().parent))
import titlepage
import indexing
import exports
import forecast
import places as PL   # 03.12: места на языке страницы
import tabs
import streamers
import home22   # дизайн 22 (04.12.2026): шапка с меню и главная

R = Path(__file__).resolve().parent.parent
SITE = R / 'site'
DIST = R / 'dist'
C = json.loads((SITE / 'config.json').read_text(encoding='utf-8'))
BASE = C['base']
LABELS = {x['code']: x['label'] for x in json.loads((R / 'data/title-words.json').read_text(encoding='utf-8'))['langs']}
HUBS = json.loads((R / 'i18n/ms-hubs.json').read_text(encoding='utf-8'))['strings']
GUIDES = json.loads((SITE / 'content/guides.json').read_text(encoding='utf-8'))
PAGES = json.loads((SITE / 'content/pages.json').read_text(encoding='utf-8'))
# 02.12.2026: углубление тонких страниц (календарь, главная, /extension/) — блоки и вопросы внизу, старые тексты не тронуты
DEPTH = json.loads((SITE / 'content/depth.json').read_text(encoding='utf-8'))


def depth_kw(slug, lang):
    d = DEPTH.get(slug, {}).get(lang)
    if not d:
        return {'depth': None, 'depth_ld': ''}
    ld = {'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in d.get('faq', [])]}
    return {'depth': d, 'depth_ld': json.dumps(ld, ensure_ascii=False).replace('</', '<\\/')}
FACTS = json.loads((R / 'data/facts.json').read_text(encoding='utf-8'))
VOCAB = json.loads((R / 'data/vocab.json').read_text(encoding='utf-8'))['vocab']
env = Environment(loader=FileSystemLoader(SITE / 'templates'), autoescape=True, undefined=StrictUndefined,
                  trim_blocks=True, lstrip_blocks=True)


def ucode(lang):            # код в адресе: pt-BR -> pt-br
    return lang.lower()


def prefix(lang):           # EN в корне, остальные /{lang}/
    return '' if lang == 'en' else f'/{ucode(lang)}'


def S(lang):
    p = R / 'i18n' / f'title.{lang}.json'
    return json.loads(p.read_text(encoding='utf-8')) if p.exists() else S('en')


def hub_lang(lang):         # у языков «только GTA 6» своих хабов нет -> английские
    return lang if lang in C['wave0'] else 'en'


# «до 8 янв.» в конце предложения давало две и три точки подряд (ru, uk)
_DOTS = re.compile(r'\b(янв|февр?|мар|апр|авг|сент?|окт|нояб?|дек|дн|січ|лют|бер|квіт|трав|черв|лип|серп|вер|жовт|лист|груд)\.{2,3}(?=[\s<"])')


def write(path, html):
    f = DIST / path.lstrip('/') / 'index.html' if path.endswith('/') else DIST / path.lstrip('/')
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(_DOTS.sub(r'\1.', html) if path.startswith(('/ru/', '/uk/')) else html, encoding='utf-8')


def footer(hl):
    F, Hs, P = PAGES['footer'][hl], HUBS[hl], prefix(hl)
    return [
        {'h': F['cat'], 'links': [{'href': f'{P}/{m}/', 'label': Hs[m + '_h']} for m in C['media']]
         + [{'href': f'{P}/upcoming/', 'label': F['upcoming']}, {'href': f'{P}/out-now/', 'label': F['outnow']}, {'href': f'{P}/calendar/', 'label': Hs['cal_nav']}]},
        {'h': F['tools'], 'links': [{'href': f'{P}/guides/{k}/', 'label': GUIDES['guides'][k]['name']} for k in GUIDES['guides']]
         + [{'href': f'{P}/guides/', 'label': F['guides']}, {'href': f'{P}/extension/', 'label': F['ext']},
            {'href': '/s/', 'label': {'uk': 'Спойлер-посилання', 'ru': 'Спойлер-ссылка', 'pl': 'Link ze spoilerem', 'pt-BR': 'Link com spoiler'}.get(hl, 'Spoiler link')}]   # 03.12: /s/ была без входящих ссылок
         + ([{'href': '/streamers/', 'label': 'For streamers and mods'}] if hl == 'en' else [])},
        {'h': F['proj'], 'links': [{'href': f'{P}/about/', 'label': F['about']}, {'href': f'{P}/methodology/', 'label': F['method']},
                                   {'href': f'{P}/extension/how-it-works/', 'label': HOW[hl]['h1']},
                                   {'href': f'{P}/extension/compare/', 'label': CMP[hl]['h1']},
                                   {'href': f'{P}/privacy/', 'label': F['privacy']}, {'href': f'{P}/collab/', 'label': F['collab']}, {'href': f'{P}/request/', 'label': F['request']}]},
    ]


def service_pages(titles, sitemap):
    """Шаг 6: 6 гайдов соцсетей + хаб гайдов, /extension/, /about/, /methodology/, /privacy/, /request/."""
    import datetime as dt
    today = dt.date.today()
    email = FACTS['email']
    CHR = FACTS['links']['chrome'] + '?utm_source=mutespoilers&utm_medium=extension'
    FFX = FACTS['links']['firefox'] + '?utm_source=mutespoilers&utm_medium=extension'
    for lang in C['wave0']:
        P, U, Hs = prefix(lang), GUIDES['ui'][lang], HUBS[lang]
        home_label = C['home'].get(lang, 'Home')
        def emit(slug, tpl, h1, title, desc, parent=None, **kw):
            path = lambda l, slug=slug: f'{prefix(l)}/{slug}/'
            ctx = {**common(lang, C['wave0'], path), 'main_class': 'ms-pg', 'home_label': home_label}
            ctx.update(kw)
            html = env.get_template(tpl).render(**ctx, title=title, description=desc, canonical=BASE + path(lang), h1=h1, parent=parent)
            write(path(lang), html); sitemap.setdefault(lang, []).append((BASE + path(lang), None))
        # ближайшие тайтлы для блока «готовые списки»
        live = [t for t in titles if lang in title_langs(t)]
        def near(t):
            d = t['release'].get('date')
            return abs((dt.date.fromisoformat(d) - today).days) if d else 9999
        lists = [{'href': f"{P}/{t['media']}/{t['slug']}/", 'label': t['names'].get(lang) or t['names']['en']} for t in sorted(live, key=near)[:6]]
        glinks = [{'href': f'{P}/guides/{k}/', 'label': g['name']} for k, g in GUIDES['guides'].items()]
        side_btn = {'href': f'{P}/extension/', 'label': U['ext_btn']}
        for k, g in GUIDES['guides'].items():
            G = g[lang]
            emit(f'guides/{k}', 'page.html', G['h1'], G['h1'], G.get('desc', G['lead']),   # desc — только для поиска (02.12) parent={'href': f'{P}/guides/', 'label': U['hub_h']},
                 lead=G['lead'], steps=G['steps'], steps_h=U['steps'], notes=G['notes'], notes_h=U['notes'], blocks=[],
                 side_h=U['lists'], side_links=lists, side_note=U['ext'], side_btn=side_btn, buttons=[], small='')
        emit('guides', 'page.html', U['hub_h'], U['hub_h'], U['hub_p'], lead=U['hub_p'], steps=[], notes=[], blocks=[],
             buttons=[{'cls': 'ms-ghost', 'href': l['href'], 'label': l['label']} for l in glinks], small='',
             side_h=U['lists'], side_links=lists, side_note=U['ext'], side_btn=side_btn)
        E = PAGES['extension'][lang]
        # 29.12.2026 (Антон: «1 да делай»): страница с 1.6.0 — живая проба на первом экране, кнопка по устройству, окно расширения. Тексты: site/content/extension22.json
        X22 = EXT22[lang]
        loud = sorted(live, key=lambda t: (t['slug'] not in home22.BIG, near(t)))[:12]   # сначала громкие тайтлы, среди них ближайшие по дате
        near_k = [{**l, 'k': home22.KIND[t['media']]} for l, t in zip([{'href': f"{P}/{t['media']}/{t['slug']}/", 'label': t['names'].get(lang) or t['names']['en']} for t in loud], loud)]
        page_url = BASE + f'{P}/extension/'
        from urllib.parse import quote
        emit('extension', 'extension.html', E['h1'], E['title'], X22['lead'], T=X22, main_class='ms-pg x-pg', chr=CHR, ffx=FFX, lag=chrome_lag(X22), page_url=page_url,
             mail=f"mailto:?subject={quote(X22['mail'])}&body={quote(page_url)}", plate=json.dumps(X22['plate'], ensure_ascii=False),
             any_p=X22['any_p'].format(n=len(titlepage.EXT)), lists=near_k, how=f'{P}/extension/how-it-works/', cmp=f'{P}/extension/compare/', guides=f'{P}/guides/', guides_l=U['all_guides'],
             src=FACTS['links']['source'],
             jsonld=json.dumps({'@context': 'https://schema.org', '@graph': [
                 {'@type': 'SoftwareApplication', 'name': 'Pure Spoiler Blocker', 'applicationCategory': 'BrowserApplication', 'operatingSystem': 'Chrome, Firefox',
                  'offers': {'@type': 'Offer', 'price': '0', 'priceCurrency': 'USD'}, 'url': page_url},
                 {'@type': 'FAQPage', 'inLanguage': lang, 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in X22['faq']]}]}, ensure_ascii=False))
        howitworks(lang, emit, E)
        compare(lang, emit, E)
        for slug in ('about', 'methodology', 'privacy', 'collab'):
            X = PAGES[slug][lang]
            emit(slug, 'page.html', X['h1'], X['title'], X['lead'], lead=X['lead'], steps=[], notes=[],
                 blocks=[(h, t.replace('{email}', email)) for h, t in X['blocks']], buttons=[], small='',
                 side_h=PAGES['footer'][lang]['proj'], side_links=[l for l in footer(lang)[2]['links'] if not l['href'].endswith(f'/{slug}/')], side_note='', side_btn=None)
        # 11.12: страница Discord-бота MuteSpoilers (на неё ведёт текст, который Discord показывает автору заблокированного спойлера)
        X = PAGES['discord'][lang]
        emit('discord', 'page.html', X['h1'], X['title'], X['lead'], lead=X['lead'], steps=[], notes=[], blocks=X['blocks'],
             buttons=[{'cls': 'ms-btn', 'href': 'https://discord.com/oauth2/authorize?client_id=1581049047458906235&scope=bot+applications.commands&permissions=32', 'label': X['add']},
                      {'cls': 'ms-ghost', 'href': f'{P}/streamers/' if lang == 'en' else f'{P}/extension/', 'label': 'For streamers and mods' if lang == 'en' else E['h1']}],
             top_buttons=[{'cls': 'ms-btn', 'href': 'https://discord.com/oauth2/authorize?client_id=1581049047458906235&scope=bot+applications.commands&permissions=32', 'label': X['add']}],
             small='', side_h=PAGES['footer'][lang]['proj'], side_links=footer(lang)[2]['links'], side_note='', side_btn=None)
        Rq = {k: (v.replace('{email}', email) if isinstance(v, str) else v) for k, v in PAGES['request'][lang].items()}
        emit('request', 'request.html', Rq['h1'], Rq['title'], Rq['lead'], lead=Rq['lead'], steps=[], notes=[], blocks=[], buttons=[], small='',
             R=Rq, turnstile_key=C.get('turnstile_sitekey', ''), side_h=PAGES['footer'][lang]['proj'],
             side_links=[l for l in footer(lang)[2]['links'] if not l['href'].endswith('/request/')], side_note='', side_btn=None)


def not_found():
    """404.html (29.12.2026). Без него Cloudflare Pages считает сайт одностраничным приложением и на ЛЮБОЙ несуществующий адрес
    отдаёт главную с кодом 200: для Google это бесконечные копии главной, для человека обман. Файл ищется вверх по папкам,
    поэтому у каждого языка свой. Закрыт от поиска, в sitemap не попадает (проверка R26 в site/check.py)."""
    X = json.loads((SITE / 'content/extra.json').read_text(encoding='utf-8'))['e404']
    for lang in C['wave0']:
        P, T = prefix(lang), X[lang]
        ctx = {**common(lang, C['wave0'], lambda l: prefix(l) + '/'), 'main_class': 'ms-pg', 'home_label': C['home'].get(lang, 'Home'), 'noindex': True, 'hreflang': []}
        html = env.get_template('page.html').render(**ctx, title=T['h1'], description=T['lead'], canonical=BASE + P + '/404.html', h1=T['h1'], parent=None, lead=T['lead'],
            steps=[], notes=[], blocks=[], small='', side_h='', side_links=[], side_note='', side_btn=None,
            buttons=[{'cls': 'ms-btn', 'href': f'{P}/#all', 'label': T['home']}, {'cls': 'ms-ghost', 'href': f'{P}/extension/', 'label': T['ext']}, {'cls': 'ms-ghost', 'href': f'{P}/request/', 'label': T['req']}])
        write(f'{P}/404.html', html)


HOW = json.loads((SITE / 'content/howitworks.json').read_text(encoding='utf-8'))


def howitworks(lang, emit, E):
    """/extension/how-it-works/ (план Е.1, 02.12): доказательства для людей и ИИ. Цифры только из данных роботов."""
    import datetime as dt
    T, P = HOW[lang], prefix(lang)
    pp = json.loads((R / 'data/privacy-proof.json').read_text(encoding='utf-8'))
    el = json.loads((R / 'data/extension-lists.json').read_text(encoding='utf-8'))
    wt = pp.get('word_tests') or None
    date = titlepage.fmt(S(lang), dt.date.fromisoformat(pp['date']), long=True, year=True)
    v = {'date': date, 'version': pp['version'], 'req': pp['extension_requests'], 'lists': len(el['slugs']), 'lists_version': el['version'],
         'passed': wt['passed'] if wt else '', 'failed': wt['failed'] if wt else ''}
    f = lambda s: s.format(**v)
    proof = {'req': pp['extension_requests'], 'checked': f(T['v_checked']), 'tests': f(T['v_tests']) if wt else '',
             'lists': f(T['v_lists']), 'report': 'https://github.com/qwemort/pure-guides/blob/main/privacy-proof/README.md',
             'log': pp.get('run_url') or '', 'code': FACTS['links']['source']}
    url = BASE + f'{P}/extension/how-it-works/'
    ld = {'@context': 'https://schema.org', '@graph': [
        {'@type': 'WebPage', '@id': url, 'url': url, 'name': T['title'], 'inLanguage': lang, 'dateModified': pp['date'],
         'about': {'@id': BASE + '/extension/#app'}},
        {'@type': 'SoftwareApplication', '@id': BASE + '/extension/#app', 'name': 'Pure Spoiler Blocker',
         'applicationCategory': 'BrowserApplication', 'operatingSystem': 'Chrome, Firefox, Firefox for Android',
         'softwareVersion': pp['version'], 'offers': {'@type': 'Offer', 'price': '0', 'priceCurrency': 'USD'},
         'license': 'https://polyformproject.org/licenses/shield/1.0.0/', 'url': BASE + '/extension/',
         'sameAs': [FACTS['links']['chrome'], FACTS['links']['firefox'], FACTS['links']['source']]}]}
    emit('extension/how-it-works', 'howitworks.html', T['h1'], T['title'], f(T['desc']),
         parent={'href': f'{P}/extension/', 'label': E['h1']}, T=T, proof=proof, lead=T['lead'],
         lists_ext=f(T['lists_ext']), tests_p=f(T['tests_p']) if wt else '', code_p=f(T['code_p']),
         method_href=f'{P}/methodology/', ext_href=f'{P}/extension/',
         jsonld=json.dumps(ld, ensure_ascii=False).replace('</', '<\\/'))


CMP = json.loads((SITE / 'content/compare.json').read_text(encoding='utf-8'))
EXT22 = json.loads((SITE / 'content/extension22.json').read_text(encoding='utf-8'))


def chrome_lag(T):
    """29.12.2026: страница показывает версию из extension-lists.json. Если в Chrome живая версия старше (проверка идёт дни), честная строка у кнопки.
    Живую версию пишет робот cws-stats из официального API; версии сравнялись или данных нет: строки нет."""
    f = R / 'data/cws-public.json'
    live = (json.loads(f.read_text(encoding='utf-8')).get('items', {}).get('Pure Spoiler Shield', {}).get('version') or '') if f.exists() else ''
    new = json.loads((R / 'data/extension-lists.json').read_text(encoding='utf-8'))['version']
    num = lambda v: tuple(int(x) for x in v.split('.'))
    return T['lag'].format(new=new, live=live) if live and num(live) < num(new) else ''
NUM_SEP = {'en': ',', 'pt-BR': '.'}   # uk/ru/pl: узкий неразрывный пробел


def store_last():
    """Последняя строка робота store-stats на каждый (магазин, id): пользователи и дата обновления."""
    import csv, datetime as dt
    last = {}
    with open(R / 'data/store-stats.csv', encoding='utf-8', newline='') as f:
        for r in csv.DictReader(f):
            if not r['note'].startswith('error') and r['users'] != '':   # 'manual: ...' = сверено руками, пока робот не снял сам
                last[(r['store'], r['id'])] = r
    def upd(r):
        u = r.get('updated') or ''
        for fmt in ('%B %d, %Y', '%Y-%m-%dT%H:%M:%SZ'):
            try:
                return dt.datetime.strptime(u, fmt).date()
            except ValueError:
                pass
        return None
    return {k: {'users': int(float(v['users'])), 'updated': upd(v)} for k, v in last.items()}


def compare(lang, emit, E):
    """/extension/compare/ (план Е.2, 03.12): честное сравнение блокеров. Факты: data/compare.json (сверено руками, дата checked);
    пользователи и даты обновления: робот store-stats каждый день. Нет факта у автора: «не указано», не догадка."""
    import datetime as dt
    T, P = CMP[lang], prefix(lang)
    D = json.loads((R / 'data/compare.json').read_text(encoding='utf-8'))
    pp = json.loads((R / 'data/privacy-proof.json').read_text(encoding='utf-8'))
    el = json.loads((R / 'data/extension-lists.json').read_text(encoding='utf-8'))
    checked = dt.date.fromisoformat(D['checked'])
    fd = lambda d: titlepage.fmt(S(lang), d, long=True, year=True)
    sep = NUM_SEP.get(lang, '\u202f')
    num = lambda n: f'{n:,}'.replace(',', sep)
    stats = store_last()
    var = {'lists': len(el['slugs']), 'req': pp['extension_requests']}
    SN = {'chrome': 'Chrome', 'firefox': 'Firefox'}
    rows, chrome_users = [], {}
    for t in D['tools']:
        lines = []
        for st in t['stores']:
            v = stats.get((st['store'], st['id']))
            if not v:
                continue
            if st['store'] == 'chrome':
                chrome_users[t['name']] = v['users']
            lines.append({'store': SN[st['store']], 'users': T['users'].format(n=num(v['users'])),
                          'upd': T['upd'].format(date=fd(v['updated'])) if v['updated'] else '',
                          'after': bool(not t.get('ours') and v['updated'] and v['updated'] > checked)})
        cells = {k: T['cells'][k][code].format(**var) for k, code in t['cells'].items()}
        src = [{'label': T['src'][st['store']], 'href': st['url']} for st in t['stores']]
        src += [{'label': T['src'][x['k']], 'href': (P + x['url']) if x['url'].startswith('/') else x['url']} for x in t['sources']]
        rows.append({'name': t['name'], 'href': (f'{P}/extension/' if t.get('ours') else t['stores'][0]['url']),
                     'ours': bool(t.get('ours')), 'lines': lines, 'cells': cells, 'src': src})
    pure_c = chrome_users.get('Pure Spoiler Blocker', 0)
    more_names = [n for n, u in sorted(chrome_users.items(), key=lambda x: -x[1]) if u > pure_c and n != 'Pure Spoiler Blocker']
    more = ([T['more_users'].format(names=', '.join(more_names))] if more_names else []) + T['more']
    url = BASE + f'{P}/extension/compare/'
    ld = {'@context': 'https://schema.org', '@graph': [
        {'@type': 'WebPage', '@id': url, 'url': url, 'name': T['title'], 'inLanguage': lang, 'dateModified': D['checked'],
         'mainEntity': {'@id': url + '#list'}},
        {'@type': 'ItemList', '@id': url + '#list', 'name': T['h1'], 'numberOfItems': len(rows),
         'itemListElement': [{'@type': 'ListItem', 'position': i + 1,
                              'item': {'@type': 'SoftwareApplication', 'name': r['name'], 'applicationCategory': 'BrowserApplication',
                                       'url': (BASE + r['href']) if r['href'].startswith('/') else r['href']}}
                             for i, r in enumerate(rows)]}]}
    emit('extension/compare', 'compare.html', T['h1'], T['title'], T['desc'].format(checked=fd(checked)),
         parent={'href': f'{P}/extension/', 'label': E['h1']}, T=T, rows=rows, more=more, lead=T['lead'], qa=[(q, a.format(**var)) for q, a in T['qa']],   # 29.12 (Антон: «в да»): прямые вопросы, как их задают ИИ
         checked=fd(checked), fix_p=T['fix_p'].format(email=FACTS['email']), ext_href=f'{P}/extension/',
         robot_href='https://github.com/qwemort/pure-guides/blob/main/data/store-stats.csv',
         jsonld=json.dumps(ld, ensure_ascii=False).replace('</', '<\\/'))


HOME_FF = {l: json.loads((SITE.parent / f'i18n/home.{l}.json').read_text(encoding='utf-8')).get('btn_add_firefox_free', '') for l in C['gta_only']}


def common(lang, page_langs, path_of):
    hl = hub_lang(lang)
    live = [l for l in page_langs if not indexing.lang_closed(l)]   # 02.01.2027: закрытые от Google языки не упоминаем в hreflang
    return dict(
        lang_attr=lang,
        home_href=prefix(hl) + '/',
        media_nav=[{'href': f'{prefix(hl)}/{m}/', 'label': C['media'][m].get(hl, C['media'][m]['en'])} for m in C['media']]
                  + [{'href': f'{prefix(hl)}/calendar/', 'label': HUBS[hl]['cal_nav']}],
        footer_langs=[{'code': l, 'label': LABELS.get(l, l), 'href': path_of(l)} for l in page_langs],
        hreflang=[{'code': l, 'href': BASE + path_of(l)} for l in live] if lang in live and len(live) > 1 else [],
        x_default=BASE + path_of('en'),
        foot=footer(hl), lang_hub=hl,
        noindex=indexing.lang_closed(lang),
        mn=home22.menu(hl), cmp_href=f'{prefix(hl)}/extension/compare/', cal_href=f'{prefix(hl)}/calendar/',
        chrome_href=FACTS['links']['chrome'] + '?utm_source=mutespoilers&utm_medium=header', firefox_href=FACTS['links']['firefox'] + '?utm_source=mutespoilers&utm_medium=header',
        get_chrome=S(lang)['cta'] if hl != lang else '', get_firefox=HOME_FF.get(lang, '') if hl != lang else '',   # 29.12: на fr/es… шапка английская, а кнопка на своём языке
        copied=S(lang).get('copied', 'Copied'), og_image=BASE + '/img/og.png', nav_label='Sections', main_class='', jsonld='',
    )


def thin(t):
    """Своего текста нет (только общий шаблон по типу): Google такие страницы считает слабыми. Решение 21.11: noindex, follow."""
    return not t['texts'].get('en', {}).get('lead')


def title_langs(t):
    have = set(t['texts']) & set(t['words'])
    langs = [l for l in C['wave0'] if l in have]
    if t['slug'] == C['gta_slug']:
        langs += [l for l in C['gta_only'] if l in have]
    langs += [l for l in C.get('extra_langs', {}).get(t['slug'], []) if l in have]   # 29.12 (Антон: «б в да»): один тайтл, а не язык целиком
    return langs if 'en' in langs else []


def release_text(t, lang, s):
    r = t['release']
    if not r.get('date'):
        return '—'
    mark = '' if r.get('status') == 'confirmed' else ' (?)'
    return r['date'] + mark   # человеческий формат даты и таблица окон — шаг 3


def hubs(titles, sitemap):
    """Шаг 4: медиа-хабы, «Скоро выйдет», «Уже вышло», календарь. Только языки Волны 0."""
    import datetime as dt
    today = dt.date.today()
    for lang in C['wave0']:
        s, Hs = S(lang), HUBS[lang]
        live = [t for t in titles if lang in title_langs(t)]
        thr = home22.threat_map(lang)   # 04.12 дизайн 22: угроза и «всё чисто» на карточках хабов
        def card(t):
            d = t['release'].get('date')
            first = t['release'].get('first_anywhere')
            dd = dt.date.fromisoformat(d) if d else None   # 03.12 (R21): везде одна главная дата, как на странице тайтла
            fd = dt.date.fromisoformat(first) if (d and first and first < d) else None   # самый ранний показ — подписью, не вместо даты
            st = (t.get('run') or {}).get('state')   # 03.12 (Гемини): «ONGOING» стоял у всего без даты (Zelda-слух, законченные)
            tag = titlepage.fmt(s, dd, False, True).upper() if dd else Hs['ongoing'] if st == 'ongoing' else Hs['ended'] if st == 'ended' else Hs['tba']
            return {'href': f"{prefix(lang)}/{t['media']}/{t['slug']}/", 'name': t['names'].get(lang) or t['names']['en'],
                    'kind': t['legacy'].get('kind', 'film'), 'tag': tag, 'confirmed': t['release'].get('status') == 'confirmed', 'd': dd,
                    'first': titlepage.fmt(s, fd) if fd else '', 'k': home22.KIND[t['media']], 'type': home22.U(lang)['tag'][t['media']],
                    'th': thr.get(t['slug'])}
        cards = [card(t) for t in live]
        up = sorted((c for c in cards if c['d'] and c['d'] >= today), key=lambda c: c['d'])
        out = sorted((c for c in cards if c['d'] and today - dt.timedelta(days=30) <= c['d'] < today), key=lambda c: c['d'], reverse=True)
        links = lambda: [{'href': f'{prefix(lang)}/upcoming/', 'label': Hs['see_up']}, {'href': f'{prefix(lang)}/out-now/', 'label': Hs['see_out']},
                         {'href': f'{prefix(lang)}/calendar/', 'label': Hs['cal_nav']}]
        base_ctx = lambda path: {**common(lang, C['wave0'], path), 'main_class': 'ms-hub', 'click': s['click'], 'none': Hs['none'],
                                 'home_label': C['home'].get(lang, 'Home')}
        def page(slug, h1, intro, groups, tpl='hub.html', **kw):
            path = lambda l, slug=slug: f'{prefix(l)}/{slug}/'
            html = env.get_template(tpl).render(**base_ctx(path), title=f'{h1} · mutespoilers', description=intro, canonical=BASE + path(lang),
                                                h1=h1, intro=intro, groups=groups, side_links=links(), **kw)
            write(path(lang), html); sitemap.setdefault(lang, []).append((BASE + path(lang), None))
        for m in C['media']:
            mine = [c for c, t in zip(cards, live) if t['media'] == m]
            soon = sorted((c for c in mine if c['d'] and c['d'] >= today), key=lambda c: c['d'])
            rest = sorted((c for c in mine if c not in soon), key=lambda c: (c['d'] is None, -(c['d'].toordinal() if c['d'] else 0), c['name'].lower()))
            groups = ([{'h': Hs['see_up'], 'cards': soon}] if soon else []) + [{'h': Hs[m + '_h'] if soon else '', 'cards': rest}]
            page(m, Hs[m + '_h'], Hs[m + '_p'], groups)
        page('upcoming', Hs['up_h'], Hs['up_p'], [{'h': '', 'cards': up}])
        page('out-now', Hs['out_h'], Hs['out_p'], [{'h': '', 'cards': out}])
        # календарь: по месяцам, от «спойлеры с» (первый показ в мире раньше США)
        months = {}
        for c, t in zip(cards, live):
            if c['d'] and c['d'] >= today - dt.timedelta(days=7):
                months.setdefault((c['d'].year, c['d'].month), []).append({**c, 'date': titlepage.fmt(s, c['d']), 'media': HUBS[lang][t['media'] + '_h']})
        ml = [{'label': f"{s['months'][m - 1]} {y}", 'rows': sorted(r, key=lambda x: x['d'])} for (y, m), r in sorted(months.items())]
        page('calendar', Hs['cal_h'], Hs['cal_p'], [], tpl='calendar.html', months=ml, F=home22.cal_page(lang), unconf=Hs['unconf'], earliest=Hs['earliest'], **depth_kw('calendar', lang))
        home_page(lang, s, Hs, live, cards, today, titles)
        sitemap.setdefault(lang, []).append((BASE + prefix(lang) + '/', None))


# 02.12.2026, Антон: ссылка на Telegram-канал «Де спойлер?» на uk-страницах (своя ссылка-приглашение «site» — считаем, сколько пришло с сайта).
try:
    _TGL = json.loads((R / 'data/channel-links.json').read_text(encoding='utf-8'))
except (OSError, ValueError):
    _TGL = {}
TG_SITE = _TGL.get('site', '')
# 03.12.2026: польский канал «Gdzie spoiler?» на pl-страницах (из Польши больше всего кликов из поиска)
TG_BY_LANG = {'uk': (TG_SITE, 'Ці новини щодня в Telegram →'), 'pl': (_TGL.get('site_pl', ''), 'Te wiadomości codziennie na Telegramie →')}


def home_page(lang, s, Hs, live, cards, today, titles):
    """Главная, дизайн 22 (04.12.2026): данные считает site/home22.py, здесь только поиск и сборка."""
    T, P = Hs['home'], prefix(lang)
    index = []
    for c, t in zip(cards, live):
        al = set(t['names'].values()) | {t['slug'].replace('-', ' ')}
        for w in t['words'].values(): al |= set(w.get('basic', []) + w.get('wide', []) + w.get('aka', []))
        index.append({'n': c['name'], 'a': sorted(al), 'u': c['href'], 'm': Hs[t['media'] + '_h'], 'd': titlepage.fmt(s, c['d'], False, True) if c['d'] else ''})
    home = lambda l: f'{prefix(l)}/'
    ctx = {**common(lang, C['wave0'], home), 'main_class': 'ms-home h22-home'}
    pp = json.loads((R / 'data/privacy-proof.json').read_text(encoding='utf-8'))
    el = json.loads((R / 'data/extension-lists.json').read_text(encoding='utf-8'))
    H = home22.home(lang, live, len(el['slugs']), pp['extension_requests'])   # дизайн 22: всё из данных
    html = env.get_template('home.html').render(**ctx, title=T['title'], description=T['desc'], canonical=BASE + home(lang), T=T, H=H,
        tg=TG_BY_LANG.get(lang, ('', ''))[0], tg_label=TG_BY_LANG.get(lang, ('', ''))[1],
        index=json.dumps(index, ensure_ascii=False).replace('</', '<\\/'), n_titles=len(live),
        req_href=f'{P}/request/', ext_href=f'{P}/extension/', **depth_kw('home', lang))
    write(home(lang), html)


def streamers_page(items, sitemap):
    """/streamers/ (EN) и /badge/ для OBS — п. 5 SITE-PLAN, макет F (28.11.2026)."""
    if not items:
        return
    for x in items:
        f = DIST / 'lists' / x['slug'] / 'reddit-automod.yaml'
        x['reddit'] = f.read_text(encoding='utf-8') if f.exists() else ''
    path = lambda l: '/streamers/'
    ctx = {**common('en', ['en'], path), 'main_class': 'ms-strm'}
    chat = [('kxng_w', 'W stream bro'), ('dvd2003', None), ('lilmoe', 'which mission is this'), ('zz_top', None), ('rayy', 'LMAOOO'),
            ('n0va', 'first time playing?'), ('spoilr99', None), ('pat', 'chat is so clean today'), ('mika_', None), ('jojo', 'go go go'),
            ('t1lt', 'what was that'), ('xenon', None), ('ash', 'W mods')]
    plats = [('twitch', 'Twitch'), ('kick', 'Kick'), ('youtube', 'YouTube'), ('discord', 'Discord'), ('reddit', 'Reddit')]
    html = env.get_template('streamers.html').render(**ctx, title='Spoiler filter for Twitch, Kick and YouTube chat · mutespoilers',
        description='Free spoiler filters for streamers and mods: copy a ready list for Twitch, Kick, YouTube, Discord or Reddit chat in one click. Updated for each release.',
        canonical=BASE + '/streamers/', items=items, first=items[0], chat=chat, plats=plats,
        data=json.dumps(items, ensure_ascii=False).replace('</', '<\\/'))
    write('/streamers/', html); sitemap.setdefault('en', []).append((BASE + '/streamers/', None))
    (DIST / 'badge').mkdir(exist_ok=True)
    (DIST / 'badge' / 'index.html').write_text(
        '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><link rel="canonical" href="' + BASE + '/badge/"><title>Spoiler-free chat badge</title>'
        '<style>html,body{margin:0;background:transparent}.b{display:inline-flex;align-items:center;gap:10px;background:rgba(20,22,25,.86);color:#F4F5F3;'
        'border-radius:10px;padding:9px 14px;font:600 18px/1 system-ui,-apple-system,"Segoe UI",sans-serif;white-space:nowrap;margin:6px}'
        '.b i{width:26px;height:16px;border-radius:5px;background:#F6D860}.b small{font:600 13px/1 ui-monospace,Menlo,monospace;opacity:.75}</style></head>'
        '<body><span class="b"><i></i>Spoiler-free chat <small>mutespoilers.com</small></span></body></html>', encoding='utf-8')


def main():
    if DIST.exists():
        shutil.rmtree(DIST)
    DIST.mkdir()
    for f in ('style.css', 'title.css', 'title.js'):          # утверждённый вид A: общие файлы старого сайта
        shutil.copy(R / f, DIST / f)
    for f in (SITE / 'static').iterdir():
        shutil.copy(f, DIST / f.name)
    shutil.copytree(R / 'fonts', DIST / 'fonts', ignore=shutil.ignore_patterns('*.txt'))
    # 02.12.2026 (скорость): иконка сайта (её не было: 404 на каждом заходе и серый глобус в выдаче Google) и один файл стилей
    for f in (SITE / 'icons').iterdir():
        shutil.copy(f, DIST / f.name)
    import re as _rc
    css = '\n'.join((DIST / f).read_text(encoding='utf-8') for f in ('style.css', 'title.css', 'ms.css', 'ms22.css'))   # тот же порядок (ms22.css — дизайн 22, последним), что был в <head>
    css = _rc.sub(r'/\*[\s\S]*?\*/', '', css)
    css = '\n'.join(l.strip() for l in css.splitlines() if l.strip())
    (DIST / 'site.css').write_text(css + '\n', encoding='utf-8')
    (DIST / 'img').mkdir(); shutil.copy(R / 'img/og.png', DIST / 'img/og.png')
    # Отдельные страницы старого сайта, на которые ведёт расширение (1.5.0): /s/ (ссылка-спойлер) и /bye/ (после удаления).
    # Без них оба адреса на mutespoilers.com открывали главную. Страницы самостоятельные: ../style.css и fonts/ уже в dist.
    for d in ('s', 'bye'):
        (DIST / d).mkdir()
        html = (R / d / 'index.html').read_text(encoding='utf-8').replace('https://qwemort.github.io/pure-guides/', BASE + '/')
        # 29.12.2026: эти два скрипта остались на старом сайте, здесь их нет (браузер ругался на каждом заходе)
        html = re.sub(r'<script src="\.\./(?:lang-hint|design/groups)\.js" defer></script>\n?', '', html).replace('content="Pure guides"', 'content="mutespoilers"')
        (DIST / d / 'index.html').write_text(html, encoding='utf-8')
    shutil.copy(R / 'img/spoiler-link.png', DIST / 'img/spoiler-link.png')
    # 11.12: картинки для карточек бота в каталогах (top.gg): на них ссылается описание бота, поэтому должны лежать на сайте
    shutil.copytree(R / 'img/discord', DIST / 'img/discord')
    if (R / 'img/deep').exists(): shutil.copytree(R / 'img/deep', DIST / 'img/deep')   # картинки для ссылок к глубоким страницам: tools/deep-og.mjs (02.01.2027)
    shutil.copytree(R / 'img/ext', DIST / 'img/ext')   # окно расширения на 5 языках: pure-extensions spoilershield/tests/site-popups.mjs
    titles = [json.loads(p.read_text(encoding='utf-8')) for p in sorted((R / 'data/titles').glob('*.json'))]
    print(f'списков для модераторов и uBlock: {exports.build(titles, DIST, BASE)}')
    # 11.12: данные для Discord-бота MuteSpoilers (functions/discord/interactions.js и tools/discord-sync.mjs)
    _dv = json.loads((R / 'data/vocab.json').read_text(encoding='utf-8'))['vocab']
    (DIST / 'discord').mkdir(exist_ok=True)
    _dt = exports.discord_titles(titles, _dv)
    (DIST / 'discord' / 'titles.json').write_text(json.dumps(_dt, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'тайтлов для Discord-бота: {len(_dt)}')
    sitemap = {}          # lang -> [(loc, lastmod)]
    sitemap.setdefault('en', []).append((BASE + '/s/', None))   # ссылка-спойлер: полезная страница, /bye/ закрыта от поиска
    for t in titles:
        forecast.level_now(t)   # уровень угрозы на сегодня (сборка каждый день)
    import datetime as _dt
    home22.TITLES, home22.TODAY = titles, _dt.date.today()
    home22.LIVE = lambda t, l: l in title_langs(t)
    home22.HREF = lambda t, l: f"{prefix(l if l in title_langs(t) else 'en')}/{t['media']}/{t['slug']}/"
    vocab_en = json.loads((R / 'data/vocab.json').read_text(encoding='utf-8'))['vocab']['en']
    st_items = streamers.data(titles, vocab_en, BASE)
    st_slugs = {x['slug'] for x in st_items}
    count = 0
    for t in titles:
        langs = title_langs(t)
        if not langs:
            print('пропуск (нет EN):', t['slug']); continue
        path_of = lambda l, t=t: f"{prefix(l)}/{t['media']}/{t['slug']}/"
        for lang in langs:
            s, hl = S(lang), hub_lang(lang)
            name = t['names'].get(lang) or t['names']['en']
            main_html, info = titlepage.render_main(t, lang, s, titles, lambda o, l: f"{prefix(l if l in title_langs(o) else 'en')}/{o['media']}/{o['slug']}/")
            main_html = forecast.inject(main_html, t, lang)   # прогноз угрозы из intel (робот title-intel), 28.11.2026
            if lang == 'en' and t['slug'] in st_slugs:   # п. 5: блок для стримеров (28.11.2026)
                main_html = main_html.replace('<div class="ms-grid">', f'<div class="st-block"><span><b>Streaming {name}?</b> Spoiler filter for your Twitch, Kick, YouTube or Discord chat in one click.</span><a class="ms-ghost" href="/streamers/?t={t["slug"]}">Chat filter</a></div><div class="ms-grid">', 1)
            main_html = tabs.restructure(main_html, t, lang, {**titlepage.MS['en'], **titlepage.MS.get(lang, {})}, lambda d, s=s, **k: titlepage.fmt(s, d, **k), deep=info['deep'])   # вкладки (Антон 01.12.2026)
            crumbs = {'home': prefix(hl) + '/', 'home_label': C['home'].get(hl, 'Home'),
                      'media': f"{prefix(hl)}/{t['media']}/", 'media_label': C['media'][t['media']].get(hl, C['media'][t['media']]['en'])}
            ctx = common(lang, langs, path_of); ctx['main_class'] = 't-wrap ms-title k-' + home22.KIND[t['media']]   # 04.12: цвет типа (дизайн 22)
            opened = [l for l in langs if indexing.is_open(t, l, path_of(l))]   # 26.12: в индексе только сильные и новые страницы
            ctx['noindex'] = lang not in opened
            ctx['hreflang'] = [{'code': l, 'href': BASE + path_of(l)} for l in opened] if lang in opened and 'en' in opened and len(opened) > 1 else []
            ctx['jsonld'] = titlepage.jsonld(t, lang, info, BASE + path_of(lang),
                                             [(crumbs['home_label'], crumbs['home']), (crumbs['media_label'], crumbs['media']), (name, path_of(lang))], BASE)
            if info['deep'] and (R / f"img/deep/{t['slug']}.png").exists(): ctx['og_image'] = f"{BASE}/img/deep/{t['slug']}.png"
            html = env.get_template('title.html').render(**ctx, title=info['title'], description=info['desc'], canonical=BASE + path_of(lang),
                                                         name=name, main_html=main_html, crumbs=crumbs)
            write(path_of(lang), html)
            if lang in opened:
                sitemap.setdefault(lang, []).append((BASE + path_of(lang), t.get('modified') or t.get('published')))
            count += 1

    hubs(titles, sitemap)
    service_pages(titles, sitemap)
    not_found()
    streamers_page(st_items, sitemap)

    # закрытые от Google языки в sitemap не попадают, кроме исключений (02.01.2027, data/index-keep.json)
    sitemap = {l: keep for l, urls in sitemap.items() if (keep := [x for x in urls if not indexing.lang_closed(l, x[0].replace(BASE, ''))])}
    # sitemap: индекс + файл на язык
    for lang, urls in sitemap.items():
        body = ''.join(f'<url><loc>{escape(u)}</loc>' + (f'<lastmod>{d}</lastmod>' if d else '') + '</url>\n' for u, d in urls)
        (DIST / f'sitemap-{ucode(lang)}.xml').write_text(
            '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + body + '</urlset>\n', encoding='utf-8')
    # 03.12 (Гемини): /s/ и /bye/ были со старой шапкой и подвалом (Spoiler index, GTA 6 guide). Берём их с готовой /about/.
    import re as _rh
    ab = (DIST / 'about' / 'index.html').read_text(encoding='utf-8')
    hd = _rh.search(r'<header class="top h22".*?</header>\s*<div class="h22-dim"[^>]*></div>', ab, _rh.S).group(0)   # дизайн 22: шапка с меню
    ft = _rh.search(r'<footer class="foot">.*?</footer>', ab, _rh.S).group(0)
    css = _rh.search(r'<link rel="stylesheet" href="/site\.css[^"]*">', ab).group(0)
    for d in ('s', 'bye'):
        f = DIST / d / 'index.html'
        h = f.read_text(encoding='utf-8')
        h = _rh.sub(r'<header class="top">.*?</header>', lambda m: hd, h, count=1, flags=_rh.S)
        h = _rh.sub(r'<footer class="foot">.*?</footer>', lambda m: ft, h, count=1, flags=_rh.S)
        h = h.replace('<link rel="stylesheet" href="../style.css">', css)
        if '/ms22.js' not in h:
            h = h.replace('</body>', '<script src="/ms22.js" defer></script>\n</body>', 1)
        f.write_text(h, encoding='utf-8')
    (DIST / 'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
                                      ''.join(f'<sitemap><loc>{BASE}/sitemap-{ucode(l)}.xml</loc></sitemap>\n' for l in sitemap) + '</sitemapindex>\n', encoding='utf-8')
    # robots: явно пускаем поисковики и ИИ-поиск
    (DIST / 'robots.txt').write_text(''.join(f'User-agent: {b}\nAllow: /\n\n' for b in C['bots']) +
                                     f'User-agent: *\nAllow: /\n\nSitemap: {BASE}/sitemap.xml\n', encoding='utf-8')
    # ключ IndexNow (Bing, Yandex): файл с ключом в корне сайта
    (DIST / '658113910c13cdd1724ac74e4449ac14.txt').write_text('658113910c13cdd1724ac74e4449ac14', encoding='utf-8')
    # черновой адрес *.pages.dev закрыт от Google ТОЛЬКО заголовком (в HTML noindex нет)
    (DIST / '_headers').write_text('https://:project.pages.dev/*\n  X-Robots-Tag: noindex\n\n'
                                   'https://:version.:project.pages.dev/*\n  X-Robots-Tag: noindex\n', encoding='utf-8')
    # 28.11: у Антона браузер держал старый ms.css — страницы выглядели «голыми». Каждой выкладке свой ?v= по содержимому файлов.
    import hashlib
    assets = ['site.css', 'style.css', 'title.css', 'ms.css', 'title.js', 'ms.js', 'ms22.js', 'ms-home.js', 'ms-streamers.js', 'ms-ext.css', 'ms-ext.js', 'ms-plate.js']
    ver = {a: hashlib.sha1((DIST / a).read_bytes()).hexdigest()[:8] for a in assets if (DIST / a).exists()}
    # 05.12.2026: Cloudflare прячет почту и ссылки mailto: (кнопка «отправить ссылку себе» на страницах тайтлов, адрес в «О нас»)
    # в ссылку /cdn-cgi/l/email-protection, а она отдаёт 404 (Ahrefs: 341 страница «со ссылкой на битую страницу»), и расшифровщик
    # Cloudflare всё равно блокирует наша защита скриптов. Метки <!--email_off--> на всё тело страницы выключают это.
    for f in DIST.rglob('*.html'):
        h = f.read_text(encoding='utf-8'); h2 = h
        for a, v in ver.items():
            h2 = h2.replace(f'"/{a}"', f'"/{a}?v={v}"')
        if '<!--email_off-->' not in h2:
            h2 = re.sub(r'(<body[^>]*>)', r'\1<!--email_off-->', h2, count=1).replace('</body>', '<!--/email_off--></body>', 1)
        if h2 != h:
            f.write_text(h2, encoding='utf-8')
    # 05.12.2026: честные даты обновления, организация, Article для статей, ItemList для каталогов (аудит Ahrefs, site/ld22.py)
    import ld22
    st, online = ld22.finalize(DIST, BASE, FACTS)
    print('ld22:', st, 'даты сверены с живым сайтом' if online else 'нет связи с сайтом: даты из данных')
    # Защитные заголовки (проверка безопасности 01.12.2026). CSP без 'unsafe-inline' для скриптов: каждый встроенный скрипт
    # получает хеш (сайт статичный, текст скриптов известен на сборке). Подгрузить чужой код страница не может.
    import base64, re as _re
    hashes = set()
    for f in DIST.rglob('*.html'):
        for m in _re.finditer(r'<script(?![^>]*\bsrc=)([^>]*)>(.*?)</script>', f.read_text(encoding='utf-8'), _re.S):
            if 'json' in m.group(1): continue
            hashes.add("'sha256-" + base64.b64encode(hashlib.sha256(m.group(2).encode('utf-8')).digest()).decode() + "'")
    # 22.12.2026: cloudflareinsights = счётчик посещений (Cloudflare сам вставляет скрипт на лету). Без него CSP с 01.12 молча блокировала счётчик.
    csp = ("default-src 'self'; script-src 'self' https://challenges.cloudflare.com https://static.cloudflareinsights.com " + ' '.join(sorted(hashes)) +
           "; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://cloudflareinsights.com; "
           "frame-src https://challenges.cloudflare.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'")
    (DIST / '_headers').write_text(
        'https://:project.pages.dev/*\n  X-Robots-Tag: noindex\n\n'
        'https://:version.:project.pages.dev/*\n  X-Robots-Tag: noindex\n\n'
        '/*\n  Content-Security-Policy: ' + csp + '\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n'
        '  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()\n'
        '  Strict-Transport-Security: max-age=31536000; includeSubDomains\n  Cross-Origin-Opener-Policy: same-origin\n'
        # 02.12.2026 (скорость): стили и скрипты с ?v= по содержимому, шрифты с постоянными именами — браузер не качает их заново
        + '\n/*.css\n  Cache-Control: public, max-age=604800, stale-while-revalidate=86400\n'
        + '\n/*.js\n  Cache-Control: public, max-age=604800, stale-while-revalidate=86400\n'
        + '\n/fonts/*\n  Cache-Control: public, max-age=31536000, immutable\n'
        + '\n/favicon.ico\n  Cache-Control: public, max-age=604800\n'
        # 03.12 (Search Console): файлы списков (ublock.txt, discord.txt, reddit-automod.yaml) Google сканировал как страницы; скачать их это не мешает
        + '\n/lists/*\n  X-Robots-Tag: noindex\n', encoding='utf-8')
    # 01.12: в заголовке слова через дефис («Человек-бензопила», «Spider-Man:») не рвём по дефису
    for f in DIST.rglob('*.html'):
        h = f.read_text(encoding='utf-8')
        h2 = re.sub(r'<h1([^>]*)>([\s\S]*?)</h1>', lambda m: '<h1' + m.group(1) + '>' + re.sub(r'(?<![<\w/="-])([^\s<>"]*\w-\w[^\s<>"]*)', r'<span class="nb">\1</span>', m.group(2)) + '</h1>', h)
        if h2 != h: f.write_text(h2, encoding='utf-8')
    # 301 со всех старых адресов github.io (шаг 7)
    import redirects
    n301 = redirects.write(DIST, redirects.build(titles, title_langs, prefix, C['wave0']))
    print('правил 301:', n301)
    total = sum(len(v) for v in sitemap.values())
    print(f'страниц тайтлов: {count}; всего адресов в sitemap: {total}; языки: ' +
          ', '.join(f'{l} {len(v)}' for l, v in sitemap.items()))
    return 0


if __name__ == '__main__':
    sys.exit(main())
