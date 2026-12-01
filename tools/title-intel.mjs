// Разведка по тайтлу (Антон 28.11.2026: «автоматизировать каждый тайтл, шмонать и писать»). План: pure-extensions docs/SITE-PLAN.md п. 3a.
// Для каждого тайтла собирает ФАКТЫ О ТОМ, КОГДА И ОТКУДА ПРИЛЕТЯТ СПОЙЛЕРЫ — без содержания спойлеров:
//   премьера, эмбарго отзывов/реакций, ранние показы, релизы по странам, утечки (тип и дата), мерч/LEGO.
// Источники: Wikidata (даты по странам) + новости (Bing News RSS, запасной Google News RSS) + текст статей.
// ИИ (Gemini) только вытаскивает факты из текста; каждый факт обязан иметь ДОСЛОВНУЮ цитату, которая реально есть в статье
// (проверяет код, не ИИ). Факт из одного источника = «reported», из двух и больше или с официального сайта = «confirmed».
// Слова из spoiler_blocklist/words тайтла в текст факта не пропускаются.
// Пишет поле `intel` в data/titles/<slug>.json. На сайт попадает только через Pull Request, который мержит Антон.
//   node tools/title-intel.mjs [slug ...] [--auto] [--dry]
//   --auto: тайтлы с открытым окном (от -45 до +21 дня к релизу) — каждый день; остальные будущие — по понедельникам.
import fs from 'node:fs';
import path from 'node:path';
import { mergeFacts, sameFact, threatSig } from './lib/intel-same.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const TDIR = path.join(ROOT, 'data', 'titles');
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'release-posts.json'), 'utf8'));
const { GEMINI_API_KEY: GK } = process.env;
const DRY = process.argv.includes('--dry');
const AUTO = process.argv.includes('--auto');
const ARGS = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const OUT = path.join(ROOT, 'out');
fs.mkdirSync(OUT, { recursive: true });
const NOW = Date.now();
const TODAY = new Date(NOW).toISOString().slice(0, 10);
const UA = 'Mozilla/5.0 (compatible; mutespoilers-intel/1.0; +https://mutespoilers.com/about/)';
const DAY0 = /^\d{4}-\d{2}-\d{2}$/;
// «2026-00-00» и «2026-02-31» — не даты (28.11: такое прошло в Chainsaw Man). Проверяем, что дата реально существует.
const DAY = { test: (x) => DAY0.test(x || '') && !Number.isNaN(Date.parse(x + 'T00:00:00Z')) && new Date(x + 'T00:00:00Z').toISOString().slice(0, 10) === x };
const days = (iso) => Math.round((Date.parse(iso) - Date.parse(TODAY)) / 864e5);
const log = [];
const say = (s) => { console.log(s); log.push(s); };

// ---------- выбор тайтлов
const all = fs.readdirSync(TDIR).filter((f) => f.endsWith('.json')).map((f) => ({ f, t: JSON.parse(fs.readFileSync(path.join(TDIR, f), 'utf8')) }));
let pick = all;
if (ARGS.length) pick = all.filter(({ t }) => ARGS.includes(t.slug) || ARGS.includes(t.id));
else if (AUTO) {
  const monday = new Date(NOW).getUTCDay() === 1;
  pick = all.filter(({ t }) => {
    const d = t.release?.date; if (!DAY.test(d || '')) return monday;   // без даты (идущие сериалы, аниме, анонсы) — раз в неделю: ищем дату, расписание, утечки
    const n = days(d);
    return (n <= 45 && n >= -21) || (monday && n > 45 && n <= 400);
  });
}
if (!pick.length) { say('intel: нет тайтлов для разведки'); process.exit(0); }

// ---------- радар: память робота (Антон 28.11: «пусть сам учится на том, что использовал, и расширяет радар»)
// Живёт в ветке intel-memory (не на сайте). Что помнит:
//   hosts   — какой сайт сколько раз дал проверенный факт (hit) и сколько раз был пустым (seen) → им отдаём первые места в выборке;
//   queries — шаблоны запросов ({name}) по типу медиа: сколько раз запускались и сколько проверенных фактов принесли;
//             пустые после 8 запусков «спят» (пробуем раз в неделю), новые предлагает ИИ по пробелам и держит на испытании;
//   titles  — ссылки, где по тайтлу уже были проверенные факты: перечитываем их первыми (там чаще всего появляется новое).
const RADAR_F = path.join(ROOT, 'data', 'intel-radar.json');
const RADAR = (() => { try { return JSON.parse(fs.readFileSync(RADAR_F, 'utf8')); } catch { return {}; } })();
RADAR.hosts ||= {}; RADAR.queries ||= {}; RADAR.titles ||= {}; RADAR.log ||= [];
// Имя для поиска новостей (01.12): «Harry Potter (HBO series)» в заголовках никто не пишет — искали точную фразу со скобками и находили 0.
// Ищем «"Harry Potter" HBO» (скобки — уточнение вне кавычек), а статью считаем своей по «Harry Potter».
const searchBase = (t) => (t.names?.en || t.slug).replace(/\s*\([^)]*\)\s*/g, ' ').trim();
const searchHint = (t) => ((t.names?.en || '').match(/\(([^)]*)\)/)?.[1] || '').replace(/\b(series|show|tv|film|movie)\b/gi, '').trim();
const fill = (q, t) => q.replaceAll('"{name}"', `"${searchBase(t)}"${searchHint(t) ? ' ' + searchHint(t) : ''}`).replaceAll('{name}', searchBase(t));
const about = (t, text) => norm(text).includes(norm(searchBase(t)).split(':')[0]);
const kind = (t) => (/^game/.test(t.media || '') ? 'game' : /^(anime|tv)/.test(t.media || '') ? 'series' : 'film');
const BASE_Q = {
  game: ['"{name}" release date', '"{name}" leak', '"{name}" review embargo', '"{name}" PC release', '"{name}" early access'],
  film: ['"{name}" world premiere', '"{name}" review embargo', '"{name}" UK release date', '"{name}" international release', '"{name}" leak', '"{name}" leaked footage', '"{name}" early screenings', '"{name}" LEGO leak'],
  series: ['"{name}" world premiere', '"{name}" review embargo', '"{name}" international release', '"{name}" leak', '"{name}" episode schedule', '"{name}" manga leaks', '"{name}" chapter spoilers leaks when', '"{name}" new episode release day time'],
};
for (const k of Object.keys(BASE_Q)) { RADAR.queries[k] ||= {}; for (const q of BASE_Q[k]) RADAR.queries[k][q] ||= { runs: 0, hits: 0, origin: 'base' }; }
const hostScore = (h) => { const x = RADAR.hosts[h]; return x ? (x.hit + 1) / (x.seen + 2) : 0.5; };   // новый сайт = 0.5, чтобы ему тоже давали шанс
const WEEKDAY = new Date(NOW).getUTCDay();
function queriesFor(t) {
  const k = kind(t); const pool = RADAR.queries[k];
  return Object.entries(pool).filter(([, v]) => !(v.runs >= 8 && v.hits === 0) || WEEKDAY === 0)   // уснувшие пробуем по воскресеньям
    .sort((a, b) => (b[1].hits + 1) / (b[1].runs + 2) - (a[1].hits + 1) / (a[1].runs + 2)).slice(0, 12).map(([q]) => q);
}
// сайты, которые чаще других дают проверенные факты по этому типу медиа — отдельный поиск по ним
function siteQueries(t) {
  const k = kind(t);
  return Object.entries(RADAR.hosts).filter(([h, v]) => v.hit >= 2 && (v.kinds || {})[k] && h !== 'wikidata.org').sort((a, b) => hostScore(b[0]) - hostScore(a[0])).slice(0, 3)
    .map(([h]) => fill(`"{name}" site:${h}`, t));
}

