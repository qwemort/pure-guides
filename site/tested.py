"""Списки слов на обычных страницах тайтлов (Антон 02.01.2027: «лучше сделаем всё до 9 числа»).

До 02.01 страница советовала «название + ending / spoiler / leak». Проверка на 3471 живом заголовке: такие фразы ловят 1%, само название
и его написания 96%. Теперь главный список = название, слитная форма (#хэштег), форма на 's и прозвища, а рядом честные числа проверки.
  data/tested/<язык>.json  числа (пишет tools/phrase-pick.mjs, руками не править): сколько заголовков ловит каждая фраза
  words.<язык>.basic       фразы из проверки; wide = одно широкое слово (прячет и чужое); aka = другие написания, которых в выборке не было
Нет проверки на языке → страница показывает те же слова без чисел (fallback)."""
import json
import re
from datetime import date
from html import escape
from pathlib import Path

import deep

R = Path(__file__).resolve().parent.parent
E = lambda s: escape(str(s), quote=True)
_c = {}
NUM = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten']


def load(lang):
    if lang not in _c:
        p = R / 'data' / 'tested' / f'{lang}.json'
        _c[lang] = json.loads(p.read_text(encoding='utf-8')) if p.exists() else {'titles': {}}
    return _c[lang]


def get(slug, lang): return load(lang)['titles'].get(slug)


def names(W, full=''):
    """Все имена тайтла для выгрузок (Discord, Reddit, uBlock, чат): сначала широкое слово, потом проверенные фразы, другие написания, герои.
    full = полное название: с двоеточием это отдельное написание, «avengers doomsday» не ловит «Avengers: Doomsday» (02.01.2027)."""
    full = re.sub(r'\s*\([^)]*\)\s*$', '', full or '').lower(); full = [full] if re.search(r'[:\-]', full) else []
    a = list(dict.fromkeys((W.get('wide') or []) + (W.get('basic') or [])[:1] + full + (W.get('basic') or []) + (W.get('aka') or []) + (W.get('balanced') or [])))
    return [w for w in a if w and not (w.endswith("'s") and w[:-2] in a)]      # «frieren's» ловится и так: после имени может стоять любой знак


def catch(T): return bool(T and T.get('wide')) and T['caught'] / T['n'] < 0.5     # узкие фразы ловят меньше половины: честнее начать с широкого слова


def line(W, T=None):
    """Список одной строкой: проверенные фразы, написания с двоеточием и без, другие формы; апостроф в двух видах."""
    a = (list(W.get('wide') or []) if catch(T) else []) + list(W.get('basic') or []) + [x for x, _ in (T or {}).get('spell', [])] + list(W.get('aka') or [])
    return ', '.join(deep.both_marks(list(dict.fromkeys(a)))[:30])


# --- русский (02.01.2027): те же числа, свои предложения
NUMR = ['Ноль', 'Одна', 'Две', 'Три', 'Четыре', 'Пять', 'Шесть', 'Семь', 'Восемь', 'Девять', 'Десять']
MONR = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']
pl = lambda n, a, b, c: a if n % 10 == 1 and n % 100 != 11 else b if n % 10 in (2, 3, 4) and n % 100 not in (12, 13, 14) else c
Q = lambda x: f'«{E(x)}»'
HEAD = {'en': ('Phrase', 'Titles that contain it, of {n}'), 'ru': ('Фраза', 'Сколько заголовков, из {n}')}


