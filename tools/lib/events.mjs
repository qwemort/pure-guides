// Свежие события кино, сериалов, игр и аниме из открытых RSS: повод для живой реакции (29.12.2026).
// Почему: посты-реакции на событие — самые сильные у Антона («вітаю з передзавантаженнями ГТА 6» 3 163, «норм гта 6?» 10 003),
// а робот до этого писал только про премьеры и «спойлеры вообще». Источники те же, что у news-digest.py, плюс украинские.
// Только читает заголовки и первые строки. Факт в посте потом сверяется с этим текстом (daily-post.mjs), сюжет режут ворота.
const FEEDS = {
  GameSpot: 'https://www.gamespot.com/feeds/news/', Eurogamer: 'https://www.eurogamer.net/feed', Polygon: 'https://www.polygon.com/rss/index.xml',
  Kotaku: 'https://kotaku.com/rss', GamesRadar: 'https://www.gamesradar.com/feeds.xml', 'PC Gamer': 'https://www.pcgamer.com/rss/', VGC: 'https://www.videogameschronicle.com/feed/',
  'Anime News Network': 'https://www.animenewsnetwork.com/all/rss.xml?ann-edition=w', TVLine: 'https://tvline.com/feed/',
  Variety: 'https://variety.com/v/film/feed/', Deadline: 'https://deadline.com/feed/', ITC: 'https://itc.ua/ua/feed/', PlayUA: 'https://playua.net/feed/',
};
const ent = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#8217': '’', '#8216': '‘', '#8220': '“', '#8221': '”', '#8211': '–', '#8230': '…', '#039': "'" };
const txt = (s) => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/&(#?\w+);/g, (m, k) => ent[k] ?? (/^#\d+$/.test(k) ? String.fromCodePoint(+k.slice(1)) : ' ')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const tag = (x, t) => (x.match(new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`, 'i')) || [])[1] || '';
export function parseFeed(xml, src) {
  return [...String(xml).matchAll(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi)].map((m) => m[0]).map((x) => ({
    src, title: txt(tag(x, 'title')).slice(0, 180), desc: txt(tag(x, 'description') || tag(x, 'summary')).slice(0, 320),
    link: txt(tag(x, 'link')) || (x.match(/<link[^>]+href="([^"]+)"/i) || [])[1] || '',
    ts: Date.parse(txt(tag(x, 'pubDate') || tag(x, 'published') || tag(x, 'updated') || tag(x, 'dc:date'))) || 0 }))
    .filter((x) => x.title);
}
export async function freshEvents({ hours = 60, log = () => {} } = {}) {
  const all = await Promise.all(Object.entries(FEEDS).map(async ([src, url]) => {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; mutespoilers-news/1.0; +https://mutespoilers.com)' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const it = parseFeed(await r.text(), src).filter((x) => x.ts && Date.now() - x.ts < hours * 36e5 && x.ts < Date.now() + 36e5);
      log(`${src}: ${it.length}`);
      return it;
    } catch (e) { log(`${src}: нет (${String(e.message).slice(0, 60)})`); return []; }
  }));
  return all.flat().sort((a, b) => b.ts - a.ts);
}
// Сколько разных изданий пишут об одном и том же: грубо, по общим словам в заголовке. Чем больше, тем громче событие.
export function loudness(ev, all) {
  const w = (s) => new Set(s.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').split(/\s+/).filter((x) => x.length > 3));
  const a = w(ev.title); const seen = new Set([ev.src]);
  for (const o of all) { if (seen.has(o.src)) continue; let n = 0; for (const x of w(o.title)) if (a.has(x)) n++; if (n >= 3) seen.add(o.src); }
  return seen.size;
}