// Запреты (ветка intel-memory): факты, которые Антон откатил или отклонил кнопкой в Telegram, — больше не предлагаем.
const BLOCK = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'intel-blocklist.json'), 'utf8')); } catch { return {}; } })();
BLOCK.facts ||= {}; BLOCK.weekly ||= {};
const bnorm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}+]+/gu, ' ').trim();
const blocked = (slug, f) => Boolean(BLOCK.facts[`${slug}|${f.type}|${f.date || ''}|${bnorm(f.place)}`]);
// отклонённое Антоном не возвращается и в другой формулировке (01.12): тот же вид, дата и место по смыслу
const BLOCKED_BY = {};
for (const k of Object.keys(BLOCK.facts)) { const [slug, type, date, place] = k.split('|'); (BLOCKED_BY[slug] ||= []).push({ type, date, place, note: '' }); }
const blockedSem = (slug, f) => blocked(slug, f) || (Boolean(f.date) && (BLOCKED_BY[slug] || []).some((b) => b.date && sameFact(b, f)));

// ---------- сеть
async function get(url, ms = 20000) {
  const r = await fetch(url, { headers: { 'user-agent': UA, accept: '*/*' }, signal: AbortSignal.timeout(ms), redirect: 'follow' });
  if (!r.ok) throw new Error(`${r.status} ${url.slice(0, 80)}`);
  return { url: r.url, text: await r.text() };
}
const tag = (x, n) => { const m = x.match(new RegExp(`<${n}[^>]*>([\\s\\S]*?)</${n}>`, 'i')); return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim() : ''; };
const unhtml = (s) => s.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, ' ')
  .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;|&#8217;/g, "'").replace(/&quot;|&ldquo;|&rdquo;|&#8220;|&#8221;/g, '"')
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/\s+/g, ' ').trim();
const flat = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const norm = (s) => s.toLowerCase().replace(/[‘’`´]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
const ALIAS = { us: 'united states', usa: 'united states', 'u.s.': 'united states', uk: 'united kingdom', 'u.k.': 'united kingdom', 'north america': 'united states' };
const place = (p) => ALIAS[norm(p || '')] || norm(p || '');
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

// Wikidata: дата выхода с уточнением «страна» (P577 + P291)
async function wikidataDates(qid) {
  if (!/^Q\d+$/.test(qid || '')) return [];
  const q = `SELECT ?date ?placeLabel WHERE { wd:${qid} p:P577 ?st . ?st psv:P577 ?v . ?v wikibase:timeValue ?date ; wikibase:timePrecision ?pr . FILTER(?pr >= 11) OPTIONAL { ?st pq:P291 ?place } SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }`;
  try {
    const { text } = await get(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(q)}`);
    return JSON.parse(text).results.bindings.map((b) => ({ date: b.date.value.slice(0, 10), place: b.placeLabel?.value || 'worldwide' }));
  } catch (e) { say(`  wikidata: ${e.message}`); return []; }
}

// Новости: Bing News RSS (прямые ссылки), запасной Google News RSS
async function news(q) {
  const items = [];
  try {
    const { text } = await get(`https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&setlang=en-US&cc=US`);
    for (const it of text.split('<item>').slice(1)) {
      let link = tag(it, 'link').replace(/&amp;/g, '&');
      const m = link.match(/[?&]url=([^&]+)/); if (m) link = decodeURIComponent(m[1]);
      items.push({ title: unhtml(tag(it, 'title')), desc: unhtml(tag(it, 'description')), link, date: tag(it, 'pubDate') });
    }
  } catch (e) { say(`  bing: ${e.message}`); }
  if (!items.length) try {
    const { text } = await get(`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-US&gl=US&ceid=US:en`);
    for (const it of text.split('<item>').slice(1)) items.push({ title: unhtml(tag(it, 'title')), desc: unhtml(tag(it, 'description')), link: tag(it, 'link'), date: tag(it, 'pubDate') });
  } catch (e) { say(`  google news: ${e.message}`); }
  return items.filter((x) => x.link && (!x.date || NOW - Date.parse(x.date) < 120 * 864e5));
}