def notes_ru(T, name):
    P, n, got, wide = T['phrases'], T['n'], T['caught'], T.get('wide'); out = []; k = len(P)
    of = lambda x: f'все {n}' if x == n else f'{x} из {n}'
    if wide:
        w = Q(wide['p']); why = E(wide['why']); more = wide['all'] - got; few = f'{k} {pl(k, "узкая фраза ловит", "узкие фразы ловят", "узких фраз ловят")}'
        if catch(T): out.append(f'<b>Подвох:</b> {w} {why}. Зато {few} только {of(got)}.')
        elif not more: out.append(f'<b>Вместе они ловят {of(got)}.</b> Добавлять ещё и {w} не нужно: нового не найдёт, а лишнее спрячет.')
        elif more <= 3: out.append(f'<b>{few[0].upper() + few[1:]} {of(got)}.</b> Просто {w} добавит всего {more}, но {why}.')
        else: out.append(f'<b>Узко или широко?</b> {few} {of(got)} и почти не прячут лишнего. Просто {w} поднимает до {wide["all"]}, но {why}.')
    elif k == 1: out.append(f'<b>Хватает {Q(P[0][0])}.</b> Это есть в {got} из {n} заголовков.')
    else: out.append(f'<b>Вместе они ловят {of(got)}.</b>' + (f' Одна первая фраза ловит {P[0][1]}.' if P[0][1] < got else ''))
    low = [p for p, _ in P]; yo = next(((a, b) for a in low for b in low if 'ё' in a and a.replace('ё', 'е') == b), None)
    stem = lambda x: ' '.join(w[:4] for w in x.split()); flat = lambda x: x.replace('ё', 'е')
    case = next((b for i, a in enumerate(low) for b in low[i + 1:] if ' ' in a and re.search('[а-я]', a) and stem(flat(a)) == stem(flat(b)) and flat(a) != flat(b)), None)      # «монолог фармацевта» и «монолога фармацевта»
    if yo: out.append(f'<b>«ё» и «е» мы считаем отдельно.</b> Пишут и {Q(yo[0])}, и {Q(yo[1])}, поэтому в списке есть оба вида.')
    if case: out.append(f'<b>Падежи тоже считаются отдельно.</b> {Q(case)} это уже другая фраза, фильтр может её не узнать.')
    joined = next(((a, c) for a, c in P if ' ' not in a and c > 1 and any(re.sub(r'[^a-zа-яё0-9]', '', b.lower()) == a for b, _ in P if b != a and ' ' in b)), None)
    if joined: out.append(f'<b>Хэштег это отдельное слово.</b> {Q(joined[0])} есть в {joined[1]} {pl(joined[1], "заголовке", "заголовках", "заголовках")}, вариант с пробелами его не ловит.')
    short = re.sub(r'\s*:\s*', ' ', re.sub(r'\s*\([^)]*\)', '', name)).lower(); short = re.sub(r' (фильм|сериал|ремейк)$', '', short); short = short if len(short) <= 30 else low[0]; hit, tried = T['combos']['hit'], T['combos']['n']; say = T.get('says') or {}; warn = say.get('spoiler', 0)
    out.append(f'<b>Не трать место на {Q(short + " концовка")} и {Q(short + " спойлеры")}.</b> Мы проверили {tried} {pl(tried, "такую фразу", "такие фразы", "таких фраз")}: ' + ('их нет ни в одном заголовке.' if not hit else f'все вместе они есть в {hit} из {n}.')
               + (f' Само слово «спойлер» есть только в {"одном" if warn == 1 else f"{warn} из {n}"}.' if warn else ' Слова «спойлер» нет вообще ни в одном.'))
    kinds = [f'{c} {pl(c, *w)}' for c, w in ((say.get('trailer', 0), ('трейлер', 'трейлера', 'трейлеров')), (say.get('tell', 0), ('разбор или обзор', 'разбора и обзора', 'разборов и обзоров')), (say.get('num', 0), ('ролик с номером серии или главы', 'ролика с номером серии или главы', 'роликов с номером серии или главы'))) if c >= 3]
    if kinds: out.append(f'<b>Что было в выдаче:</b> {", ".join(kinds)}.')
    miss = n - (wide['all'] if wide else got)
    if miss: out.append(f'<b>Что всё равно проскочит:</b> {miss} из {n}, там название написано иначе, на другом языке или его нет совсем.')
    return '<ul class="dp-notes">' + ''.join(f'<li>{x}</li>' for x in out) + '</ul>'


def heading_ru(T):
    k = len(T['phrases'])
    if catch(T): return 'Одно слово работает, но с подвохом'
    if k == 1: return 'Одно слово, которое работает' if ' ' not in T['phrases'][0][0] else 'Одна фраза, которая работает'
    return f'{NUMR[k] if k < len(NUMR) else k} {pl(k, "фраза", "фразы", "фраз")}, ' + ('с которых начать' if T.get('wide') else 'которые работают')


