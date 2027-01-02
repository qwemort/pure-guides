"""Глубокая страница тайтла (Антон 02.01.2027: «хорошо их делать, глубокие полезные и качественные»; DECISIONS 02.01.2027).

Есть файл data/deep/<slug>/<язык>.html → страница этого тайтла на этом языке берёт из него весь текст вместо общего шаблона.
Рядом лежат:
  test.json   — наша проверка на живых заголовках (pure-extensions: spoilershield/tools/phrase-test.py и tests/code-check.mjs);
  facts.json  — серии про запас и источники.
Формат <язык>.html: куски между метками <!-- @имя -->. Обязательны title, h1, desc, kicker, lead, ext, now, words, faq, how.
В тексте {{t.caught}} = число из test.json, {{clear}}/{{finale}}/{{checked}} = даты из данных, {{w.phrases}} и другие w.* = готовые блоки,
{{t.a+t.b}} = сумма.
Цифры проверки руками не пишем: опечатка в имени = ошибка сборки, а не дыра на странице."""
import json
import re
from datetime import date, datetime, timedelta, timezone
from html import escape
from pathlib import Path

R = Path(__file__).resolve().parent.parent
DIR = R / 'data' / 'deep'
E = lambda s: escape(str(s), quote=True)
NEED = ('title', 'h1', 'desc', 'kicker', 'lead', 'ext', 'now', 'words', 'faq', 'how')
MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
STALE = 21   # дней: потом проверку пора повторить (предупреждение в site/check.py)
_cache = {}


def has(slug, lang):
    return (DIR / slug / f'{lang}.html').exists()


def _load(slug, lang):
    k = (slug, lang)
    if k not in _cache:
        raw = re.sub(r'\A<!--(?!\s*@)[\s\S]*?-->\s*', '', (DIR / slug / f'{lang}.html').read_text(encoding='utf-8'))
        parts = re.split(r'^<!--\s*@(\w+)\s*-->[ \t]*\n', raw, flags=re.M)
        blocks = {parts[i]: parts[i + 1].strip() for i in range(1, len(parts), 2)}
        miss = [x for x in NEED if not blocks.get(x)]
        if miss: raise SystemExit(f'deep: {slug}/{lang}.html: нет кусков {", ".join(miss)}')
        js = lambda n: json.loads((DIR / slug / n).read_text(encoding='utf-8'))
        _cache[k] = (blocks, js('test.json'), js('facts.json'))
    return _cache[k]


def long_date(d, year=False):
    return f'{MON[d.month - 1]} {d.day}' + (f', {d.year}' if year else '')


def _episodes(slug, facts):
    """[(номер, UTC)] : свежие из data/episodes.json, а если робот их потерял, запас из facts.json."""
    import episodes
    e = episodes.load()['titles'].get(slug) or {}
    eps = {int(n): at for n, at in facts.get('episodes', [])}
    if e.get('season') in (None, facts.get('season')): eps.update({int(n): at for n, at in e.get('eps') or [] if int(n) in eps})
    return sorted((n, datetime.fromtimestamp(at, timezone.utc)) for n, at in eps.items())


def _us(at): return (at - timedelta(hours=5)).date()   # вечер в США: это уже следующий день по UTC (сезон зимний, UTC−5)


# ---------- готовые блоки ({{w.имя}}) ----------
def w_phrases(c):
    T, M = c['t'], c['M']; top = max(n for _, n, _ in T['phrases'])
    rows = ''.join(f'<tr><th scope="row"><button class="chip q" type="button">{E(p)}</button></th>'
                   f'<td class="dp-bar" aria-hidden="true"><i style="width:{round(n / top * 100)}%"></i></td><td class="dp-n">{n}</td></tr>' for p, n, _ in T['phrases'])
    return (f'<div class="ms-queue" data-key="ms:{c["slug"]}:{c["lang"]}:{T["checked"]}" data-done="{E(M["x_done"])}">'
            f'<table class="dp-ph"><thead><tr><th scope="col">Phrase</th><th scope="col" colspan="2">Titles that contain it, of {T["show"]}</th></tr></thead><tbody>{rows}</tbody></table>'
            f'<p class="ms-qline"><span class="ms-count" aria-live="polite"></span> <button type="button" class="ms-reset">{E(M["x_reset"])}</button></p></div>')


