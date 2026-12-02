#!/usr/bin/env python3
"""Счётчик Telegram-канала @pureblocksp (02.12.2026, Антон: «толкаем канал, хочу видеть, что работает»).

  python3 tools/channel-stats.py count     # записать число подписчиков на сегодня в data/channel-stats.json
  python3 tools/channel-stats.py summary   # сводка за 7 дней → out/channel-week.txt (по-русски, для Антона)

Подписчики: Bot API getChatMemberCount (просмотры постов Bot API не отдаёт).
Откуда пришли: data/channel-joins.json — пишет tg-inbox, когда Telegram сообщает о входе по ссылке-приглашению.
Оба файла живут в ветке intel-memory (workflow восстанавливает их перед запуском и сохраняет после).
"""
import datetime as dt
import json
import os
import pathlib
import sys
import urllib.parse
import urllib.request
from collections import Counter
from zoneinfo import ZoneInfo

R = pathlib.Path(__file__).resolve().parent.parent
STATS = R / 'data/channel-stats.json'
JOINS = R / 'data/channel-joins.json'
SRC = {'site': 'сайт', 'threads': 'Threads', 'friends': 'друзья', 'без ссылки': 'поиск/пересылка (без ссылки)'}


def load(p, empty):
    try:
        return json.loads(p.read_text(encoding='utf-8') or 'null') or empty
    except (OSError, ValueError):
        return empty


def today():
    return dt.datetime.now(ZoneInfo('Europe/Kyiv')).date()


def count():
    tok, chat = os.environ.get('TELEGRAM_BOT_TOKEN'), os.environ.get('TELEGRAM_CHANNEL_ID')
    if not tok or not chat:
        print('нет токена или канала, пропуск')
        return
    url = f'https://api.telegram.org/bot{tok}/getChatMemberCount?chat_id={urllib.parse.quote(chat)}'
    n = json.load(urllib.request.urlopen(url, timeout=30))['result']
    d = load(STATS, {})
    d[today().isoformat()] = n
    STATS.write_text(json.dumps(d, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(f'подписчиков: {n}')


def summary():
    t = today()
    d = load(STATS, {})
    days = sorted(d)
    now = d[days[-1]] if days else 0
    week_ago = next((d[x] for x in reversed(days) if x <= (t - dt.timedelta(days=7)).isoformat()), d[days[0]] if days else 0)
    since = (t - dt.timedelta(days=7)).isoformat()
    ev = [e for e in load(JOINS, []) if e.get('d', '') > since]
    came = Counter(SRC.get(e.get('src'), e.get('src') or '?') for e in ev if e.get('ev') == 'join')
    left = sum(1 for e in ev if e.get('ev') == 'leave')
    lines = [f'📊 Канал «Де спойлер?» за неделю', '', f'Подписчиков: {now} ({now - week_ago:+d} за 7 дней)']
    if came:
        lines += ['', 'Откуда пришли:'] + [f'• {k}: {v}' for k, v in came.most_common()]
    else:
        lines += ['', 'Новых подписок по ссылкам за неделю не было.']
    if left:
        lines.append(f'Отписались: {left}')
    (R / 'out').mkdir(exist_ok=True)
    (R / 'out/channel-week.txt').write_text('\n'.join(lines) + '\n', encoding='utf-8')
    print('\n'.join(lines))


if __name__ == '__main__':
    {'count': count, 'summary': summary}.get(sys.argv[1] if len(sys.argv) > 1 else '', lambda: sys.exit('count | summary'))()
