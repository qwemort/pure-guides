"""Клетка «следующая серия» на странице тайтла (Антон 01.12.2026). Данные: data/episodes.json (робот tools/episodes.mjs).
Показываем ТОЛЬКО номер серии и дату, без названий серий (они бывают спойлерами). Нет данных или они старше 3 дней → клетки нет.
Состояния считаются здесь для статичной страницы (по UTC) и повторяются в ms.js по часам человека: ответ должен быть верен у него."""
import json
from datetime import datetime, timezone, timedelta
from html import escape
from pathlib import Path

R = Path(__file__).resolve().parent.parent
E = lambda s: escape(str(s), quote=True)
DEF = {'ep_label': 'Next episode', 'ep_n': 'Episode {n}', 'ep_fin': 'Episode {n} · finale', 'ep_out': 'Episode {n} is out',
       'ep_next': 'Next: episode {n} {rel}', 'ep_today': 'today', 'ep_tom': 'tomorrow', 'ep_days': 'in {d} days', 'ep_break': 'break',
       'ep_ended': 'Season ended', 'ep_season': 'Season {s}', 'ep_done': 'Finished', 'ep_done_s': 'last episode {d} · next season not announced', 'ep_all': 'All {n} episodes are out'}
STALE_DAYS = 3
BREAK_DAYS = 10      # пауза между сериями дольше этого = «перерыв»
ENDED_DAYS = 21      # «сезон закончился» показываем только 3 недели после финала
KEYS = list(DEF)


def season_done(slug, now=None):
    """(сезон, серий, дата последней) если текущий сезон вышел целиком и нового нет; иначе None. Для блока прогноза."""
    now = now or datetime.now(timezone.utc)
    e = load()['titles'].get(slug)
    if not e or not e.get('eps'): return None
    eps = [(n, datetime.fromtimestamp(at, timezone.utc)) for n, at in e['eps']]
    st = state(eps, e.get('total'), now)
    return (e.get('season'), e.get('total') or len(eps), st['at']) if st and st['kind'] in ('done', 'all') else None

_cache = {}
def load():
    if 'd' not in _cache:
        p = R / 'data' / 'episodes.json'
        _cache['d'] = json.loads(p.read_text(encoding='utf-8')) if p.exists() else {'titles': {}}
    return _cache['d']


def state(eps, total, now):
    """eps: [(n, datetime UTC)] по возрастанию; возвращает dict(kind, n, at, next_n, next_at, brk) или None. Зеркало логики в ms.js."""
    aired = [e for e in eps if e[1] <= now]
    up = [e for e in eps if e[1] > now]
    last, nxt = (aired[-1] if aired else None), (up[0] if up else None)
    day = lambda d: d.date()
    if last and nxt is None:
        drop = [e for e in aired if day(e[1]) == day(last[1])]
        if len(drop) >= 3 and (now - last[1]).days <= 14 and (not total or len(drop) >= total):
            return dict(kind='all', n=len(drop), at=last[1])
        if (now - last[1]).days <= 3: return dict(kind='out', n=last[0], at=last[1], next_n=None)
        if total and last[0] >= total: return dict(kind='done', at=last[1])   # сезон вышел целиком (01.12: TLOU, «Дом дракона»)
        return None
    if nxt:
        brk = bool(last and (nxt[1] - last[1]).days > BREAK_DAYS)
        if last and day(last[1]) == day(now) :
            return dict(kind='out', n=last[0], at=last[1], next_n=nxt[0], next_at=nxt[1], brk=brk)
        # серия вышла меньше суток назад — считаем «вышла», пока она не уступила место ожидаемой
        if last and (now - last[1]) < timedelta(hours=20):
            return dict(kind='out', n=last[0], at=last[1], next_n=nxt[0], next_at=nxt[1], brk=brk)
        if (nxt[1] - now).days > 70 and not last: return None     # слишком далеко: не гадаем
        return dict(kind='next', n=nxt[0], at=nxt[1], fin=bool(total and nxt[0] >= total), brk=brk)
    return None


def cell(slug, S_fmt, M, lang, now=None):
    """HTML клетки или ''. S_fmt(date) → «Dec 5» на языке страницы; M — строки ms-title."""
    now = now or datetime.now(timezone.utc)
    e = load()['titles'].get(slug)
    if not e or not e.get('eps'): return ''
    try:
        fetched = datetime.fromisoformat(e['fetched'].replace('Z', '+00:00'))
    except Exception:
        return ''
    if (now - fetched).days >= STALE_DAYS: return ''
    g = lambda k: M.get(k) or DEF[k]
    eps = [(n, datetime.fromtimestamp(at, timezone.utc)) for n, at in e['eps']]
    st = state(eps, e.get('total'), now)
    if not st: return ''

    def rel(d):
        k = (d.date() - now.date()).days
        return g('ep_today') if k <= 0 else g('ep_tom') if k == 1 else g('ep_days').format(d=k)
    if st['kind'] == 'all':
        v, sub = g('ep_all').format(n=st['n']), S_fmt(st['at'].date())
    elif st['kind'] == 'done':
        v, sub = g('ep_done'), g('ep_done_s').format(d=S_fmt(st['at'].date(), year=st['at'].year != now.year))
    elif st['kind'] == 'out':
        v = g('ep_out').format(n=st['n'])
        sub = g('ep_next').format(n=st['next_n'], rel=rel(st['next_at'])) if st.get('next_n') else S_fmt(st['at'].date())
    else:
        v = (g('ep_fin') if st['fin'] else g('ep_n')).format(n=st['n'])
        sub = f"{rel(st['at'])} · {S_fmt(st['at'].date())}" + (f" · {g('ep_break')}" if st['brk'] else '')
    data = {'e': [[n, int(at.timestamp())] for n, at in eps], 't': e.get('total'), 'l': lang, 'k': {k: g(k) for k in KEYS}}
    return (f'<div class="ms-ep" data-ep=\'{E(json.dumps(data, ensure_ascii=False, separators=(",", ":")))}\'>'
            f'<p class="ms-vk">{E(g("ep_season").format(s=e.get("season") or "") if st["kind"] == "done" else g("ep_label"))}</p><p class="ms-vv">{E(v)}</p><p class="ms-vs">{E(sub)}</p></div>')