def both_marks(words):
    """Фразы с апострофом — в двух видах: телефоны печатают ’, клавиатуры '."""
    out = []
    for w in words: out += [w, w.replace("'", '’')] if "'" in w else [w]
    return out


def w_line(c):
    line = ', '.join(both_marks([p for p, _, _ in c['t']['phrases']]))
    return f'<button class="copyall ms-copyline" type="button" data-text="{E(line)}">{E(c["M"]["copy_line"])}</button>'


def w_strict(c):
    return ' '.join(f'<button class="chip" type="button">{E(w)}</button>' for w in c['t']['extra']['phrases'])


def w_code(c):
    code = c['t']['extension']['code']
    return f'<p class="dp-code" aria-hidden="true">{E(code)}</p><button class="copyall ms-copyline" type="button" data-text="{E(code)}">Copy the code</button>'


def w_mail(c):
    """Письмо себе: ссылка на эту же страницу, сразу на код."""
    body = f'{c["url"]}#code'.replace('#', '%23')
    return f'<a class="ms-mail" href="mailto:?subject={E(c["name"].replace(" ", "%20"))}%20spoiler%20code&amp;body={E(body)}">{E(c["M"]["send_pc"])}</a>'


def w_map(c):
    """Карта выдачи: каждый прямоугольник = результат поиска по порядку (широкий = видео, узкий = Shorts), цвет = что он выдал."""
    T = c['t']; res = T['results']; cls = {'t': ' t', 'b': ' b', 'o': ' o', '.': ''}
    rows = ''.join(f'<div><p>{E(q)}</p><div>' + ''.join(f'<i class="{x[0]}{cls[x[1]]}"></i>' for x in m.split()) + '</div></div>' for q, m in T['map'].items())
    alt = f'{res["n"]} search results in order: {res["title"]} titles name a scene, under {res["below"]} more the text does, {res["official"]} are official trailers, {res["clean"]} say nothing.'
    lab = {'t': 'the title names a scene', 'b': 'the text under it does', 'o': 'official trailers', '.': 'nothing', **c['f'].get('map_labels', {})}
    key = ''.join(f'<li><i class="v{cls[k]}"></i><b>{n}</b> {E(lab[k])}</li>' for k, n in (('t', res['title']), ('b', res['below']), ('o', res['official']), ('.', res['clean'])))
    return (f'<figure class="dp-map"><div role="img" aria-label="{E(alt)}">{rows}</div>'
            f'<figcaption><ul>{key}</ul><p class="muted">Every search result in the order YouTube showed it. Wide is a video, narrow is a Short.</p></figcaption></figure>')


def w_schedule(c):
    now = c['now']; eps = _episodes(c['slug'], c['f']); last = eps[-1][0]; rows = ''
    first_next = next((n for n, at in eps if at > now), None)
    for n, at in eps:
        if n <= c['f'].get('premiere_eps', 0): continue
        us, eu = _us(at), at.date()
        st = 'out' if at <= now else 'next' if n == first_next else ''
        tag = {'out': '<span class="ms-st">out</span>', 'next': '<span class="ms-st ok">next</span>'}.get(st, '')
        rows += (f'<tr{" class=dp-out" if st == "out" else ""}><th scope="row">Episode {n}{", finale" if n == last else ""} {tag}</th>'
                 f'<td>{MON[us.month - 1][:3]} {us.day}</td><td>{MON[eu.month - 1][:3]} {eu.day}</td></tr>')
    wd = c['f']['weekday']   # дни недели стоят в шапке таблицы, чтобы строки были короткими; сверяем их с датами
    for n, at in eps:
        if n > c['f'].get('premiere_eps', 0) and (f'{_us(at):%A}' not in wd[0] or f'{at:%A}' not in wd[1]): print(f'deep: {c["slug"]}: серия {n} выходит не в тот день недели, что в шапке таблицы ({at:%A} UTC)')
    return ('<div class="dp-dates"><table class="ms-dates"><thead><tr><th scope="col">Episode</th><th scope="col">' + E(wd[0]) + '</th><th scope="col">' + E(wd[1]) + '</th></tr></thead>'
            f'<tbody>{rows}</tbody></table></div>')


