"""Шаблоны страниц тайтлов: игры, фильмы, сериалы, аниме (Антон 01.12.2026: «делим на 4, чтобы новые тайтлы
и все языки подтягивались по шаблону и без багов»).

Как это работает:
- Страницу любого тайтла на любом языке строит ОДИН генератор (titlepage → forecast → tabs). Отдельных копий
  страниц под языки нет: язык меняет только строки из i18n/*.json. Поэтому новый тайтл сразу выглядит как остальные.
- Этот файл описывает, что ОБЯЗАНО быть на странице каждого типа, что МОЖЕТ быть (если есть данные) и чего НЕ ДОЛЖНО быть.
- site/check.py (правило R17) сверяет с шаблоном каждую страницу каждого тайтла на каждом языке. Ошибка = выкладка
  запрещена, а робот новых тайтлов (new-titles.yml) снимает тайтл, на котором шаблон не сошёлся, и пишет об этом в Telegram.
- Вёрстку (ничего не вылезает за колонку, слова не рвутся) проверяет tools/layout-check.py в браузере.

Менять шаблон: правишь BLOCKS/SPEC здесь, потом python3 site/build.py && python3 site/check.py.
"""
import json
import re
from pathlib import Path

R = Path(__file__).resolve().parent.parent

# Блоки страницы: имя → метка в готовом HTML.
BLOCKS = {
    'h1': '<h1',
    'answers': '<section class="ms-vd"',        # карточка быстрых ответов (угроза / безопасно / выход / серия / титры)
    'tabs': 'class="ms-tabs ms-ptabs"',
    'tab_now': 'id="ptab-now"', 'tab_words': 'id="ptab-words"', 'tab_streamers': 'id="ptab-streamers"', 'tab_faq': 'id="ptab-faq"',
    'words': 'id="mute-words"', 'where': 'id="where"', 'faq': 'id="faq"',
    'cover': 'class="cv cv-', 'ext': 'class="t-ext ms-ext"', 'more': 'class="t-rel ms-rel"',
    'forecast': '<section class="fc', 'week': 'class="wk1"', 'episode': 'class="ms-ep"', 'credits': 'id="credits"',
}
COMMON = ['h1', 'answers', 'tabs', 'tab_now', 'tab_words', 'tab_faq', 'words', 'where', 'faq', 'cover', 'ext', 'more']

# Шаблон по типу: must = всегда, may = если есть данные, never = не бывает у этого типа.
SPEC = {
    'games':  {'must': COMMON, 'may': ['forecast', 'tab_streamers'],                              'never': ['episode', 'week', 'credits']},
    'movies': {'must': COMMON + ['credits'], 'may': ['forecast', 'tab_streamers'],                'never': ['episode', 'week']},
    'tv':     {'must': COMMON, 'may': ['forecast', 'week', 'episode', 'credits', 'tab_streamers'], 'never': []},
    'anime':  {'must': COMMON, 'may': ['forecast', 'week', 'episode', 'credits', 'tab_streamers'], 'never': []},
}
TAB_ORDER = ['ptab-now', 'ptab-words', 'ptab-streamers', 'ptab-faq']
# Глубокая страница (data/deep, 02.01.2027): слова первыми; прогноз по датам и «неделя» заменены своими разделами, вместо них проверка на живых заголовках.
DEEP_ORDER = ['ptab-words', 'ptab-now', 'ptab-faq', 'ptab-streamers']
DEEP_MUST = {'фразы с числами': 'class="dp-ph"', 'карта выдачи': 'class="dp-map"', 'серии или страны по датам': 'class="dp-dates', 'код для расширения': 'id="code"', 'как проверяли': 'id="how"', 'источники': 'class="dp-src"'}


def _ui_strings():
    """Английские строки интерфейса, которых не должно быть на ru/pl/pt-BR/uk страницах (значит, забыли перевод)."""
    fc = json.loads((R / 'i18n/ms-forecast.json').read_text(encoding='utf-8'))['strings']
    ms = json.loads((R / 'i18n/ms-title.json').read_text(encoding='utf-8'))['strings']
    out = {}
    for lang in ('ru', 'pl', 'pt-BR', 'uk'):
        bad = set()
        for src in (fc, ms):
            en, tr = src['en'], src.get(lang, {})
            for k, v in en.items():
                if not isinstance(v, str) or k not in tr or tr[k] == v: continue
                plain = re.sub(r'\{[^}]*\}|<[^>]+>', '|', v)
                for part in plain.split('|'):
                    part = part.strip(' .·:,')
                    if len(part) >= 12 and not re.search(r'[\\\[\]^$*+?()]', part): bad.add(part)
        out[lang.lower()] = sorted(bad)
    return out


def check(pages, titles, wave0, title_langs, B):
    """pages: {url: (file, raw, doc)}. B(rule, msg) — блокирующая ошибка."""
    import deep, forecast, episodes
    leaks = _ui_strings()
    for t in titles:
        spec = SPEC.get(t['media'])
        if not spec:
            B('R17', f"{t['slug']}: неизвестный тип «{t['media']}», шаблона нет"); continue
        for lang in title_langs(t):
            pre = '' if lang == 'en' else '/' + lang.lower()
            u = f"{pre}/{t['media']}/{t['slug']}/"
            if u not in pages:
                B('R17', f'{u}: страницы нет, хотя язык {lang} у тайтла есть'); continue
            raw = pages[u][1]
            has = {k for k, v in BLOCKS.items() if v in raw}
            for k in spec['must']:
                if k not in has: B('R17', f'{u}: нет блока «{k}» (шаблон {t["media"]})')
            for k in spec['never']:
                if k in has: B('R17', f'{u}: блок «{k}» не бывает у типа {t["media"]}')
            # «может быть» = должен быть ровно тогда, когда есть данные
            dp = deep.has(t['slug'], lang)
            for what, mark in DEEP_MUST.items():
                if dp and mark not in raw: B('R17', f'{u}: глубокая страница без блока «{what}»')
            want = {'forecast': not dp and bool(forecast.render(t, [], '#', lang)),
                    'week': not dp and bool(forecast.weekly_html(t, lang)),
                    'episode': bool(episodes.cell(t['slug'], lambda d, **k: str(d), {}, lang))}
            for k, w in want.items():
                if k in spec['may'] and w != (k in has):
                    B('R17', f'{u}: блок «{k}» {"потерялся" if w else "лишний"} (данные {"есть" if w else "нет"})')
            order = [x for x in re.findall(r'role="tab" type="button" id="(ptab-[a-z]+)"', raw)]
            if order != [x for x in (DEEP_ORDER if dp else TAB_ORDER) if x in order]:
                B('R17', f'{u}: вкладки не по порядку: {order}')
            if lang != 'en':
                body = re.sub(r'<script[\s\S]*?</script>', '', raw)
                for s in leaks.get(lang.lower(), []):
                    if s in body: B('R17', f'{u}: английский текст интерфейса «{s[:40]}» (нет перевода)'); break