def table(T, slug, lang, M):
    rows = [(p, n, '') for p, n in T['phrases']]
    if catch(T): rows = [(T['wide']['p'], T['wide']['n'], '')] + [(p, n, ' class="dp-next"' if i == 0 else '') for i, (p, n, _) in enumerate(rows)]
    elif T.get('wide'): rows.append((T['wide']['p'], T['wide']['n'], ' class="dp-next dp-wide"'))
    top = max([n for _, n, _ in rows] + [1])
    body = ''.join(f'<tr{c}><th scope="row"><button class="chip q" type="button">{E(p)}</button></th>'
                   f'<td class="dp-bar" aria-hidden="true"><i style="width:{max(2, round(n / top * 100))}%"></i></td><td class="dp-n">{n}</td></tr>' for p, n, c in rows)
    return (f'<div class="ms-queue" data-key="ms:{slug}:{lang}:{T["checked"]}" data-done="{E(M["x_done"])}">'
            f'<table class="dp-ph"><thead><tr><th scope="col">{HEAD[lang][0]}</th><th scope="col" colspan="2">{HEAD[lang][1].format(n=T["n"])}</th></tr></thead><tbody>{body}</tbody></table>'
            f'<p class="ms-qline"><span class="ms-count" aria-live="polite"></span> <button type="button" class="ms-reset">{E(M["x_reset"])}</button></p></div>')


def notes(T, t, name):
    """Выводы из чисел этого тайтла. Ничего не выдумываем: каждое предложение собирается из data/tested."""
    P, n, got, wide = T['phrases'], T['n'], T['caught'], T.get('wide'); out = []
    of = lambda k: f'all {n}' if k == n else f'{k} of the {n}'
    if wide:
        w = f'"{E(wide["p"])}"'; why = E(wide['why']) + (', so other posts go with it' if wide['why'].startswith('is ') else ''); more = wide['all'] - got
        few = f'The {len(P)} narrow phrases match' if len(P) > 1 else 'The narrow phrase matches'
        if catch(T): out.append(f'<b>The catch:</b> {w} {why}. {few} only {of(got)}.')
        elif not more: out.append(f'<b>Together they match {of(got)}.</b> You do not need plain {w}: it finds nothing new and {why}.')
        elif more <= 3: out.append(f'<b>{few} {of(got)}.</b> Plain {w} adds only {more} more, and it {why}.')
        else: out.append(f'<b>Narrow or wide?</b> {few} {of(got)} and {"hide" if len(P) > 1 else "hides"} little else. Plain {w} brings it to {wide["all"]}, but it {why}.')
    elif len(P) == 1: out.append(f'<b>"{E(P[0][0])}" is enough.</b> It is in {of(got)} titles.')
    else: out.append(f'<b>Together they match {of(got)}.</b>' + (f' The first one alone matches {P[0][1]}.' if P[0][1] < got else ''))
    if T.get('spell'):
        (a, x), (b, y) = T['spell'][:2]
        out.append(f'<b>Write it both ways.</b> {x} titles say "{E(a)}" and {y} say "{E(b)}". We count them together, your app may not.')
    joined = next(((a, k) for a, k in P if ' ' not in a and k > 1 and any(re.sub(r'[^a-z0-9]', '', b.lower()) == a for b, _ in P if b != a and re.search(r'[\s\-:.]', b))), None)
    if joined: out.append(f'<b>Hashtags are a separate word.</b> "{E(joined[0])}" is in {joined[1]} of the titles, and the version with spaces does not catch it.')
    short = re.sub(r'\s*:\s*', ' ', re.sub(r'\s*\([^)]*\)', '', name)).lower(); short = short if len(short) <= 30 else P[0][0]
    hit, tried = T['combos']['hit'], T['combos']['n']
    say = T.get('says') or {}; warn = say.get('spoiler', 0)
    out.append(f'<b>Skip "{E(short)} ending" and "{E(short)} spoilers".</b> We tried {tried} phrases like that and ' + ('not one title contains them.' if not hit else f'all of them together match {hit} of the {n}.')
               + (f' Only {warn} title{"" if warn == 1 else "s"} even say{"s" if warn == 1 else ""} "spoiler".' if warn else ' No title has the word "spoiler" at all.'))
    kinds = [f'{k} {w}' for k, w in ((say.get('trailer', 0), 'trailers'), (say.get('tell', 0), 'endings, recaps, reviews or breakdowns'), (say.get('num', 0), 'with an episode or chapter number')) if k >= 3]
    if kinds: out.append(f'<b>What came up in the search:</b> {", ".join(kinds)}.')
    miss = n - (wide['all'] if wide else got); foreign = min(T.get('foreign', 0), miss)
    if miss:
        rest = 'worded differently or without the name'
        out.append(f'<b>What still gets through:</b> ' + (f'{miss} of the {n}, in {"another language" if miss == 1 else "other languages"}.' if foreign == miss else f'{foreign} in other languages and {miss - foreign} {rest}.' if foreign else f'{miss} of the {n}, {rest}.'))
    return '<ul class="dp-notes">' + ''.join(f'<li>{x}</li>' for x in out) + '</ul>'