async function gemini(system, user) {
  if (!GK) throw new Error('нет GEMINI_API_KEY');
  const errs = [];
  for (const m of CFG.gemini_models) try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
      method: 'POST', signal: AbortSignal.timeout(90000), headers: { 'x-goog-api-key': GK, 'content-type': 'application/json' },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { temperature: 0.1, responseMimeType: 'application/json' } }) });
    const j = await r.json();
    const out = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
    if (out) return out;
    errs.push(`${m}: ${j.error?.message || 'пусто'}`);
  } catch (e) { errs.push(`${m}: ${e.message}`); }
  throw new Error(errs.join('; '));
}

const TYPES = ['world_premiere', 'review_embargo', 'social_embargo', 'early_screening', 'release_country', 'leak', 'merch_leak', 'platform_later'];
const SYSTEM = `You extract SPOILER-TIMING facts about one title from news articles, for a site that helps people avoid spoilers.
Return JSON: {"facts":[{"type":one of ${JSON.stringify(TYPES)},"date":"YYYY-MM-DD or empty","place":"country/city/platform or empty","note":"max 12 words, plain English","quote":"verbatim sentence fragment copied from the article, 8-30 words","url":"article url given above"}]}
Rules:
- Only facts about WHEN or WHERE spoilers can appear: premiere, review/social embargo, early or fan screenings, release dates by country, a later platform (e.g. PC after consoles), that a leak happened (type of material and date only), toy/LEGO/merch reveals.
- NEVER write plot, ending, deaths, cameos, character names, twists or what a leak showed. For leaks write only the kind of material, e.g. "footage leaked online", "LEGO set names revealed characters".
- "quote" must be copied exactly from the article text. If you cannot quote it, drop the fact.
- Use the article's own dates; convert to YYYY-MM-DD. If the article only says "reportedly", keep it but say "reportedly" in note.
- Ignore single-cinema or local events (one theater, one city festival) and re-releases of older films; keep only nationwide, worldwide or platform-wide dates.
- Country names in full English (United States, United Kingdom), not abbreviations.
- No facts about box office, reviews' opinions, casting news or trailers' content.`;

const PLOT = [' dies', ' death of', 'killed', ' kills ', 'twist is', 'ending is', 'cameo by', 'cameo from', 'post-credits scene shows', 'returns as', 'is revealed to be'];
const LEAKY = (t) => [...new Set([...(t.spoiler_blocklist || []).map((w) => String(w).toLowerCase()).filter((w) => w.length >= 4), ...PLOT])];

