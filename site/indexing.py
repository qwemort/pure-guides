"""Какие страницы тайтлов открыты для Google (26.12.2026, Антон: «1 и 2 делай»).
После обвала поиска 13.12 показы держались на небольшой части страниц. Открыты: страницы из data/index-keep.json
и английские страницы тайтлов с релизом не раньше new_from. Остальные: noindex, follow, вне sitemap и hreflang; для людей работают."""
import json
from pathlib import Path

K = json.loads((Path(__file__).resolve().parent.parent / 'data/index-keep.json').read_text(encoding='utf-8'))
KEEP = set(K['keep'])


def is_open(t, lang, path):
    if not t['texts'].get('en', {}).get('lead'):   # R04: только шаблонный текст
        return False
    return path in KEEP or (lang == 'en' and (t['release'].get('date') or '') >= K['new_from'])
