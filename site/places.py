"""Места из фактов разведки на языке страницы (03.12.2026). Источник — data/places.json (общий для сайта и канала).
loc(place, lang): перевод; бренды/платформы как есть; адреса сайтов, пустое и место без перевода (не на en) → ''. known(place): есть ли перевод или это бренд."""
import json, re
from pathlib import Path
_D = json.loads((Path(__file__).resolve().parent.parent / 'data/places.json').read_text(encoding='utf-8'))
PLACES, BRANDS, GLOBAL = _D['places'], set(_D['brands']), set(_D['global'])
try:   # 03.12: переводы, которые доктор данных нашёл в Wikidata (tools/data-doctor.mjs); ручные из places.json главнее
    _A = json.loads((Path(__file__).resolve().parent.parent / 'data/places-auto.json').read_text(encoding='utf-8'))
    PLACES = {**{k: {l: v[l] for l in ('uk', 'ru', 'pl', 'pt-BR') if v.get(l)} for k, v in (_A.get('places') or {}).items()}, **PLACES}
except FileNotFoundError:
    pass
_URL = re.compile(r'(^https?://)|(\.[a-z]{2,6}(/|$))', re.I)


def junk(pl):
    """Не место: адрес сайта (naruto-official.com) или пусто."""
    pl = (pl or '').strip()
    return not pl or bool(_URL.search(pl))


def known(pl):
    pl = (pl or '').strip()
    return pl in PLACES or pl in BRANDS or pl in GLOBAL


def loc(pl, lang):
    pl = (pl or '').strip()
    if junk(pl):
        return ''
    if lang == 'en' or pl in BRANDS or pl in GLOBAL:
        return pl
    return (PLACES.get(pl) or {}).get(lang, '')   # нет перевода → не показываем (лучше «вихід», чем «вихід: Atlantis»); R23w напомнит добавить
