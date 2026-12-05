"""Проверки дизайна 22 (04.12.2026), правило R25. Вызывается из site/check.py после сборки.
  R25a ни одной цифры/даты руками в шаблонах шапки и главной; «N spoiler days» на главной = пересчёт по данным (своя, отдельная реализация правила)
  R25c контраст 4.5:1 у всех пар токенов текст/фон дизайна 22
  R25d ноль внешних запросов: никаких шрифтов, стилей, скриптов с чужих адресов (исключение: капча на /request/)
  R25e анимации и переходы только transform/opacity, есть блок prefers-reduced-motion с выключением
  R25f все 5 языков главной собраны и в них новая шапка и календарь
  R25h разметка для ИИ: на каждой странице организация, у статей Article, у каталогов ItemList (site/ld22.py, 05.12.2026)
  R25g почта и ссылки mailto: внутри <!--email_off--> (иначе Cloudflare делает из них битую ссылку /cdn-cgi/l/email-protection, 05.12.2026)
(R25b «скрины 1280/390 без наездов» — tools/layout-check.py, ширины 1280 и 390.)
"""
import calendar as _cal
import json
import re
from datetime import date, timedelta
from pathlib import Path

R = Path(__file__).resolve().parent.parent
SITE = R / 'site'
DIST = R / 'dist'


def _d(s):
    try:
        return date.fromisoformat(s or '')
    except ValueError:
        return None


def spoiler_days(titles, y, m):
    """Независимый пересчёт правила «спойлер-день» (зеркало home22.spoiler_events, написано отдельно)."""
    days = set()
    for t in titles:
        if (t.get('run') or {}).get('state') == 'ended':
            continue
        rel = _d(t['release'].get('date'))
        if not rel:
            continue
        cand = [rel]
        for x in (t.get('intel') or {}).get('facts') or []:
            d, ty, pl = _d(x.get('date')), x.get('type'), (x.get('place') or '').strip().lower()
            if not d:
                continue
            gap = (rel - d).days
            if ty in ('world_premiere', 'review_embargo', 'social_embargo') and abs(gap) <= 30:
                cand.append(d)
            elif ty == 'early_screening' and 0 <= gap <= 10:
                cand.append(d)
            elif ty == 'release_country' and pl and pl not in ('worldwide', 'global', 'world', 'international', 'everywhere') and 0 < gap <= 30:
                cand.append(d)
        days |= {d for d in cand if d.year == y and d.month == m}
    return len(days)