async function intelFor(t) {
  const name = t.names?.en || t.slug;
  say(`\n# ${name} (${t.slug}), релиз ${t.release?.date || '?'}`);
  const tpl = queriesFor(t);
  const qs = [...tpl.map((q) => fill(q, t)), ...siteQueries(t)];
  const seen = new Map();
  for (const [i, q] of qs.entries()) for (const it of await news(q)) if (!seen.has(it.link) && about(t, it.title + ' ' + it.desc)) seen.set(it.link, { ...it, q: tpl[i] || 'site:' });
  // сначала ссылки, где по тайтлу уже были факты, потом сайты с лучшей историей; 6 мест из 24 — новым сайтам (разведка нового)
  const known = (RADAR.titles[t.slug]?.urls || []).map((u) => ({ link: u, title: '', desc: '', q: 'memory' }));
  const ranked = [...seen.values()].sort((a, b) => hostScore(host(b.link)) - hostScore(host(a.link)));
  const fresh = ranked.filter((x) => !RADAR.hosts[host(x.link)]).slice(0, 6);
  const items = [...new Map([...known, ...fresh, ...ranked].map((x) => [x.link, x])).values()].slice(0, 24);
  say(`  запросов: ${qs.length}, новостей: ${seen.size}, берём ${items.length} (из памяти ${known.length}, новых сайтов ${fresh.length})`);
  const docs = [];
  for (const it of items) {
    try {
      const { url, text } = await get(it.link, 15000);
      const body = unhtml(text);
      if (body.length > 800) docs.push({ url, title: it.title, text: body.slice(0, 9000), q: it.q });
    } catch { if (it.title) docs.push({ url: it.link, title: it.title, text: `${it.title}. ${it.desc}`, q: it.q }); }   // нет доступа к статье — работаем по заголовку и анонсу
    if (docs.length >= 16) break;
  }
  const wd = await wikidataDates(t.wikidata?.id || t.wikidata);
  let facts = [];
  if (docs.length) {
    const user = `Title: ${name} (${t.media}). US/main release: ${t.release?.date || 'unknown'}. Today: ${TODAY}.\n\n` +
      docs.map((d, i) => `--- ARTICLE ${i + 1}\nurl: ${d.url}\ntitle: ${d.title}\ntext: ${d.text}`).join('\n\n');
    try { facts = JSON.parse(await gemini(SYSTEM, user)).facts || []; } catch (e) { say(`  ИИ: ${e.message}`); }
  }
  // ---- проверки кодом (не ИИ)
  const leaky = LEAKY(t);
  const ok = [];
  for (const f of facts) {
    // дословно; если ИИ чуть поменял пунктуацию/слово — не меньше 85% слов цитаты подряд встречаются в одной статье и дата из факта там тоже есть
    const words = (q) => norm(q || '').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2);
    const close = (x) => { const T = new Set(words(x.text)); const W = words(f.quote); return W.length >= 5 && W.filter((w) => T.has(w)).length / W.length >= 0.85; };
    const dayOk = (x) => !f.date || (() => { const dt = new Date(f.date + 'T12:00:00Z'); const day = String(dt.getUTCDate()); const mon = dt.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' }).toLowerCase(); const t2 = norm(x.text); return t2.includes(mon) && new RegExp(`(^|\\D)${day}(\\D|$)`).test(t2); })();
    const d = [docs.find((x) => x.url === f.url), ...docs].find((x) => x && flat(x.text).includes(flat(f.quote))) || [docs.find((x) => x.url === f.url), ...docs].find((x) => x && close(x) && dayOk(x));
    if (!TYPES.includes(f.type)) continue;
    // 01.12: факты про игру (PS5, Steam, Digital Deluxe) попали в аниме «Атака титанов»: игра Attack on Titan 3 и сериал это разные тайтлы
    { const GAMEY = /\b(ps5|ps4|playstation|xbox|steam|nintendo switch|switch 2|digital deluxe|dlc|epic games|fortnite|roblox)\b/i, FILMY = /\b(box office|imax|cinemas?|theaters?|theatrical|film|movie|anime|episodes?)\b/i;
      const own = `${f.note || ''} ${f.place || ''}`;
      if (t.media !== 'games' && GAMEY.test(own)) { say(`  ✗ игровой факт у не-игры (${t.media}): ${f.note}`); continue; }
      if (t.media === 'games' && FILMY.test(own)) { say(`  ✗ кино/аниме-факт у игры: ${f.note}`); continue; } }
    if (!d || !f.quote || flat(f.quote).length < 20) { say(`  ✗ цитаты нет в статье: ${f.type} ${f.note}`); continue; }
    if (f.date && !DAY.test(f.date)) f.date = '';
    { const ys = [...String(f.note || "").matchAll(/\b(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|spring|summer|fall|autumn|winter|q[1-4]|h[12]|early|late|mid|in|by|until|of)\.?,?\s+(20\d{2})\b/gi)].map((m) => m[1]);   // «October 2027», «in 2027», но не «Jump Festa 2027»
      if (f.date && ys.length && !ys.includes(f.date.slice(0, 4))) { say(`  ✗ год в дате ${f.date} не совпадает с текстом (${ys.join(', ')}): ${f.note}`); continue; } }
    const txt = ' ' + norm(`${f.note} ${f.place}`) + ' ';
    const hit = leaky.find((w) => txt.includes(w));
    if (hit) { say(`  ✗ спойлер-слово «${hit}» в факте, выброшен`); continue; }
    if (blocked(t.slug, f)) { say(`  ✗ Антон уже отклонил этот факт: ${f.type} ${f.date} ${f.place}`); continue; }
    ok.push({ type: f.type, date: f.date || '', place: (f.place || '').slice(0, 60), note: (f.note || '').slice(0, 120), quote: f.quote.slice(0, 240), url: d.url, host: host(d.url) });
  }
  learn(t, docs, ok.map((f) => f.url));
  // склейка ПО СМЫСЛУ (01.12): старые факты остаются дословно, новое слово про то же событие не пишется,
  // источник добавляется только пока у факта меньше двух сайтов (tools/lib/intel-same.mjs)
  // копим факты между запусками: ИИ каждый раз находит не всё; старый факт остаётся, пока его дата не ушла на 30+ дней в прошлое
  const keepOld = (t.intel?.facts || []).filter((g) => (!g.date || days(g.date) > -30) && !blockedSem(t.slug, g) && (!g.date || DAY.test(g.date)));
  const fromNews = ok.filter((f) => !blockedSem(t.slug, f)).map(({ quote, url, host: h, ...f }) => ({ ...f, sources: [{ host: h, url, quote }] }));
  const relMs = Date.parse(t.release?.date || '');
  const fromWd = [];
  for (const w of wd) {
    if (relMs && (relMs - Date.parse(w.date)) / 864e5 > 60) continue;   // старая дата до переноса (GTA 6: май 2026) — не считаем
    if (!relMs && days(w.date) < -30) continue;   // у тайтла без даты (идущие аниме) Wikidata отдаёт даты всех прошлых серий — это шум, не прогноз
    const g = { type: 'release_country', date: w.date, place: w.place, note: `release in ${w.place}`, sources: [{ host: 'wikidata.org', url: `https://www.wikidata.org/wiki/${t.wikidata?.id || t.wikidata}`, quote: '' }] };
    if (!blockedSem(t.slug, g)) fromWd.push(g);
  }
  const groups = new Map(mergeFacts(keepOld, [...fromNews, ...fromWd]).map((g, i) => [i, g]));
  const out = [...groups.values()].map(({ quote, url, host: h, status, ...g }) => ({ ...g, status: new Set(g.sources.map((x) => x.host)).size >= 2 ? 'confirmed' : 'reported' }))   // «подтверждено» = два разных сайта
    .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
  say(`  фактов прошло проверку: ${out.length} (отброшено ${facts.length - ok.length})`);
  for (const f of out) say(`  · ${f.date || '—'} ${f.type} ${f.place} — ${f.note} [${f.status}, ${f.sources.map((s) => s.host).join(', ')}]`);
  let weekly = /^(anime|tv)/.test(t.media || '') ? await weeklyFor(t, docs) : null;
  if (weekly && BLOCK.weekly[t.slug] === `${weekly.official_day}|${weekly.platform}`) { say('  неделя: это расписание Антон отклонил, не пишем'); weekly = null; }
  { const ow = t.intel?.weekly;   // 01.12: то же расписание другими словами (платформа, ссылки) — оставляем старое дословно
    if (weekly && ow && ['official_day', 'leak_day', 'scan_day', 'break_until'].every((k) => (ow[k] || '') === (weekly[k] || '')) && sameFact({ type: 'x', date: '1', place: ow.platform }, { type: 'x', date: '1', place: weekly.platform })) weekly = ow; }
  if (weekly) learn(t, [], weekly.sources.map((s) => s.url), true);
  if (weekly) say(`  неделя: выход ${weekly.official_day} (${weekly.platform}), утечки с ${weekly.leak_day || '—'}, сканы ${weekly.scan_day || '—'}${weekly.break_until ? ', перерыв до ' + weekly.break_until : ''} [${weekly.sources.map((s) => s.host).join(', ')}]`);
  let credits = await creditsFor(t);
  const oc = t.intel?.credits;
  if (credits && oc && oc.mid === credits.mid && oc.post === credits.post) credits = new Set((oc.sources || []).map((x) => x.host)).size >= 2 ? oc : { ...credits, sources: [...new Map([...(oc.sources || []), ...credits.sources].map((x) => [x.host, x])).values()].slice(0, 2) };   // 01.12: два сайта уже есть — лишние ссылки не повод
  if (!credits && oc) credits = oc;   // не нашли сегодня — держим прошлое
  if (credits) { credits.status = new Set(credits.sources.map((x) => x.host)).size >= 2 ? 'confirmed' : 'reported'; credits.checked = credits.checked && oc === credits ? credits.checked : TODAY; say(`  титры: в середине ${credits.mid ?? '?'}, после ${credits.post ?? '?'} [${credits.status}, ${credits.sources.map((x) => x.host).join(', ')}]`); }
  const safe = await safePlaces(t);
  const keepSafe = safe === null ? t.intel?.safe : safe;   // сеть упала — оставляем прошлую проверку
  return { checked: TODAY, facts: out, threat: threat(t, out, t.intel?.threat), ...(weekly ? { weekly } : (t.intel?.weekly ? { weekly: t.intel.weekly } : {})), ...(keepSafe?.length ? { safe: keepSafe } : {}), ...(credits ? { credits } : {}) };
}

// учёба: каждый прочитанный сайт и каждый запрос получают отметку, принесли ли они проверенный факт
function learn(t, docs, goodUrls, weeklyOnly = false) {
  const k = kind(t); const good = new Set(goodUrls);
  if (!weeklyOnly) {
    for (const d of docs) { const h = host(d.url); if (!h) continue; const x = (RADAR.hosts[h] ||= { hit: 0, seen: 0, kinds: {} }); x.seen++; if (good.has(d.url)) { x.hit++; x.kinds[k] = (x.kinds[k] || 0) + 1; x.last = TODAY; } }
    const byQ = new Map();
    for (const d of docs) if (d.q && RADAR.queries[k][d.q]) byQ.set(d.q, (byQ.get(d.q) || 0) + (good.has(d.url) ? 1 : 0));
    for (const q of queriesFor(t)) { const v = RADAR.queries[k][q]; v.runs++; v.hits += byQ.get(q) || 0; }
  } else for (const u of good) { const h = host(u); const x = (RADAR.hosts[h] ||= { hit: 0, seen: 0, kinds: {} }); x.hit++; x.seen++; x.kinds[k] = (x.kinds[k] || 0) + 1; x.last = TODAY; }
  const mem = (RADAR.titles[t.slug] ||= { urls: [] });
  mem.urls = [...new Set([...good, ...mem.urls])].slice(0, 8);
}

// Расширение радара: раз за запуск ИИ видит, где пробелы (нет расписания недели, мало фактов) и какие запросы работают,
// и предлагает до 4 новых шаблонов. Они идут на испытание: принесут факты — останутся, нет — уснут сами.
async function grow(gaps) {
  if (!gaps.length || !GK) return;
  const stats = Object.fromEntries(Object.entries(RADAR.queries).map(([k, v]) => [k, Object.entries(v).map(([q, x]) => `${q} — runs ${x.runs}, facts ${x.hits}`)]));
  const top = Object.entries(RADAR.hosts).filter(([, v]) => v.hit).sort((a, b) => b[1].hit - a[1].hit).slice(0, 12).map(([h, v]) => `${h} (${v.hit})`);
  let r;
  try {
    r = JSON.parse(await gemini(`You improve news search queries for a robot that finds WHEN and WHERE spoilers appear (release dates by country, embargoes, early screenings, leaks, weekly episode/chapter schedules and when leaks start). Return JSON {"queries":[{"kind":"game|film|series","q":"template with {name}, 2-8 words"}]}, at most 4. Never include plot words or character names. Prefer phrasings news sites actually use.`,
      `Current templates and results:\n${JSON.stringify(stats, null, 1)}\nSites that gave verified facts: ${top.join(', ')}\nGaps this run:\n${gaps.join('\n')}`));
  } catch (e) { say(`радар: ИИ ${e.message}`); return; }
  for (const x of (r.queries || []).slice(0, 4)) {
    const q = String(x.q || '').trim();
    if (!RADAR.queries[x.kind] || !q.includes('{name}') || q.split(/\s+/).length > 9 || PLOT.some((w) => q.toLowerCase().includes(w.trim())) || RADAR.queries[x.kind][q]) continue;
    RADAR.queries[x.kind][q] = { runs: 0, hits: 0, origin: `ai ${TODAY}` };
    RADAR.log.unshift(`${TODAY} + ${x.kind}: ${q}`); say(`радар: новый запрос на испытание (${x.kind}) ${q}`);
  }
  // испытанные и пустые новые запросы удаляем, чтобы радар не разрастался мусором
  for (const k of Object.keys(RADAR.queries)) for (const [q, v] of Object.entries(RADAR.queries[k])) if (v.origin !== 'base' && v.runs >= 10 && v.hits === 0) { delete RADAR.queries[k][q]; RADAR.log.unshift(`${TODAY} − ${k}: ${q}`); }
  RADAR.log = RADAR.log.slice(0, 60);
}

// Безопасные места (п. 4 SITE-PLAN, Антон 28.11 «го 4»): сабреддиты тайтла из Wikidata (P3984, без устаревших и «leaks»),
// берём только те, у кого в ПРАВИЛАХ есть правило про спойлеры (проверка кодом по rules.json), без 18+. С датой проверки.
// 28.11: Reddit отвечает 403 серверам GitHub — выключено, пока нет официального доступа к API (решает Антон).
const SAFE_ON = process.env.SAFE_PLACES === '1';
async function safePlaces(t) {
  if (!SAFE_ON) return null;
  const qid = t.wikidata?.id || t.wikidata; if (!/^Q\d+$/.test(qid || '')) return null;
  let subs = [];
  try {
    const q = `SELECT ?sub WHERE { wd:${qid} p:P3984 ?st . ?st ps:P3984 ?sub ; wikibase:rank ?r . FILTER(?r != wikibase:DeprecatedRank) }`;
    const { text } = await get(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(q)}`);
    subs = [...new Set(JSON.parse(text).results.bindings.map((b) => b.sub.value.trim()))].filter((x) => /^[A-Za-z0-9_]{2,21}$/.test(x) && !/leak/i.test(x)).slice(0, 6);
  } catch (e) { say(`  места, wikidata: ${e.message}`); return null; }
  if (!subs.length) return null;
  const out = [];
  for (const sub of subs) {
    try {
      const about = JSON.parse((await get(`https://www.reddit.com/r/${sub}/about.json`, 15000)).text).data || {};
      if (about.over18 || about.subreddit_type !== 'public') continue;
      const rules = JSON.parse((await get(`https://www.reddit.com/r/${sub}/about/rules.json`, 15000)).text).rules || [];
      const r = rules.find((x) => /spoil/i.test(`${x.short_name} ${x.description}`));
      if (!r) { say(`  места: r/${about.display_name || sub} — правила про спойлеры нет, не берём`); continue; }
      const line = String(r.description || '').split(/(?<=[.!?])\s/).find((x) => /spoil/i.test(x)) || '';
      out.push({ name: `r/${about.display_name || sub}`, url: `https://www.reddit.com/r/${about.display_name || sub}/`, rule: String(r.short_name || '').slice(0, 80),
        quote: line.split(/\s+/).slice(0, 14).join(' '), members: about.subscribers || 0, checked: TODAY });
    } catch (e) { say(`  места: r/${sub} — ${e.message}`); }
    await new Promise((r) => setTimeout(r, 1500));
  }
  out.sort((a, b) => b.members - a.members);
  say(`  места: ${out.map((x) => `${x.name} («${x.rule}»)`).join(', ') || 'нет с правилом про спойлеры'}`);
  return out.slice(0, 4);
}

