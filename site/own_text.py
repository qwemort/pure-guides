"""Сколько на странице своего текста (02.01.2027, обещание Антону: у глубоких страниц не меньше 80%).
Считаем куски по 5 слов подряд: свой тот, которого нет ни на одной другой странице этого языка, открытой для Google (из sitemap).
  python3 site/own_text.py                          все глубокие страницы + какие куски общие
  python3 site/own_text.py movies/avengers-doomsday  любая страница
check.py зовёт check(): у глубокой страницы меньше 80% → предупреждение R26w."""
import collections, html, re, sys
from pathlib import Path

R = Path(__file__).resolve().parent.parent
LANG = re.compile(r'(pl|ru|uk|pt-br|fr|es|de|it|tr|ja|ko|zh-cn)(/|$)')
MIN = 0.80
K = 5


def words(path):
    t = path.read_text(encoding='utf-8', errors='ignore')
    m = re.search(r'<main.*?</main>', t, re.S); t = m.group(0) if m else t
    t = re.sub(r'<(script|style|svg|template)\b.*?</\1>', ' ', t, flags=re.S)
    return re.findall(r'\w+', html.unescape(re.sub(r'<[^>]+>', ' ', t)).lower())


def load(lang='en', dist=R / 'dist'):
    """{адрес: слова} страниц одного языка, открытых для Google."""
    out = {}
    for s in dist.glob('sitemap*.xml'):
        for u in re.findall(r'<loc>([^<]+)</loc>', s.read_text(encoding='utf-8')):
            if u.endswith('.xml'): continue
            u = re.sub(r'^https?://[^/]+', '', u).strip('/'); m = LANG.match(u)
            f = dist / u / 'index.html' if u else dist / 'index.html'
            if (m.group(1) if m else 'en') == lang and f.exists(): out[u] = words(f)
    return out


def report(pages, url):
    """(доля своего, слов, [(длина, текст общего куска), …])"""
    cnt = collections.Counter()
    for w in pages.values(): cnt.update({tuple(w[i:i + K]) for i in range(len(w) - K + 1)})
    w = pages[url]; sh = [cnt[tuple(w[i:i + K])] > 1 for i in range(len(w) - K + 1)]
    seg, i = [], 0
    while i < len(sh):
        if not sh[i]: i += 1; continue
        j = i
        while j < len(sh) and sh[j]: j += 1
        seg.append((j - i, ' '.join(w[i:j + K - 1]))); i = j
    return sum(not x for x in sh) / max(1, len(sh)), len(w), sorted(seg, reverse=True)


def deep_urls(pages):
    slugs = {p.parent.name for p in (R / 'data' / 'deep').glob('*/en.html')}
    return [u for u in pages if u.split('/')[-1] in slugs]


def check(W):
    pages = load()
    for u in deep_urls(pages):
        own, n, _ = report(pages, u)
        if round(own, 2) < MIN: W('R26w', f'/{u}/: своего текста {own:.0%}, нужно от {MIN:.0%}. Что общее: python3 site/own_text.py {u}')


if __name__ == '__main__':
    P = load()
    for u in [a.strip('/') for a in sys.argv[1:]] or deep_urls(P):
        if u not in P: print(u, 'нет среди открытых для Google'); continue
        own, n, seg = report(P, u); print(f'/{u}/: своего {own:.0%}, слов {n}')
        for k, t in seg[:12]: print(f'   {k:3} {t[:200]}')
