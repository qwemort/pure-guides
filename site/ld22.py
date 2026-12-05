"""Разметка для ИИ и поиска (05.12.2026, аудит Ahrefs «AI Discoverability»). Последний шаг сборки, по готовым страницам.

1. Честная «дата обновления»: у каждой страницы отпечаток видимого текста (<main>). Отпечатки и даты прошлой выкладки
   берём с живого сайта (/page-dates.json), сравниваем: текст изменился → dateModified = сегодня, нет → прежняя дата.
   Те же даты идут в sitemap (<lastmod>). Нет связи с сайтом (локальная сборка) → даты из данных, ничего не выдумываем.
2. Одна организация mutespoilers (Organization: название, адрес, логотип, наши каналы и магазины) на каждой странице.
3. Статьи (страницы тайтлов, инструкции, служебные с текстом) получают Article: заголовок, описание, язык, даты, автор.
4. Каталоги (фильмы, игры, сериалы, аниме, скоро, вышло, календарь, инструкции) получают ItemList своих ссылок.
"""
import hashlib
import json
import re
import urllib.request
from datetime import date
from html import unescape

ORG_ID = '/#org'
SAME_AS = ['https://t.me/pureblockersp', 'https://t.me/gdziespoiler', 'https://github.com/qwemort',
           'https://buymeacoffee.com/purespoiler']
LD_RE = re.compile(r'<script type="application/ld\+json">(.*?)</script>', re.S)
# страницы-каталоги: (признак в адресе, как найти ссылки на элементы)
LIST_PATHS = ('movies/', 'games/', 'tv/', 'anime/', 'upcoming/', 'out-now/', 'calendar/', 'guides/')


def _text(html):
    m = re.search(r'<main\b.*?</main>', html, re.S)
    s = re.sub(r'<script\b.*?</script>|<style\b.*?</style>', ' ', m.group(0) if m else '', flags=re.S)
    return re.sub(r'\s+', ' ', unescape(re.sub(r'<[^>]+>', ' ', s))).strip()


def _meta(html, name):
    m = re.search(r'<meta (?:name|property)="%s" content="([^"]*)"' % re.escape(name), html)
    return unescape(m.group(1)) if m else ''


def _prev(base):
    try:
        with urllib.request.urlopen(base + '/page-dates.json', timeout=15) as r:
            return json.loads(r.read().decode('utf-8')).get('pages', {})
    except Exception:
        return None


def _kind(path, html):
    if path == '/' or re.fullmatch(r'/[a-z]{2}(-br)?/', path):
        return 'home'
    rest = re.sub(r'^/[a-z]{2}(-br)?/', '/', path)
    if any(rest == '/' + p for p in LIST_PATHS):
        return 'list'
    if re.fullmatch(r'/(movies|games|tv|anime)/[^/]+/', rest) or re.fullmatch(r'/guides/[^/]+/', rest) \
            or rest in ('/methodology/', '/extension/', '/extension/how-it-works/', '/extension/compare/', '/about/', '/streamers/'):
        return 'article'
    return 'page'


def _items(html, base):
    main = re.search(r'<main\b.*?</main>', html, re.S)
    main = main.group(0) if main else ''
    out, seen = [], set()
    for m in re.finditer(r'<a class="h22-card hub-card[^"]*" href="([^"]+)">.*?<span class="h22-name">([^<]+)</span>', main, re.S):
        out.append((m.group(1), unescape(m.group(2)).strip()))
    if not out:   # календарь и инструкции: обычные ссылки на тайтлы/гайды внутри main
        for m in re.finditer(r'<a [^>]*href="(/(?:[a-z]{2}(?:-br)?/)?(?:movies|games|tv|anime|guides)/[^/"]+/)"[^>]*>([^<]{2,120})</a>', main):
            out.append((m.group(1), unescape(m.group(2)).strip()))
    res = []
    for h, n in out:
        if h in seen:
            continue
        seen.add(h)
        res.append({'@type': 'ListItem', 'position': len(res) + 1, 'name': n, 'url': base + h})
    return res