// Еженедельное окно (Антон 28.11: вариант 1, неделя в 7 клеток). Только то, что подтверждено цитатой из статьи.
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const WSYS = `You read news about a weekly anime, TV series or the manga it adapts. Return JSON:
{"airing":true|false,"official_day":"weekday when the new episode or chapter is officially released (english, lowercase)","platform":"where (e.g. Manga Plus, Crunchyroll, Netflix)","leak_day":"weekday when text spoilers/leaks usually start, or empty","scan_day":"weekday when raw scans/footage usually leak, or empty","break_until":"YYYY-MM-DD if on break, else empty","quote_official":"verbatim 8-30 words from an article supporting official_day","quote_leak":"verbatim 8-30 words supporting leak_day, or empty","url_official":"article url","url_leak":"article url or empty"}
Rules: only weekly schedules. If the anime is on hiatus but the manga it adapts is weekly and leaks, describe the MANGA schedule and say so in platform (e.g. "Manga Plus (manga)"). Never write plot. If not weekly, return {"airing":false}.`;
async function weeklyFor(t, docs) {
  if (!docs.length) return null;
  const name = t.names?.en || t.slug;
  const extra = [];
  const wq = [...new Set(['"{name}" chapter spoilers leaks when', '"{name}" new episode release day time', ...Object.entries(RADAR.queries.series).filter(([q, v]) => /week|schedul|day|chapter|episode/i.test(q) && v.origin !== 'base').map(([q]) => q)])].slice(0, 4);
  for (const q of wq.map((x) => fill(x, t))) for (const it of await news(q)) {
    if (extra.length >= 6) break;
    try { const { url, text } = await get(it.link, 15000); const b = unhtml(text); if (b.length > 800) extra.push({ url, title: it.title, text: b.slice(0, 8000) }); } catch { /* skip */ }
  }
  const pool = [...docs, ...extra];
  let w;
  try { w = JSON.parse(await gemini(WSYS, `Title: ${name} (${t.media}). Today: ${TODAY}.\n\n` + pool.map((d, i) => `--- ARTICLE ${i + 1}\nurl: ${d.url}\ntitle: ${d.title}\ntext: ${d.text}`).join('\n\n'))); } catch (e) { say(`  неделя, ИИ: ${e.message}`); return null; }
  if (!w || !w.airing || !DAYS.includes((w.official_day || '').toLowerCase())) return null;
  const has = (q) => q && flat(q).length >= 20 && pool.find((d) => flat(d.text).includes(flat(q)));
  const dOff = has(w.quote_official);
  if (!dOff) { say('  неделя: цитаты про день выхода нет в статье, не пишем'); return null; }
  const dLeak = has(w.quote_leak);
  const day = (x) => (DAYS.includes((x || '').toLowerCase()) ? x.toLowerCase() : '');
  const sources = [{ host: host(dOff.url), url: dOff.url }];
  if (dLeak && host(dLeak.url) !== sources[0].host) sources.push({ host: host(dLeak.url), url: dLeak.url });
  return { official_day: day(w.official_day), platform: String(w.platform || '').slice(0, 60), leak_day: dLeak ? day(w.leak_day) : '', scan_day: dLeak ? day(w.scan_day) : '',
    break_until: DAY.test(w.break_until || '') ? w.break_until : '', sources };
}

