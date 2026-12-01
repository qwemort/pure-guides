#!/usr/bin/env python3
"""Посты для украинского Telegram-канала (Антон 01.12.2026: «бот сам ебашит по 2-3 полезных поста в день, я писать не хочу»).
Берёт только то, что уже прошло ворота и лежит в data/titles: события, уровень угрозы, сцена после титров. Ничего не выдумывает.
Чего нет, о том не пишет (лучше пропустить день, чем налить воды). Не больше 3 постов в день, повторов нет (ключи в data/channel-posted.json).
  python3 tools/channel-posts.py [--date YYYY-MM-DD] [--max 3]        показать, что вышло бы (ничего не отправляет и не запоминает)
  python3 tools/channel-posts.py --send                                отправить в канал (TELEGRAM_BOT_TOKEN, TELEGRAM_CHANNEL_ID) и запомнить
"""
import argparse, datetime as dt, json, os, sys, urllib.request
from pathlib import Path

R = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(R / 'site'))
import forecast  # noqa: E402

BASE = 'https://mutespoilers.com/uk'
MON = ['січ.', 'лют.', 'бер.', 'квіт.', 'трав.', 'черв.', 'лип.', 'серп.', 'вер.', 'жовт.', 'лист.', 'груд.']
LV = {'quiet': 'Тихо', 'whispers': 'Шепочуться', 'leaking': 'Витікає', 'everyone_knows': 'Знають усі'}
H = json.loads((R / 'i18n/ms-hubs.json').read_text(encoding='utf-8'))['strings']['uk']['home']
KINDS, PLACES = H['feed_t'], H['feed_pl']
POSTED_F = R / 'data/channel-posted.json'


def dstr(iso):
    d = dt.date.fromisoformat(iso)
    return f'{d.day} {MON[d.month - 1]}'


def load():
    out = []
    for p in sorted((R / 'data/titles').glob('*.json')):
        t = json.loads(p.read_text(encoding='utf-8'))
        if (t.get('run') or {}).get('state') == 'ended' or 'uk' not in (t.get('texts') or {}):
            continue
        out.append(t)
    return out


def name(t):
    return t['names'].get('uk') or t['names']['en']


def link(t):
    return f"{BASE}/{t['media']}/{t['slug']}/"


def tail(t, today):
    th = (t.get('intel') or {}).get('threat')
    if not th:
        return ''
    forecast.level_now(t, today)
    lv = th.get('level')
    if lv in (None, 'archive'):
        return ''
    return f"\nЗараз: {LV[lv]} · безпечно з {dstr(th['all_clear'])}"


def posts_for(titles, today):
    P = []
    # A. новости дня: факты за вчера-сегодня-завтра (тип из ленты сайта)
    for t in titles:
        near = [x for x in (t.get('intel') or {}).get('facts') or [] if x.get('type') in KINDS and x.get('date') and abs((dt.date.fromisoformat(x['date']) - today).days) <= 1]
        near.sort(key=lambda x: abs((dt.date.fromisoformat(x['date']) - today).days))
        for x in near[:1]:   # один пост на тайтл в день, самое близкое событие
            pl = x.get('place') or ''
            news = KINDS[x['type']] + (': ' + PLACES.get(pl, pl) if pl and '.' not in pl and x['type'] in ('early_screening', 'world_premiere') else '')
            P.append((1, f"{t['slug']}|{x['type']}|{x['date']}|{pl}", f"{name(t)}\n{news} · {dstr(x['date'])}{tail(t, today)}\n{link(t)}"))
    # C. сцена после титров: фильмы, вышедшие за последнюю неделю, ответ подтверждён
    for t in titles:
        c = (t.get('intel') or {}).get('credits')
        rd = (t.get('release') or {}).get('date')
        if t['media'] != 'movies' or not c or c.get('status') != 'confirmed' or not rd:
            continue
        if not 0 <= (today - dt.date.fromisoformat(rd)).days <= 7:
            continue
        ans = 'Сцен після титрів немає. Можна спокійно йти.' if not c.get('mid') and not c.get('post') else \
            ('Є сцена посеред титрів.' if c.get('mid') and not c.get('post') else
             'Є сцена після титрів.' if c.get('post') and not c.get('mid') else 'Є сцена посеред титрів і є після них.')
        P.append((2, f"{t['slug']}|credits", f"Сцена після титрів: {name(t)}\n{ans}\n{link(t)}"))
    # B. «небезпечно цього тижня»: до трьох тайтлів з рівнем вище «Тихо»
    hot = []
    for t in titles:
        th = (t.get('intel') or {}).get('threat')
        if th:
            forecast.level_now(t, today)
            if th.get('level') in ('whispers', 'leaking', 'everyone_knows'):
                hot.append((list(LV).index(th['level']), th['all_clear'], t))
    hot.sort(key=lambda h: (-h[0], h[1]))
    if hot:
        lines = [f"• {name(t)}: {LV[t['intel']['threat']['level']]}, безпечно з {dstr(ac)}" for _, ac, t in hot[:3]]
        P.append((3, f'danger|{today.isoformat()}', 'Небезпечно цього тижня\n' + '\n'.join(lines) + f'\n{BASE}/'))
    return sorted(P, key=lambda p: p[0])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--date'); ap.add_argument('--max', type=int, default=3); ap.add_argument('--send', action='store_true')
    a = ap.parse_args()
    today = dt.date.fromisoformat(a.date) if a.date else dt.date.today()
    done = json.loads(POSTED_F.read_text(encoding='utf-8')) if POSTED_F.exists() else {}
    fresh = [p for p in posts_for(load(), today) if p[1] not in done][:a.max]
    if not fresh:
        print('сегодня писать нечего, пропускаю (воды не льём)'); return
    for _, key, text in fresh:
        print(f'--- {key}\n{text}\n')
    if not a.send:
        return
    tok, chat = os.environ.get('TELEGRAM_BOT_TOKEN'), os.environ.get('TELEGRAM_CHANNEL_ID')
    if not tok or not chat:
        print('нет TELEGRAM_BOT_TOKEN или TELEGRAM_CHANNEL_ID, ничего не отправил'); sys.exit(1)
    for _, key, text in fresh:
        req = urllib.request.Request(f'https://api.telegram.org/bot{tok}/sendMessage', data=json.dumps({'chat_id': chat, 'text': text, 'disable_web_page_preview': False}).encode(), headers={'content-type': 'application/json'})
        r = json.load(urllib.request.urlopen(req, timeout=30))
        if r.get('ok'):
            done[key] = today.isoformat()
    POSTED_F.write_text(json.dumps(done, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')


main()