def w_dates(c):
    """Фильм: кто видит раньше. facts.json dates: [[«2027-02-10», «где»], …]; прошедшее тише, ближайшее с меткой."""
    rows, nxt = '', next((d for d, _ in c['f']['dates'] if d >= c['now'].date().isoformat()), None)
    for d, where in c['f']['dates']:
        x = date.fromisoformat(d); past = x < c['now'].date()
        tag = ' <span class="ms-st ok">next</span>' if d == nxt else ''
        rows += f'<tr{" class=dp-out" if past else ""}><th scope="row">{MON[x.month - 1][:3]} {x.day}{tag}</th><td>{E(where)}</td></tr>'
    return f'<div class="dp-dates dp-where"><table class="ms-dates"><thead><tr><th scope="col">Date</th><th scope="col">Who can watch</th></tr></thead><tbody>{rows}</tbody></table></div>'


APPS = [('X', 'x', 'Notifications, gear icon, Muted, Muted words. One phrase at a time.'),
        ('TikTok', 'tiktok', 'Profile, menu, Settings and privacy, Content preferences, Filter keywords. One at a time, then turn on Smart filter: it hides similar spellings too.'),
        ('Threads', 'threads', 'Profile, menu, Content preferences, Hidden words, New filter.'),
        ('Instagram', 'instagram', 'Profile, menu, Content preferences, Specific words and phrases. Paste the whole line. It cleans suggested posts only, not the accounts you follow.'),
        ('Bluesky', 'bluesky', 'Settings, Moderation, Mute words and tags, then Text and tags. One at a time.')]


def w_apps(c):
    """Куда вставлять: пути меню одни для всех тайтлов (сверены со справками 02.01.2027), строка про Reddit своя (facts.json reddit)."""
    row = lambda n, t, a='': f'<div><dt>{n}</dt><dd>{t}{a}</dd></div>'
    return ('<dl class="dp-apps">' + ''.join(row(n, t, f' <a href="/guides/{g}/">Steps for {n}</a>') for n, g, t in APPS)
            + row('Reddit', 'It has no word mute. ' + E(c['f']['reddit']))
            + row('YouTube', 'No word mute at all. Use the part below on a computer, and skip Shorts on the phone. <a href="/guides/youtube/">Steps for YouTube</a>') + '</dl>')


def w_steps(c):
    return ('<ol class="dp-steps"><li>Click the Spoiler Blocker icon in your browser and open "Share".</li><li>Put the code into "Paste a code from a friend".</li>'
            '<li>Press "Add these lists".</li></ol>')


def w_credits(c): return c['credits']


def w_sources(c):
    return '<ul class="dp-src">' + ''.join('<li>' + E(x['what']) + ': ' + (f'<a href="{E(x["url"])}" rel="nofollow noopener">{E(x["site"])}</a>' if x.get('url') else E(x['site'])) + '</li>' for x in c['f']['sources']) + '</ul>'


WIDGETS = {k[2:]: v for k, v in globals().items() if k.startswith('w_')}


def _dig(o, path, where):
    for p in path.split('.'):
        try: o = o[int(p)] if isinstance(o, list) else o[p]
        except (KeyError, IndexError, ValueError): raise SystemExit(f'deep: {where}: нет значения {{{{{path}}}}}')
    return o