// Сцена после титров (Антон 29.11: «о ахуенно»): только ЧИСЛА — сколько сцен в середине титров и после них.
// Что в сценах — никогда: модель возвращает только числа и цитату, цитата проверяется в статье и НЕ сохраняется.
// Ссылки на источники на сайте не кликабельны (статьи «post-credits scene explained» сами пересказывают сцену).
const CSYS = `You read news about one film. Return JSON {"known":true|false,"mid":number|null,"post":number|null,"quotes":[{"quote":"verbatim 8-40 words from ONE article that states how many mid-credits and/or post-credits scenes the film has","url":"that article url"}]}
Give one quote per article that agrees, up to 4 different articles.
Rules: mid = scenes during/in the middle of the credits, post = scenes after all the credits. 0 if an article clearly says there is none. If articles disagree, or only guess, or talk about a different film, return {"known":false}. NEVER describe what happens in a scene.`;
const isFilm = (t) => t.media === 'movies' || t.legacy?.tmpl === 'film';
async function creditsFor(t) {
  if (!isFilm(t) || !DAY.test(t.release?.date || '')) return null;
  const dd = days(t.release.date);
  if (dd > 10 || dd < -150) return null;   // данные появляются с первых показов; через 5 месяцев искать уже нечего
  const name = t.names?.en || t.slug;
  const pool = [];
  for (const q of ['"{name}" post-credits scene', '"{name}" mid-credits scene', '"{name}" end credits scene'].map((x) => fill(x, t))) for (const it of await news(q)) {
    if (pool.length >= 8) break;
    if (pool.find((d) => d.url === it.link) || !about(t, it.title + ' ' + it.desc)) continue;
    try { const { url, text } = await get(it.link, 15000); const b = unhtml(text); if (b.length > 800) pool.push({ url, title: it.title, text: b.slice(0, 7000) }); } catch { /* skip */ }
  }
  if (!pool.length) return null;
  let c;
  try { c = JSON.parse(await gemini(CSYS, `Film: ${name}. Release: ${t.release.date}. Today: ${TODAY}.\n\n` + pool.map((d, i) => `--- ARTICLE ${i + 1}\nurl: ${d.url}\ntitle: ${d.title}\ntext: ${d.text}`).join('\n\n'))); } catch (e) { say(`  титры, ИИ: ${e.message}`); return null; }
  if (!c || !c.known) { say('  титры: надёжного ответа в статьях нет'); return null; }
  const n = (x) => (Number.isInteger(x) && x >= 0 && x <= 4 ? x : null);
  const mid = n(c.mid), post = n(c.post);
  if (mid === null && post === null) return null;
  const qs = Array.isArray(c.quotes) ? c.quotes : (c.quote ? [{ quote: c.quote, url: c.url }] : []);
  const srcs = new Map();
  for (const q of qs) {
    const d = q?.quote && flat(q.quote).length >= 20 && /credit/i.test(q.quote) && pool.find((x) => flat(x.text).includes(flat(q.quote)));
    if (d && !srcs.has(host(d.url))) srcs.set(host(d.url), { host: host(d.url), url: d.url });
  }
  if (!srcs.size) { say('  титры: цитаты нет в статье, не пишем'); return null; }
  return { mid, post, sources: [...srcs.values()] };
}