def lum(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def ratio(a, b):
    la, lb = sorted((lum(a), lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def check(titles, wave0, B, W, today=None):
    today = today or date.today()
    css = (SITE / 'static/ms22.css').read_text(encoding='utf-8')
    # R25a: в шаблонах нет вписанных цифр в тексте (только из данных)
    for name in ('home.html', '_header22.html'):
        raw = (SITE / 'templates' / name).read_text(encoding='utf-8')
        txt = re.sub(r'\{#.*?#\}|\{%.*?%\}|\{\{.*?\}\}', ' ', raw, flags=re.S)
        txt = re.sub(r'<[^>]+>', ' ', txt)
        for m in re.finditer(r'\d+', txt):
            B('R25', f'{name}: цифра «{m.group(0)}» вписана в шаблон руками (должна прийти из данных)')
    ui = json.loads((SITE / 'content/ui22.json').read_text(encoding='utf-8'))
    for lang, v in ui.items():
        if lang.startswith('_'):
            continue
        for k, s in v.items():
            if k in ('facts', 'demo_who'):   # facts: «3 сайта», «+3», «$0» из PRODUCT.md ({lists}/{req} из данных); demo_who: подписи картинки-примера («1 ч назад»)
                continue
            for s1 in (s if isinstance(s, list) else [s] if isinstance(s, str) else []):
                if isinstance(s1, str) and re.search(r'\d', s1.replace('{n}', '')):
                    B('R25', f'ui22.json {lang}.{k}: цифра в тексте «{s1[:40]}»')
    want = spoiler_days(titles, today.year, today.month)
    for lang in wave0:
        f = DIST / ('' if lang == 'en' else lang.lower()) / 'index.html'
        if not f.exists():
            B('R25', f'главная {lang} не собрана'); continue
        raw = f.read_text(encoding='utf-8')
        # R25f: шапка, меню и календарь на месте
        for need, what in (('class="top h22"', 'шапка 22'), ('id="m-titles"', 'меню Titles'), ('id="m-lists"', 'меню Mute lists'),
                           ('id="m-cal"', 'меню Calendar'), ('class="g-grid"', 'календарь месяца')):
            if need not in raw:
                B('R25', f'главная {lang}: нет «{what}»')
        m = re.search(r'class="g-n" data-n="(\d+)">(\d+)<', raw)
        if not m:
            B('R25', f'главная {lang}: нет числа «N spoiler days»'); continue
        if int(m.group(1)) != want or int(m.group(2)) != want:
            B('R25', f'главная {lang}: «{m.group(1)} spoiler days», а по данным {want}')
        hot = len(re.findall(r'<li class="g-c hot', raw.split('class="g-grid"', 1)[1].split('</ol>', 1)[0]))
        if hot != want:
            B('R25', f'главная {lang}: в календаре {hot} цветных дней, а «N» = {want}')
        n8 = raw.split('id="m-cal"', 1)[1].split('h22-foot', 1)[0].count('class="h22-cap"') - 1
        if n8 != 8:
            B('R25', f'главная {lang}: в меню Calendar {n8} дней вместо 8')
    # R25c: контраст токенов
    root = dict(re.findall(r'--([\w-]+):(#[0-9A-Fa-f]{6})', css.split('body{', 1)[0]))
    pairs = [('text', 'bg'), ('text', 'card'), ('text', 'deep'), ('text', 'raise'), ('muted', 'bg'), ('muted', 'card'), ('muted', 'deep'), ('muted', 'raise'),
             ('dim', 'bg'), ('dim', 'card'), ('dim', 'raise'), ('signal', 'bg'), ('signal', 'card'), ('signal', 'deep'), ('on-signal', 'signal'),
             ('k-film', 'raise'), ('k-game', 'raise'), ('k-anime', 'raise'), ('k-series', 'raise'), ('k-game', 'bg'), ('k-anime', 'bg'), ('k-series', 'bg'),
             ('on-signal', 'k-film'), ('on-signal', 'k-game'), ('on-signal', 'k-anime'), ('on-signal', 'k-series')]
    for a, b in pairs:
        if a not in root or b not in root:
            B('R25', f'контраст: нет токена --{a} или --{b}'); continue
        r = ratio(root[a], root[b])
        if r < 4.5:
            B('R25', f'контраст --{a} на --{b}: {r:.2f} < 4.5')
    # R25d: ноль внешних запросов
    ext = re.compile(r'<(?:link|script|img|iframe|source)\b[^>]*\b(?:href|src)="(https?:)?//(?!mutespoilers\.com)[^"]+"', re.I)
    for f in DIST.rglob('*.html'):
        raw = f.read_text(encoding='utf-8')
        raw = re.sub(r'<link rel="(?:canonical|alternate)"[^>]*>', '', raw)
        for m in ext.finditer(raw):
            tag = m.group(0)
            if 'challenges.cloudflare.com/turnstile' in tag and '/request/' in str(f):
                continue
            B('R25', f'{f.relative_to(DIST)}: внешний запрос {tag[:90]}')
    for f in DIST.rglob('*.css'):
        for m in re.finditer(r'@import|url\(\s*["\']?(?:https?:)?//', f.read_text(encoding='utf-8')):
            B('R25', f'{f.name}: внешний файл в стилях ({m.group(0)})')
    # R25g: Cloudflare не должен переписывать почту и mailto: в битую ссылку
    for f in DIST.rglob('*.html'):
        raw = f.read_text(encoding='utf-8')
        if ('mailto:' in raw or re.search(r'[\w.+-]+@[\w-]+\.[a-z]{2,}', raw)) and not re.search(r'<body[^>]*><!--email_off-->.*<!--/email_off--></body>', raw, re.S):
            B('R25', f'{f.relative_to(DIST)}: почта или mailto: без <!--email_off--> (Cloudflare сделает битую ссылку)')
    # R25h: разметка для ИИ (site/ld22.py)
    import json as _j
    for f in DIST.rglob('index.html'):
        raw = f.read_text(encoding='utf-8')
        if 'content="noindex' in raw:
            continue
        m = re.search(r'<script type="application/ld\+json">(.*?)</script>', raw, re.S)
        rel = '/' + str(f.parent.relative_to(DIST)).replace('\\', '/') + '/'
        try:
            types = [n.get('@type') for n in _j.loads(m.group(1)).get('@graph', [])] if m else []
        except ValueError:
            B('R25', f'{rel}: разметка для поиска не читается'); continue
        r2 = re.sub(r'^/[a-z]{2}(-br)?/', '/', rel)
        if 'Organization' not in types:
            B('R25', f'{rel}: нет организации в разметке')
        if re.fullmatch(r'/(movies|games|tv|anime|guides)/[^/]+/', r2) and 'Article' not in types:
            B('R25', f'{rel}: статья без Article')
        if r2 in ('/movies/', '/games/', '/tv/', '/anime/', '/calendar/', '/guides/') and 'ItemList' not in types:
            B('R25', f'{rel}: каталог без ItemList')
    # R25e: анимации только transform/opacity
    for name, body in re.findall(r'@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^}]*\})*)\s*\}', css):
        for prop in re.findall(r'([\w-]+)\s*:', re.sub(r'[\d.]+%|from|to', '', body)):
            if prop not in ('opacity', 'transform'):
                B('R25', f'анимация {name}: меняет «{prop}» (можно только transform/opacity)')
    for val in re.findall(r'transition:([^;}]+)', css):
        if val.strip().startswith('none'):
            continue
        for part in val.split(','):
            prop = part.strip().split()[0]
            if prop not in ('opacity', 'transform', 'visibility'):
                B('R25', f'переход «{part.strip()}»: можно только transform/opacity')
    rm = re.search(r'@media \(prefers-reduced-motion:reduce\)\{(.*?)\n\}', css, re.S)
    if not rm or 'animation:none' not in rm.group(1) or 'transition:none' not in rm.group(1):
        B('R25', 'нет выключения анимаций при «меньше движения» (prefers-reduced-motion)')
    else:
        anim = set(re.findall(r'([.\w-]+)\{[^}]*animation:g-', css))
        for s in anim:
            if s not in rm.group(1):
                B('R25', f'{s}: анимация не выключается при «меньше движения»')
