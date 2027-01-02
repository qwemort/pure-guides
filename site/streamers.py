"""Страница /streamers/ (п. 5 SITE-PLAN, Антон 28.11.2026: макет F «экран стрима + пульт», плашка OBS).

Для каждого тайтла с английскими словами — готовые фильтры чата в двух режимах:
  spo — «только спойлеры»: фразы вроде «who dies», «ending explained» + «<название> ending / spoiler* / leak*» (обычный разговор проходит);
  all — «любое упоминание»: все названия и имена (basic + balanced), для недели релиза.
Форматы сверены со справками площадок 28.11.2026:
  Twitch — Blocked terms and phrases, по одному, «*» в конце = любые окончания;
  Kick — Banned words, по одному;
  YouTube — Studio, Settings, Community / Content controls, Blocked words: через запятую (блокирует и «близкие» слова);
  Discord — AutoMod (как в lists/<slug>/discord.txt: regex ≤260 или ключевые слова);
  Reddit — AutoModerator (как в lists/<slug>/reddit-automod.yaml).
Сами списки на странице НЕ показываются (список и есть спойлер): лежат в JSON внутри страницы, видны только после «Copy».
Плюс /badge/ — плашка «Spoiler-free chat · mutespoilers.com» для OBS (прозрачный фон, noindex).
"""
import json
from datetime import date

import exports
import tested

MEDIA = {'games': 'Game', 'movies': 'Movie', 'tv': 'TV', 'anime': 'Anime'}
CHAT_UNSAFE = {'spoiler', 'spoilers', 'ending', 'leak', 'twist'}
ORDER = {'leaking': 0, 'everyone_knows': 1, 'whispers': 2, 'quiet': 3}


def _fmt(iso):
    d = date.fromisoformat(iso)
    return d.strftime('%b ') + str(d.day)


def _phase(th, rel, today):
    """Какая клетка шкалы «сейчас»: 0 шёпот, 1 утечки, 2 релиз и после, 3 отбой; None — окна нет."""
    if not th:
        return None
    t = today.isoformat()
    if t >= th['all_clear']:
        return None
    if rel and t >= rel:
        return 2
    if t >= th['leaking_from']:
        return 1
    if t >= th['whispers_from']:
        return 0
    return None


def data(titles, vocab, base, today=None):
    today = today or date.today()
    out = []
    for t in titles:
        W = (t.get('words') or {}).get('en')
        if not W:
            continue
        names = [w for w in dict.fromkeys(x.lower().strip() for x in tested.names(W, t['names'].get('en')) if x and len(x.strip()) >= 3)]
        if not names:
            continue
        name = t['names'].get('en') or t['slug']
        basic = [w.lower() for w in (W.get('wide') or []) + W.get('basic', []) if not w.endswith("'s")][:3]
        # одиночные «ending», «leak», «spoiler» в чате режут обычные фразы («stream ending», «no spoilers pls») — только сочетания
        spo = list(dict.fromkeys([v for v in vocab if v not in CHAT_UNSAFE] + [f'{n} ending' for n in basic] + [f'{n} spoiler*' for n in basic] + [f'{n} leak*' for n in basic]))
        allw = names
        th = (t.get('intel') or {}).get('threat')
        rel = t['release'].get('date') or ''
        ph = _phase(th, rel, today)
        dl = exports.combo(names, vocab, 260)
        lists = f"{base}/lists/{t['slug']}/"
        out.append({
            'slug': t['slug'], 'name': name, 'media': MEDIA.get(t['media'], ''), 'href': f"/{t['media']}/{t['slug']}/",
            'n': len(names), 'nspo': len(spo), 'upd': _fmt(t.get('modified') or t.get('checked') or today.isoformat()) if (t.get('modified') or t.get('checked')) else '',
            'level': (th or {}).get('level') if ph is not None else '',
            'rank': (ORDER.get((th or {}).get('level'), 5) if ph is not None else 6, rel or '9999'),
            'peak': [[_fmt(th['whispers_from']), 'Whispers'], [_fmt(th['leaking_from']), 'Leaks'], [_fmt(rel) if rel else '', 'Release'], [_fmt(th['all_clear']), 'All clear']] if th and rel else [],
            'phase': ph, 'until': _fmt(th['all_clear']) if th and ph is not None else '',
            'f': {
                'spo': {'twitch': '\n'.join(spo), 'kick': '\n'.join(spo), 'youtube': ', '.join(spo), 'discord': dl},
                'all': {'twitch': '\n'.join(allw), 'kick': '\n'.join(allw), 'youtube': ', '.join(allw), 'discord': ', '.join(w for w in allw if len(w) <= 60)},
            },
            'reddit': f'{lists}reddit-automod.yaml',
            'pin': f'No {name} spoilers in chat. Story talk = timeout. Filter: mutespoilers.com/streamers/',
        })
    out.sort(key=lambda x: x['rank'])
    for x in out:
        x.pop('rank')
    return out