def finalize(DIST, BASE, FACTS, today=None):
    today = (today or date.today()).isoformat()
    prev = _prev(BASE)
    org = {'@type': 'Organization', '@id': BASE + ORG_ID, 'name': 'mutespoilers', 'url': BASE + '/',
           'logo': {'@type': 'ImageObject', 'url': BASE + '/icon-192.png', 'width': 192, 'height': 192},
           'email': FACTS['email'], 'sameAs': SAME_AS + [FACTS['links']['chrome'], FACTS['links']['firefox'], FACTS['links']['source']]}
    dates, stats = {}, {'changed': 0, 'same': 0, 'new': 0, 'article': 0, 'list': 0}
    for f in sorted(DIST.rglob('index.html')):
        path = '/' + str(f.parent.relative_to(DIST)).replace('\\', '/') + '/'
        path = '/' if path == '/./' else path
        html = f.read_text(encoding='utf-8')
        if 'name="robots" content="noindex' in html:
            continue
        h = hashlib.sha256(_text(html).encode('utf-8')).hexdigest()[:16]
        lds = LD_RE.findall(html)
        old_m = None
        for raw in lds:
            mm = re.search(r'"dateModified": "(\d{4}-\d{2}-\d{2})"', raw)
            if mm:
                old_m = mm.group(1); break
        pub = None
        for raw in lds:
            mm = re.search(r'"datePublished": "(\d{4}-\d{2}-\d{2})"', raw.split('"@type": "WebPage"', 1)[-1])
            if mm:
                pub = mm.group(1); break
        o = (prev or {}).get(path)
        if prev is None:            # нет связи с живым сайтом: даты только из данных
            m, p = old_m, pub
        elif o is None:             # первая сверка: текст мог поменяться после даты в данных (прогноз меняется каждый день) — честно «сегодня»
            m, p = today, pub or today; stats['new'] += 1
        elif o['h'] == h:
            m, p = o['m'], o.get('p') or pub or o['m']; stats['same'] += 1
        else:
            m, p = today, o.get('p') or pub or today; stats['changed'] += 1
        if m and p and p > m:
            p = m
        dates[path] = {'h': h, 'm': m, 'p': p}

        # разметка
        first = LD_RE.search(html)
        try:
            data = json.loads(first.group(1)) if first else {'@context': 'https://schema.org'}
        except ValueError:
            continue
        graph = data.get('@graph') or ([{k: v for k, v in data.items() if k != '@context'}] if '@type' in data else [])
        kind = _kind(path, html)
        canon = re.search(r'<link rel="canonical" href="([^"]+)"', html)
        url = canon.group(1) if canon else BASE + path
        lang = (re.search(r'<html lang="([^"]+)"', html) or [None, 'en'])[1]
        title = unescape((re.search(r'<title>([^<]*)</title>', html) or [None, ''])[1])
        desc = _meta(html, 'description')
        for n in graph:   # издатель: ссылка на одну организацию; дата обновления: честная
            if isinstance(n, dict):
                if isinstance(n.get('publisher'), dict) and n['publisher'].get('@type') == 'Organization':
                    n['publisher'] = {'@id': BASE + ORG_ID}
                if 'dateModified' in n and m:
                    n['dateModified'] = m
        page = next((n for n in graph if isinstance(n, dict) and n.get('@type') == 'WebPage'), None)
        if not page:
            page = {'@type': 'WebPage', '@id': url + '#page', 'url': url, 'name': title, 'inLanguage': lang}
            if desc:
                page['description'] = desc
            graph.append(page)
        page.setdefault('isPartOf', {'@type': 'WebSite', '@id': BASE + '/#site', 'name': 'mutespoilers', 'url': BASE + '/', 'publisher': {'@id': BASE + ORG_ID}})
        if m:
            page['dateModified'] = m
        if p and kind == 'article':
            page.setdefault('datePublished', p)
        if not any(isinstance(n, dict) and n.get('@id') == BASE + ORG_ID for n in graph):
            graph.append(org)
        if kind == 'article' and not any(isinstance(n, dict) and n.get('@type') == 'Article' for n in graph):
            art = {'@type': 'Article', '@id': url + '#article', 'headline': title[:110], 'inLanguage': lang,
                   'mainEntityOfPage': {'@id': page.get('@id', url)}, 'author': {'@id': BASE + ORG_ID}, 'publisher': {'@id': BASE + ORG_ID},
                   'image': BASE + '/img/og.png'}
            if desc:
                art['description'] = desc
            if p:
                art['datePublished'] = p
            if m:
                art['dateModified'] = m
            if page.get('about'):
                art['about'] = page['about']
            graph.append(art); stats['article'] += 1
        if kind == 'list' and not any(isinstance(n, dict) and n.get('@type') == 'ItemList' for n in graph):
            items = _items(html, BASE)
            if items:
                graph.append({'@type': 'ItemList', '@id': url + '#list', 'name': title, 'numberOfItems': len(items), 'itemListElement': items})
                page['mainEntity'] = {'@id': url + '#list'}
                stats['list'] += 1
        out = json.dumps({'@context': 'https://schema.org', '@graph': graph}, ensure_ascii=False).replace('</', '<\\/')
        tag = '<script type="application/ld+json">' + out + '</script>'
        html2 = html.replace(first.group(0), tag, 1) if first else html.replace('</head>', tag + '\n</head>', 1)
        if html2 != html:
            f.write_text(html2, encoding='utf-8')
    # sitemap: <lastmod> = та же честная дата
    for sm in DIST.glob('sitemap-*.xml'):
        s = sm.read_text(encoding='utf-8')
        def fix(mo):
            loc = unescape(mo.group(1)); d = dates.get(loc[len(BASE):] or '/', {}).get('m')
            return f'<url><loc>{mo.group(1)}</loc>' + (f'<lastmod>{d}</lastmod>' if d else (mo.group(2) or '')) + '</url>'
        s2 = re.sub(r'<url><loc>([^<]+)</loc>(<lastmod>[^<]*</lastmod>)?</url>', fix, s)
        if s2 != s:
            sm.write_text(s2, encoding='utf-8')
    (DIST / 'page-dates.json').write_text(json.dumps({'_note': 'Отпечатки текста страниц и честные даты обновления (site/ld22.py).', 'date': today, 'pages': dates},
                                                     ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    return stats, prev is not None