def heading(T):
    k = len(T['phrases']); num = NUM[k] if k < len(NUM) else str(k)
    if catch(T): return f'One {"phrase" if " " in T["wide"]["p"] else "word"} that works, with a catch'
    if T.get('wide'): return f'{num} phrase{"" if k == 1 else "s"} to start with'
    return f'One {"phrase" if " " in T["phrases"][0][0] else "word"} that works' if k == 1 else f'{num} phrases that work'


def section(t, lang, S, M, name, names_html):
    """(блок слов, блок «куда вставлять») для языка с проверкой или None."""
    T = get(t['slug'], lang)
    if not T or lang not in HEAD: return None
    W = t['words'][lang]; d = date.fromisoformat(T['checked']); ru = lang == 'ru'
    how = (f'Проверено {d.day} {MONR[d.month - 1]} {d.year}: мы искали на YouTube {Q(T["q"])} и взяли 50 видео из выдачи. <a href="/ru/methodology/">Как мы проверяем</a>' if ru else
           f'Checked on {deep.long_date(d, True)}: we searched YouTube for "{E(T["q"])}" and took the 50 videos it gave. <a href="/methodology/">How we check</a>')
    words = (f'<section id="mute-words" class="ms-words dp"><h2>{E(heading_ru(T) if ru else heading(T))}</h2><p>{E(S["w_intro"])}</p>{table(T, t["slug"], lang, M)}'
             f'<p class="dp-act"><button class="copyall ms-copyline" type="button" data-text="{E(line(W, T))}">{E(M["copy_line"])}</button> '
             f'<button type="button" class="ms-share" data-ok="{E(S["copied"])}">{E(M["share"])}</button></p>{notes_ru(T, name) if ru else notes(T, t, name)}'
             f'<p class="dp-how muted">{how}</p>'
             f'{names_html}</section>')
    if ru: return words, None      # «куда вставить» по-русски остаётся с шагами: коротких гайдов по каждому приложению мало
    where = (f'<section id="where" class="ms-where dp"><h2>{E(S["where_h"])}</h2><p>Choose the app you scroll. The guide shows where its filter is.</p>{APPS}'
             f'<p class="muted">Reddit: {S["plat_reddit"][0].lower() + S["plat_reddit"][1:]}</p></section>')
    return words, where


APPS = '<ul class="dp-apps dp-apps1">' + ''.join(f'<li><a href="/guides/{g}/"><b>{n}</b></a></li>' for n, g, _ in deep.APPS) + '</ul>'   # только названия: что и куда нажать, написано в гайде


def faq_words(W, S):
    """Ответ на «какие слова скрыть»: само название и написания, без старого совета «вместе со словом ending»."""
    return S['w_faq'].format(list=', '.join(((W.get('basic') or []) + (W.get('wide') or []))[:5]))


def check(titles, B, W, today=None):
    """R27: проверенные списки. Фразы на странице = фразы проверки; проверке не больше 60 дней (предупреждение)."""
    today = today or date.today()
    for lang in ('en', 'ru'):
        D = load(lang)
        for t in titles:
            T = D['titles'].get(t['slug']); w = (t['words'].get(lang) or {})
            junk = [x for x in w.get('basic') or [] if lang == 'en' and re.search(r' (spoilers?|ending|leaks?)$', x)]
            if junk: B('R27', f'{t["slug"]}: в главном списке фразы, которые ничего не ловят: {", ".join(junk)}')
            if not T: continue
            if [p for p, _ in T['phrases']] != list(w.get('basic') or []): B('R27', f'{t["slug"]} ({lang}): words.basic не совпадает с data/tested/{lang}.json')
            if (T['n'] - T['caught']) < 0 or not T['phrases']: B('R27', f'{t["slug"]} ({lang}): числа проверки не сходятся')
        if D['titles']:
            age = (today - date.fromisoformat(min(x['checked'] for x in D['titles'].values()))).days
            if age > 60: W('R27w', f'списки слов ({lang}) проверены {age} дней назад, пора повторить: Actions → phrase-sample, потом tools/phrase-pick.mjs')
