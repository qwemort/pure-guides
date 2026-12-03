#!/usr/bin/env python3
"""Самопроверка сторожа канала (03.12.2026): плохие посты обязаны ловиться, настоящие посты на 30 дней — проходить.
Запуск: python3 tools/channel-guard-test.py   (выход 1 = сторож ослеп или стал придираться). Гоняется в channel-post.yml перед отправкой."""
import datetime as dt, importlib.util, sys
from pathlib import Path
R = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('cp', R / 'tools/channel-posts.py'); cp = importlib.util.module_from_spec(spec); spec.loader.exec_module(cp)
cp.TITLES = cp.load()
today = dt.date(2026, 12, 3)
t = next(x for x in cp.TITLES if x['slug'] == 'avengers-doomsday')
rel = cp.dstr(t['release']['date'])
BAD = [
    ('avengers-doomsday|world_premiere|2026-12-14|Los Angeles', f'14 грудня світова прем’єра «Месники» (Los Angeles)\n\nтекст\n\nhttps://x', 'место не по-украински'),
    ('avengers-doomsday|early_screening|2026-12-16|', f'16 грудня ранній показ «Месники» ()\n\nтекст', 'пустое место'),
    ('avengers-doomsday|early_screening|2026-12-16|', '16 грудня out worldwide\n\nтекст', 'английское слово'),
    ('avengers-doomsday|early_screening|2026-12-16|', '29 лютого щось буде з «Месники»\n\nтекст', 'не из данных'),
    ('avengers-doomsday|early_screening|2026-12-16|', f'{rel} виходить «Месники». до 1 листопада краще не сидіти в соцмережах', 'прошедшей даты'),
]
if cp.LANG == 'pl':   # 03.12: польский канал — те же пять ловушек по-польски
    BAD = [
        ('avengers-doomsday|world_premiere|2026-12-14|Tokyo', '14 grudnia światowa premiera „Avengers” (Tokyo)\n\ntekst\n\nhttps://x', 'место не по-польски'),
        ('avengers-doomsday|early_screening|2026-12-16|', '16 grudnia wczesny pokaz „Avengers” ()\n\ntekst', 'пустое место'),
        ('avengers-doomsday|early_screening|2026-12-16|', '16 grudnia out worldwide\n\ntekst', 'английское слово'),
        ('avengers-doomsday|early_screening|2026-12-16|', '29 lutego coś będzie z „Avengers”\n\ntekst', 'не из данных'),
        ('avengers-doomsday|early_screening|2026-12-16|', f'Premiera {rel}. do 1 listopada lepiej nie siedzieć w mediach społecznościowych', 'прошедшей даты'),
    ]
fail = 0
for key, text, want in BAD:
    got = cp.guard(key, text, today)
    if not any(want in g for g in got):
        fail += 1; print(f'✗ не поймал «{want}»: {text[:60]!r} → {got}')
real = bad = 0
for i in range(30):
    d = dt.date.today() + dt.timedelta(days=i)
    for p in cp.posts_for(cp.TITLES, d) + [cp.tip(d, {})]:
        real += 1
        g = cp.guard(p[1], p[2], d)
        if g:
            bad += 1; print(f'! {d} {p[1]}: {g}')
print(f'плохих поймано: {len(BAD) - fail}/{len(BAD)}; настоящих постов за 30 дней: {real}, сторож придрался к {bad}')
sys.exit(1 if fail else 0)
