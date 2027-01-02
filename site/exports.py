"""Готовые списки для модераторов и uBlock (Антон 22.11.2026, исследование №1).

Для каждого тайтла: dist/lists/<slug>/
  discord.txt          — Discord AutoMod: (A) regex «только спойлеры» (имя рядом со спойлер-словом), (B) ключевые слова «скрыть всё»;
  reddit-automod.yaml  — Reddit AutoModerator: пометить пост как спойлер и сообщить модераторам;
  ublock.txt           — uBlock Origin: скрыть карточки YouTube/Reddit, где имя стоит рядом со спойлер-словом.
Слова — английские (basic + balanced) из data/titles, спойлер-слова — data/vocab.json (en).
Ограничения Discord: ключевое слово ≤ 60 символов, ≤ 1000 слов; regex ≤ 260 символов (Rust regex, без lookaround).
"""
import re

import tested



def _rx(s):
    s = re.sub(r'([.^$*+?()\[\]{}|\\])', r'\\\1', s.lower().strip())
    return re.sub(r'\s+', r'\\s+', s)


def _key(w): return re.sub(r'[\s:.\-]+', '', w)      # «avengers doomsday», «avengers: doomsday» и «avengersdoomsday» это одно название


def _alts(words, budget=10**6):
    """Варианты через |, в исходном порядке (сначала названия, потом имена), пока влезают в budget.
    Одно название в двух написаниях («avengers doomsday» и «avengers: doomsday») = один вариант с необязательным знаком: так ловятся оба, а места почти не тратится."""
    ws = list(dict.fromkeys(x.lower().strip() for x in words if x and len(x.strip()) >= 3)); by = {}
    for w in ws: by.setdefault(_key(w), []).append(w)
    out, n, seen = [], 0, set()
    for w in ws:
        k = _key(w)
        if k in seen: continue
        seen.add(k); full = max(by[k], key=lambda x: len(re.findall(r'[:\-.]', x)))
        r = _rx(full)
        if len(by[k]) > 1: r = re.sub(r'\\?:\\s\+', r':?\\s+', r).replace('\\.', '\\.?')
        if k in by[k]: r = r.replace('\\s+', '\\s*')      # есть слитная форма (#хэштег): пробел необязателен
        r = re.sub(r'(?<=\w)\\?-(?=\w)', r'[\\s-]' + ('?' if k in by[k] else ''), r)      # «shangri-la» и «shangri la»
        if n + len(r) + 1 > budget:
            continue
        out.append(r); n += len(r) + 1
    return '|'.join(out)


SPO = ['spoiler', 'spoilers', 'ending', 'dies', 'died', 'death', 'killed', 'finale', 'twist', 'leak', 'leaked', 'post credits', 'who dies']
GAP = r'\W+(?:\w+\W+){0,5}'
# 11.12 (ревью Discord-бота): для Discord — границы слов (иначе «thor» ловился внутри «author») и ASCII-разрыв
# (\W/\w с флагами Unicode у Discord компилируются в ~517 KB — выше предела; этот вариант ~7 KB)
GAP_D = r"[^a-z0-9]+(?:[a-z0-9']+[^a-z0-9]+){0,5}"


def combo(names, vocab, limit=None):
    """limit (Discord, 260): только «имя … спойлер-слово»; без limit — оба порядка и все слова."""
    if limit:
        spo = _alts(SPO, 80)
        nm = _alts(names, limit - len(spo) - len(GAP_D) - 14)
        return rf'\b(?:{nm}){GAP_D}(?:{spo})\b'
    spo = _alts(vocab + SPO)
    nm = _alts(names)
    return f'(?:{nm}){GAP}(?:{spo})|(?:{spo}){GAP}(?:{nm})'


def build(titles, dist, base):
    import json
    from pathlib import Path
    R = Path(__file__).resolve().parent.parent
    vocab = json.loads((R / 'data/vocab.json').read_text(encoding='utf-8'))['vocab']['en']
    n = 0
    for t in titles:
        W = t.get('words', {}).get('en')
        if not W:
            continue
        names = tested.names(W, t['names'].get('en'))
        if not names:
            continue
        name = t['names'].get('en') or t['slug']
        page = base.rstrip('/') + t['url']
        rx = combo(names, vocab)
        rxd = combo(names, vocab, 260)
        kw = [w for w in dict.fromkeys(x.lower() for x in names) if len(w) <= 60][:1000]
        d = dist / 'lists' / t['slug']
        d.mkdir(parents=True, exist_ok=True)
        (d / 'discord.txt').write_text(
            f'{name}: spoiler filter for Discord AutoMod\n'
            f'From {page} (free, updated with each release). Made by Pure Spoiler Blocker.\n\n'
            f'Server Settings > AutoMod > Block Custom Words.\n\n'
            f'OPTION A. Spoilers only (people can still talk about {name}).\n'
            f'Paste this line into "Regex patterns":\n\n{rxd}\n\n'
            f'OPTION B. Hide every mention (for general channels during release week).\n'
            f'Paste this into "Keywords":\n\n{", ".join(kw)}\n', encoding='utf-8')
        q = rx.replace("'", "''")
        (d / 'reddit-automod.yaml').write_text(
            f'---\n'
            f'# {name}: spoiler filter for Reddit AutoModerator\n'
            f'# From {page} (free, updated with each release). Made by Pure Spoiler Blocker.\n'
            f'# Mod Tools > Automations > AutoModerator: paste below your existing rules.\n'
            f'type: submission\n'
            f"title+body (includes, regex): ['{q}']\n"
            f'set_spoiler: true\n'
            f'action: report\n'
            f'action_reason: "Possible {name} spoiler"\n'
            f'---\n'
            f'type: comment\n'
            f"body (includes, regex): ['{q}']\n"
            f'action: report\n'
            f'action_reason: "Possible {name} spoiler in a comment"\n', encoding='utf-8')
        sel_yt = ['ytd-rich-item-renderer', 'ytd-video-renderer', 'ytd-compact-video-renderer', 'yt-lockup-view-model', 'ytd-reel-item-renderer']
        sel_rd = ['shreddit-post', 'shreddit-comment']
        js = rx.replace('/', r'\/')
        (d / 'ublock.txt').write_text(
            f'! Title: {name} spoilers (mutespoilers)\n'
            f'! Homepage: {page}\n'
            f'! Hides YouTube and Reddit items where {name} appears next to a spoiler word.\n'
            f'! Want a soft blur you can click to reveal, and episode progress? Pure Spoiler Blocker does that.\n'
            + ''.join(f'www.youtube.com##{s}:has-text(/{js}/i)\n' for s in sel_yt)
            + ''.join(f'www.reddit.com##{s}:has-text(/{js}/i)\n' for s in sel_rd), encoding='utf-8')
        n += 1
    return n