// Уровень угрозы: окно 14 до / 21 после (Антон 28.11) + поправки по реальным событиям
// 01.12: «шёпот с» при утечке больше не сдвигается каждый день на «сегодня» (это был шум в каждом запуске)
function threat(t, facts, old) {
  let rel = t.release?.date;
  if (!DAY.test(rel || '')) {   // даты в карточке нет — подтверждённая роботом дата выхода (2+ источника), если есть
    const c = facts.filter((f) => ['release_country', 'world_premiere'].includes(f.type) && f.status === 'confirmed' && DAY.test(f.date || '') && f.date >= TODAY).map((f) => f.date).sort()[0];
    if (!c) return null;
    rel = c;
  }
  const add = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);
  const dated = facts.filter((f) => f.date);
  const near = (d) => Math.abs(Date.parse(d) - Date.parse(rel)) / 864e5 <= 30;
  // ранний показ (IMAX-превью, фан-показ) — только если не раньше чем за 10 дней: дальше это узкий зал, а не волна (Dune, 28.11)
  const counts = (f) => f.type === 'early_screening' ? (Date.parse(rel) - Date.parse(f.date)) / 864e5 <= 10 : near(f.date);
  const firstOut = [...dated.filter((f) => ['world_premiere', 'early_screening', 'release_country', 'social_embargo', 'review_embargo'].includes(f.type) && counts(f)).map((f) => f.date), rel].sort()[0];
  const leaking = [add(rel, -3), firstOut].sort()[0];
  const whispers = add(rel, -14);
  const clear = add(rel, 21);
  const hasLeak = facts.some((f) => f.type === 'leak' || f.type === 'merch_leak');
  let level = 'quiet';
  if (TODAY >= clear) level = 'archive';
  else if (TODAY >= add(rel, 8)) level = 'everyone_knows';
  else if (TODAY >= leaking) level = 'leaking';
  else if (TODAY >= whispers || hasLeak) level = 'whispers';
  return { level, whispers_from: hasLeak && TODAY < whispers ? (DAY.test(old?.whispers_from || '') && old.whispers_from <= TODAY ? old.whispers_from : TODAY) : whispers, leaking_from: leaking, everyone_knows_from: add(rel, 8), all_clear: clear, first_out: firstOut };
}