def phrases(slug, lang):
    """Проверенные фразы тайтла для меню шапки (home22) или None."""
    return [p for p, _, _ in _load(slug, lang)[1]['phrases']] if has(slug, lang) else None


def page(t, lang, M, name, url, credits='', now=None):
    """dict(title, h1, desc, kicker, lead, ext, now, words, faq=[(вопрос, ответ)], faq_html, how) или None, если глубокой страницы нет."""
    slug = t['slug']
    if not has(slug, lang): return None
    now = now or datetime.now(timezone.utc)
    blocks, T, F = _load(slug, lang)
    eps = _episodes(slug, F)
    th = (t.get('intel') or {}).get('threat') or {}
    chk = date.fromisoformat(T['checked'])
    c = dict(t=T, f=F, M=M, slug=slug, lang=lang, name=blocks['h1'], url=url, now=now, credits=credits)
    vals = {'checked': long_date(chk), 'checked_y': long_date(chk, True), 'name': E(blocks['h1'])}
    if eps: vals['finale'] = long_date(_us(eps[-1][1]))
    if th.get('all_clear') or eps: vals['clear'] = long_date(date.fromisoformat(th['all_clear']) if th.get('all_clear') else _us(eps[-1][1]) + timedelta(days=21))

    def sub(m):
        k = m.group(1)
        if k.startswith('w.'):
            if k[2:] not in WIDGETS: raise SystemExit(f'deep: {slug}/{lang}: нет блока {{{{{k}}}}}')
            return WIDGETS[k[2:]](c)
        if k.startswith(('t.', 'f.')):                    # {{t.a.b}} или сумма {{t.a.b+t.c.d}}
            v = [_dig(c[x[0]], x[2:], f'{slug}/{lang}') for x in k.split('+')]
            return E(sum(v) if len(v) > 1 else v[0])
        if k not in vals: raise SystemExit(f'deep: {slug}/{lang}: нет значения {{{{{k}}}}}')
        return vals[k]
    out = {k: re.sub(r'\{\{([\w.+]+)\}\}', sub, v) for k, v in blocks.items()}
    plain = lambda s: re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', s)).strip()
    import html as _h
    out['faq'] = [(_h.unescape(plain(q)), _h.unescape(plain(a))) for q, a in re.findall(r'<dt>([\s\S]*?)</dt>\s*<dd>([\s\S]*?)</dd>', out['faq'])]
    if len(out['faq']) < 3: raise SystemExit(f'deep: {slug}/{lang}: вопросов меньше трёх')
    for k in ('title', 'desc', 'kicker', 'h1', 'tab_now'):
        if k in out: out[k] = _h.unescape(plain(out[k]))
    return out


def check(titles, B, W, today=None):
    """R26: глубокие страницы. Файл есть только у живого тайтла, проверка не старше STALE дней, числа на месте, без длинных тире."""
    today = today or date.today(); slugs = {t['slug']: t for t in titles}
    for d in sorted(DIR.glob('*/')) if DIR.exists() else []:
        if d.name not in slugs: B('R26', f'data/deep/{d.name}: такого тайтла нет'); continue
        for f in d.glob('*.html'):
            raw = f.read_text(encoding='utf-8')
            if re.search('[—–]', re.sub(r'<!--[\s\S]*?-->', '', raw)): B('R26', f'data/deep/{d.name}/{f.name}: длинное тире в тексте')
            T = json.loads((d / 'test.json').read_text(encoding='utf-8'))
            age = (today - date.fromisoformat(T['checked'])).days
            if age > STALE and (slugs[d.name].get('run') or {}).get('state') != 'ended':
                W('R26w', f'data/deep/{d.name}: проверке {age} дней, пора повторить (phrase-test.py) и обновить числа')
            if 'extension' not in T: B('R26', f'data/deep/{d.name}/test.json: нет проверки расширения (tests/code-check.mjs)')