# 11.12 (Антон: «ебани на все языки, которые мы используем»): спойлер-слова для Discord по языкам.
# База — data/vocab.json (spoiler, ending, leak, …), плюс «умирает/умер» и т. п. — без них «X умирает» не ловилось.
DEATH = {
    'en': ['dies', 'died', 'death', 'killed', 'finale'],
    'ru': ['умирает', 'умрет', 'умрёт', 'умер', 'умерла', 'погибает', 'погиб', 'погибла', 'убили', 'убьют', 'смерть'],
    'uk': ['помирає', 'помре', 'помер', 'померла', 'гине', 'загинув', 'загинула', 'вбили', 'вб\'ють', 'смерть'],
    'pl': ['umiera', 'umrze', 'umarł', 'umarła', 'ginie', 'zginął', 'zginęła', 'zabili', 'śmierć'],
    'pt-BR': ['morre', 'morreu', 'morte', 'mataram', 'final'],
    'de': ['stirbt', 'gestorben', 'tod', 'getötet'],
    'fr': ['meurt', 'mort', 'morte', 'tué'],
    'es': ['muere', 'murió', 'muerte', 'matan'],
    'it': ['muore', 'morto', 'morta', 'morte', 'uccidono'],
    'tr': ['ölüyor', 'öldü', 'ölümü', 'öldürüldü'],
    'ja': ['死ぬ', '死亡', '死んだ', '殺される'],
    'ko': ['죽음', '죽는다', '죽었다', '사망'],
    'zh-CN': ['死了', '死亡', '被杀'],
}
CJK = {'ja', 'ko', 'zh-CN'}


def _rx_lang(names, spo, lang, limit=260):
    """«имя … спойлер-слово» для одного языка, ≤ limit символов (Rust regex, флаг i у Discord)."""
    if lang in CJK:   # без пробелов между словами: имя и спойлер-слово в пределах 15 знаков
        gap = r'.{0,15}'
        s = _alts(spo, 90)
        n = _alts(names, limit - len(s) - len(gap) - 10)
        return f'(?:{n}){gap}(?:{s})' if n and s else ''
    # короткий разрыв: до 3 знаков окончания у имени («тора», «мстителей»), потом до 5 слов; \s/\S компилируются маленькими
    gap = r'\S{0,3}\s+(?:\S+\s+){0,5}'
    s = _alts(spo, 110)
    n = _alts(names, limit - len(s) - len(gap) - 14)
    return rf'\b(?:{n}){gap}(?:{s})\b' if n and s else ''


def discord_titles(titles, vocab_all):
    """11.12 (Discord-бот MuteSpoilers): что бот может защищать, по языкам.
    rx[lang] — «только спойлеры» (regex ≤260), kw[lang] — «всё» (ключевые слова ≤60), until — дата «безопасно»."""
    out = []
    for t in titles:
        rx, kw = {}, {}
        for lang, W in (t.get('words') or {}).items():
            names = tested.names(W, t['names'].get(lang))
            if not names:
                continue
            if lang == 'en':
                r = combo(names, vocab_all.get('en', []), 260)
            else:
                spo = DEATH.get(lang, []) + [x for x in vocab_all.get(lang, []) if len(x) <= 14]   # сначала «умирает», длинные фразы не берём
                r = _rx_lang(names, spo, lang)
            k = [w for w in dict.fromkeys(x.lower().strip() for x in names) if (2 if lang in CJK else 3) <= len(w) <= 60][:200]
            if r and len(r) <= 260 and k:
                rx[lang], kw[lang] = r, k
        if 'en' not in rx:
            continue
        th = (t.get('intel') or {}).get('threat') or {}
        alt = sorted({n.lower() for n in (t.get('names') or {}).values() if n} - {(t['names'].get('en') or '').lower()})   # 11.12: поиск в /protect по названию на любом языке
        out.append({'slug': t['slug'], 'name': t['names'].get('en') or t['slug'], 'alt': alt, 'media': t.get('media', ''),
                    'release': (t.get('release') or {}).get('date') or '', 'until': th.get('all_clear') or '', 'rx': rx, 'kw': kw})
    out.sort(key=lambda x: x['name'].lower())
    return out