// ---------- завершён ли тайтл (01.12.2026, Антон про «Атаку титанов»: «вышла давно, а сайт пишет 7 декабря»)
// Wikidata: P582 = дата конца (в прошлом: ended), P577/P580 в будущем: upcoming, иначе ongoing. Ручную пометку (source: manual) не трогаем.
async function refreshRun(t) {
  if (!t.wikidata || t.run?.source === 'manual') return;
  try {
    const j = JSON.parse((await get(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${t.wikidata}&props=claims&format=json`)).text);
    const cl = j.entities?.[t.wikidata]?.claims || {};
    const day = (p) => (cl[p] || []).map((c) => c.mainsnak?.datavalue?.value?.time).filter(Boolean).map((x) => x.replace(/^\+/, '').slice(0, 10)).filter((x) => DAY.test(x) && !x.endsWith('-00-00') && !x.slice(5).startsWith('00')).sort();
    const end = day('P582').filter((x) => x <= TODAY).pop();
    const start = [...day('P577'), ...day('P580')];
    const run = end ? { state: 'ended', ended: end, source: 'wikidata' }
      : start.some((x) => x > TODAY) ? { state: 'upcoming', ended: null, source: 'wikidata' }
      : start.length ? { state: 'ongoing', ended: null, source: 'wikidata' } : null;
    // защита от франшиз (Dragon Ball: оригинал закончился в 1989, но выходят новые): «закончился» по Wikidata принимаем, только если за 90 дней нет свежих фактов
    const fresh = (t.intel?.facts || []).some((x) => x.date && x.date >= new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10));
    if (run?.state === 'ended' && fresh) { say(`  Wikidata говорит «закончился ${run.ended}», но есть свежие факты: считаю, что идёт (проверь вручную)`); t.run = { state: 'ongoing', ended: null, source: 'wikidata' }; }
    else if (run) t.run = run;
  } catch (e) { say(`  Wikidata (завершён ли тайтл) не ответил: ${e.message}`); }
}

// ---------- запуск
const changed = [];
const gaps = [];
for (const { f, t } of pick) {
  try {
    const runBefore = JSON.stringify(t.run || null);
    await refreshRun(t);
    if (JSON.stringify(t.run || null) !== runBefore) { if (!DRY) fs.writeFileSync(path.join(TDIR, f), JSON.stringify(t, null, 2) + '\n'); const nm = t.names?.en || t.slug; if (!changed.includes(nm)) changed.push(nm); }   // run записываем сразу, даже если фактов не прибавилось
    if (t.run?.state === 'ended') {   // закончился: нового ждать нечего, факты и прогноз убираем (иначе игра с тем же названием попадала к аниме)
      say(`\n# ${t.names?.en || t.slug}: завершён ${t.run.ended}, разведку пропускаю`);
      const had = (t.intel?.facts?.length || 0) + (t.intel?.threat ? 1 : 0);
      if (had || t.run.source === 'wikidata') { t.intel = { ...(t.intel || {}), facts: [], threat: null }; if (!DRY) fs.writeFileSync(path.join(TDIR, f), JSON.stringify(t, null, 2) + '\n'); if (had) changed.push(t.names?.en || t.slug); }
      continue;
    }
    const intel = await intelFor(t);
    if (kind(t) === 'series' && !intel.weekly) gaps.push(`${t.names?.en || t.slug} (${t.media}): weekly schedule not found`);
    else if (intel.weekly && !intel.weekly.leak_day) gaps.push(`${t.names?.en || t.slug} (${t.media}): leak day unknown`);
    if (intel.facts.length < 2) gaps.push(`${t.names?.en || t.slug} (${t.media}): only ${intel.facts.length} facts`);
    if (!intel.facts.length && !intel.weekly && !intel.safe && !intel.credits) { say('  нечего записать'); continue; }
    const strip = (x) => (x || []).map(({ checked, members, ...r }) => r);
    const cred = (c) => (c ? [c.mid, c.post, (c.sources || []).map((x) => x.host).sort()] : null);   // титры: числа и источники, дата проверки не повод   // дата проверки и число участников сами по себе не повод для PR
    const before = JSON.stringify([(t.intel || {}).facts || [], threatSig(t.intel?.threat), t.intel?.weekly, strip(t.intel?.safe), cred(t.intel?.credits)]);
    if (before === JSON.stringify([intel.facts, threatSig(intel.threat), intel.weekly, strip(intel.safe), cred(intel.credits)])) { say('  без изменений'); continue; }
    t.intel = intel;
    if (!DRY) fs.writeFileSync(path.join(TDIR, f), JSON.stringify(t, null, 2) + '\n');
    changed.push(t.names?.en || t.slug);
  } catch (e) { say(`  сбой: ${e.message}`); }
  await new Promise((r) => setTimeout(r, 4000));   // бережём бесплатную квоту Gemini и новостные ленты
}
await grow(gaps.slice(0, 15));
RADAR.updated = TODAY;
if (!DRY) fs.writeFileSync(RADAR_F, JSON.stringify(RADAR, null, 1) + '\n');
const hn = Object.values(RADAR.hosts).filter((v) => v.hit).length;
say(`\nрадар: сайтов с проверенными фактами ${hn}, запросов ${Object.values(RADAR.queries).reduce((a, v) => a + Object.keys(v).length, 0)}`);
fs.writeFileSync(path.join(OUT, 'title-intel.md'), log.join('\n') + '\n');
fs.writeFileSync(path.join(OUT, 'title-intel-changed.txt'), changed.join('\n'));
say(`\nintel: изменено тайтлов ${changed.length}${DRY ? ' (dry, не записано)' : ''}`);
