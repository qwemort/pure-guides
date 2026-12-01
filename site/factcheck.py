"""Проверка фактов разведки на здравый смысл (01.12.2026, Антон про «Атаку титанов»: «вышла год назад, а пишет 7 декабря»).
Блокирующие правила R18: любая выкладка (робот или человек) проходит их через site/check.py.
  R18a  факт про игру попал к не-игре (PS5, Steam, Digital Deluxe, Fortnite…) или кино-факт попал к игре;
  R18b  «ранний показ / рецензии / мировая премьера» датированы позже релиза больше чем на 14 дней (так не бывает);
  R18c  дата факта не настоящая или нет ни одного источника с адресом."""
import datetime as dt
import json
import re
from pathlib import Path

GAMEY = re.compile(r'\b(ps5|ps4|playstation|xbox|steam|nintendo switch|switch 2|digital deluxe|dlc|epic games|fortnite|roblox|rocket league)\b', re.I)
FILMY = re.compile(r'\b(box office|imax|cinemas?|theaters?|theatrical|film|movie|anime|episodes?)\b', re.I)
PRE = ('early_screening', 'review_embargo', 'world_premiere')


def check(titles, B):
    for t in titles:
        rd = None
        try:
            rd = dt.date.fromisoformat(t['release']['date']) if t['release'].get('date') else None
        except ValueError:
            B('R18c', f"{t['slug']}: дата релиза не настоящая {t['release'].get('date')}")
        for x in (t.get('intel') or {}).get('facts') or []:
            own = f"{x.get('note', '')} {x.get('place', '')}"
            tag = f"{t['slug']} [{x.get('type')} {x.get('date')}] {str(x.get('note', ''))[:70]}"
            if t['media'] != 'games' and GAMEY.search(own):
                B('R18a', f'игровой факт у не-игры ({t["media"]}): {tag}')
            if t['media'] == 'games' and FILMY.search(own):
                B('R18a', f'кино-факт у игры: {tag}')
            d = None
            if x.get('date'):
                try:
                    d = None if re.match(r'^\d{4}-(\d{2}-00|00-00)$', x['date']) else dt.date.fromisoformat(x['date'])   # «2026-00-00»: день неизвестен, не дата
                except ValueError:
                    B('R18c', f'дата факта не настоящая: {tag}')
            if d and rd and x.get('type') in PRE and (d - rd).days > 14:
                B('R18b', f'«{x["type"]}» позже релиза на {(d - rd).days} дн: {tag}')
            if not any((s or {}).get('url', '').startswith('http') for s in x.get('sources') or []):
                B('R18c', f'нет источника с адресом: {tag}')
