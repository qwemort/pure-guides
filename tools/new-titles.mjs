// Робот новых тайтлов (Антон 28.11.2026: «раз в неделю, я добавляю одной кнопкой замержи»).
// Раз в неделю ищет большие релизы, которых ещё нет в каталоге, и готовит для лучших (по умолчанию 3) полную страницу.
// Ничего не выкладывает сам: результат — Pull Request и кнопки «✅ Замержить» / «❌ Отклонить» в Telegram.
//
// Откуда берёт (всё бесплатно, без ключей, любой упавший источник просто пропускается):
//   Wikidata  — игры, фильмы, сериалы (новые и новые сезоны) с точной датой выхода через 7–80 дней;
//   AniList   — аниме: что выходит в эти же сроки и что уже идёт и набирает популярность;
//   data/candidates.json — тайтлы, о спойлерах которых уже спрашивают (робот spoiler-danger) — прибавка к оценке.
// Как выбирает: просмотры статьи в английской Википедии за 30 дней (интерес людей прямо сейчас), число языков статьи,
//   популярность на AniList; не больше 2 одного типа; ближе к релизу — выше. Отклонённые Антоном не предлагаются никогда,
//   предложенные — не чаще раза в 3 недели.
// Как пишет страницу (миссия: честно и без спойлеров):
//   ИИ получает ТОЛЬКО справку из Wikidata/AniList (студия, режиссёр, первоисточник, платформы, дата) — ни слова сюжета;
//   и два образца наших страниц того же типа. Код проверяет: ни одного имени, которого нет в справке (персонажей ИИ не знает
//   и знать не должен), ни одного года, которого нет в справке, никаких утверждений о сюжете, длины, теги, токены дат.
//   Потом ИИ-судья читает все языки. Не прошло за 3 попытки — тайтл пропускается, Антону это видно в отчёте.
// Слова для мьюта: только варианты названия (имена героев до выхода сами могут быть спойлером — правило enrich-titles).
//   node tools/new-titles.mjs [--max 3] [--dry]
import fs from 'node:fs';
import path from 'node:path';
import { checkText, aiJudge, gemini, loadJson, norm, unknownNames, PLOT_CLAIMS } from './lib/spoiler-guard.mjs';

import { kindOf, strictCheck } from './lib/title-strict.mjs';   // 03.12: строгая проверка нового тайтла (план Е.4)
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const TDIR = path.join(ROOT, 'data', 'titles');
const OUT = path.join(ROOT, 'out');
fs.mkdirSync(OUT, { recursive: true });
const argv = process.argv.slice(2);
const MAX = Math.max(1, Math.min(6, Number(argv[argv.indexOf('--max') + 1]) || 3));
const DRY = argv.includes('--dry');
const NOW = Date.now();
const TODAY = new Date(NOW).toISOString().slice(0, 10);
const addDays = (n) => new Date(NOW + n * 864e5).toISOString().slice(0, 10);
const WIN = [addDays(7), addDays(80)];
const UA = { 'user-agent': 'mutespoilers-new-titles/1.0 (https://mutespoilers.com/about/; github.com/qwemort/pure-guides)' };
const LANGS13 = ['en', 'ru', 'uk', 'pl', 'de', 'fr', 'es', 'it', 'pt-BR', 'tr', 'ja', 'ko', 'zh-CN'];
const SITE_LANGS = ['en', 'pt-BR', 'pl', 'ru', 'uk'];   // Волна 0 + украинский (site/config.json, 01.12.2026)
const WD_LANG = { en: 'en', ru: 'ru', uk: 'uk', pl: 'pl', de: 'de', fr: 'fr', es: 'es', it: 'it', 'pt-BR': 'pt-br', tr: 'tr', ja: 'ja', ko: 'ko', 'zh-CN': 'zh-cn' };
const KIND = { games: 'game', movies: 'film', tv: 'show', anime: 'anime' };
const log = [];
const say = (s) => { console.log(s); log.push(s); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, opts = {}, tries = 3) {
  for (let i = 1; i <= tries; i++) {
    try {
      const r = await fetch(url, { ...opts, headers: { ...UA, accept: 'application/json', ...(opts.headers || {}) }, signal: AbortSignal.timeout(opts.ms || 45000) });
      if (r.status === 429) { await sleep(20000 * i); continue; }
      if (!r.ok) throw new Error(`${r.status}`);
      return await r.json();
    } catch (e) { if (i === tries) throw e; await sleep(3000 * i); }
  }
  return null;
}
const sparql = (q) => getJson(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(q)}`, { ms: 60000 }).then((j) => j?.results?.bindings || []);
const qidOf = (u) => String(u || '').split('/').pop();

// ---------- каталог и память
const catalog = fs.readdirSync(TDIR).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(TDIR, f), 'utf8')));
const base = (s) => norm(s).replace(/\b(season|part|cour|the final season|final season|2nd|3rd|\d+th|ii|iii|iv|movie|the movie|film|series)\b/g, ' ').replace(/\b\d+\b/g, ' ').replace(/\s+/g, ' ').trim();
const known = new Set();
const knownQ = new Set();
for (const t of catalog) {
  if (t.wikidata) knownQ.add(String(t.wikidata?.id || t.wikidata));
  for (const n of Object.values(t.names || {})) { known.add(norm(n)); known.add(base(n)); }
  for (const w of Object.values(t.words || {})) for (const x of (w.basic || [])) known.add(base(x));
}
known.delete('');
const ANILIST_IDS = new Set(Object.values((loadJson(path.join(ROOT, 'data', 'episodes.json'), {}).titles) || {}).filter((x) => x.src === 'anilist' && x.id).map((x) => Number(x.id)));   // AniList-тайтлы, уже привязанные к сайту
const MEMF = path.join(ROOT, 'data', 'new-titles-memory.json');
const MEM = loadJson(MEMF, {}); MEM.rejected ||= {}; MEM.proposed ||= {}; MEM.accepted ||= {};
const keyOf = (c) => c.qid || (c.anilist ? `anilist:${c.anilist}` : `name:${base(c.name)}`);
const inCatalog = (c) => (c.qid && knownQ.has(c.qid)) || known.has(norm(c.name)) || known.has(base(c.name)) || (c.alt || []).some((a) => known.has(base(a)));
const cooling = (c) => { const d = MEM.proposed[keyOf(c)]; return d && (NOW - Date.parse(d)) / 864e5 < 21; };

// ---------- источник 1: Wikidata
async function fromWikidata() {
  const win = `FILTER(?date >= "${WIN[0]}T00:00:00Z"^^xsd:dateTime && ?date <= "${WIN[1]}T00:00:00Z"^^xsd:dateTime)`;
  const tail = `?item wikibase:sitelinks ?links . FILTER(?links >= 6)
    OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> . }
    OPTIONAL { ?item rdfs:label ?en . FILTER(LANG(?en) = "en") }
    OPTIONAL { ?item wdt:P179|wdt:P144|wdt:P155 ?fr . }`;
  const qs = {
    games: `SELECT DISTINCT ?item ?en ?date ?links ?article ?fr WHERE { ?item wdt:P31 wd:Q7889 ; p:P577 ?st . ?st psv:P577 [ wikibase:timeValue ?date ; wikibase:timePrecision 11 ] . ${win} ${tail} } LIMIT 300`,
    movies: `SELECT DISTINCT ?item ?en ?date ?links ?article ?fr WHERE { VALUES ?cls { wd:Q11424 wd:Q24869 wd:Q202866 wd:Q20650540 wd:Q229390 } ?item wdt:P31 ?cls ; p:P577 ?st . ?st psv:P577 [ wikibase:timeValue ?date ; wikibase:timePrecision 11 ] . ${win} ${tail} } LIMIT 300`,
    tv: `SELECT DISTINCT ?item ?en ?date ?links ?article ?season ?fr WHERE {
      { ?item wdt:P31 wd:Q5398426 ; p:P580 ?st . ?st psv:P580 [ wikibase:timeValue ?date ; wikibase:timePrecision 11 ] . }
      UNION { ?season wdt:P31 wd:Q3464665 ; wdt:P179 ?item ; p:P580 ?st . ?st psv:P580 [ wikibase:timeValue ?date ; wikibase:timePrecision 11 ] . }
      UNION { ?season wdt:P31 wd:Q3464665 ; wdt:P179 ?item ; p:P577 ?st . ?st psv:P577 [ wikibase:timeValue ?date ; wikibase:timePrecision 11 ] . }
      ${win} ${tail} } LIMIT 300`,
  };
  const out = [];
  for (const [media, q] of Object.entries(qs)) {
    try {
      const rows = await sparql(q);
      for (const b of rows) {
        if (!b.en?.value) continue;
        out.push({ src: 'wikidata', media, qid: qidOf(b.item.value), name: b.en.value, date: b.date.value.slice(0, 10), links: +b.links.value,
          article: b.article ? decodeURIComponent(b.article.value.split('/wiki/')[1] || '') : '', season: b.season ? qidOf(b.season.value) : '',
          franchise: Boolean(b.fr || b.season) });   // часть серии, экранизация, продолжение или новый сезон: у таких спойлеры ждут и боятся сильнее
      }
      say(`wikidata ${media}: ${rows.length}`);
    } catch (e) { say(`wikidata ${media}: ${e.message} (пропуск)`); }
    await sleep(2000);
  }
  // одна запись на тайтл: самая ранняя дата в окне
  const by = new Map();
  for (const c of out) { const k = c.qid; const o = by.get(k); if (!o || c.date < o.date) by.set(k, { ...c, franchise: c.franchise || Boolean(o?.franchise) }); else if (c.franchise) o.franchise = true; }
  return [...by.values()];
}

// ---------- источник 2: AniList
const ALQ = `query ($page: Int, $status: [MediaStatus]) { Page(page: $page, perPage: 50) { media(type: ANIME, status_in: $status, sort: POPULARITY_DESC, isAdult: false) {
  id format status popularity trending episodes source siteUrl title { romaji english native } synonyms
  startDate { year month day } studios(isMain: true) { nodes { name } } relations { edges { relationType node { id type title { romaji english } } } } } } }`;
async function fromAniList() {
  const out = [];
  for (const status of [['NOT_YET_RELEASED'], ['RELEASING']]) {
    try {
      const j = await getJson('https://graphql.anilist.co', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: ALQ, variables: { page: 1, status } }) });
      for (const m of (j?.data?.Page?.media || [])) {
        if (!['TV', 'ONA', 'MOVIE'].includes(m.format)) continue;
        const sd = m.startDate || {};
        const date = sd.year && sd.month && sd.day ? `${sd.year}-${String(sd.month).padStart(2, '0')}-${String(sd.day).padStart(2, '0')}` : '';
        if (m.status === 'NOT_YET_RELEASED' && !(date && date >= WIN[0] && date <= WIN[1])) continue;
        if (m.status === 'RELEASING' && !(date && (NOW - Date.parse(date)) / 864e5 <= 35)) continue;   // идущее: только то, что началось недавно (новый сезон)
        const name = m.title.english || m.title.romaji;
        out.push({ src: 'anilist', media: m.format === 'MOVIE' ? 'anime' : 'anime', anilist: m.id, name, alt: [m.title.romaji, m.title.english, ...(m.synonyms || [])].filter(Boolean),
          native: m.title.native, date: m.status === 'NOT_YET_RELEASED' ? date : '', started: date, popularity: m.popularity || 0, trending: m.trending || 0,
          episodes: m.episodes, sourceKind: m.source, studios: (m.studios?.nodes || []).map((s) => s.name), url: m.siteUrl, film: m.format === 'MOVIE',
          prequels: (m.relations?.edges || []).filter((e) => ['PREQUEL', 'PARENT', 'SOURCE'].includes(e.relationType)).map((e) => e.node.title.english || e.node.title.romaji).filter(Boolean) });
      }
      say(`anilist ${status[0]}: ${(j?.data?.Page?.media || []).length}`);
    } catch (e) { say(`anilist ${status[0]}: ${e.message} (пропуск)`); }
    await sleep(1500);
  }
  return out;
}

// ---------- интерес людей: просмотры статьи в английской Википедии за 30 дней
async function pageviews(article) {
  if (!article) return 0;
  const d = (n) => addDays(n).replaceAll('-', '');
  try {
    const j = await getJson(`https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/${encodeURIComponent(article)}/daily/${d(-31)}/${d(-1)}`, {}, 2);
    return (j?.items || []).reduce((a, x) => a + (x.views || 0), 0);
  } catch { return 0; }
}

// ---------- справка о тайтле (факты, из которых ИИ имеет право писать)
async function entities(ids, props = 'labels|claims|sitelinks') {
  const out = {};
  for (let i = 0; i < ids.length; i += 40) {
    const j = await getJson(`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=${props}&languages=${[...new Set(Object.values(WD_LANG).concat(['pt', 'zh', 'zh-hans']))].join('|')}&ids=${ids.slice(i, i + 40).join('|')}`);
    Object.assign(out, j?.entities || {});
  }
  return out;
}
const claimIds = (e, p) => ((e?.claims?.[p]) || []).filter((c) => c.rank !== 'deprecated').map((c) => c.mainsnak?.datavalue?.value?.id).filter(Boolean);
const claimYear = (e, p) => { const v = ((e?.claims?.[p]) || [])[0]?.mainsnak?.datavalue?.value?.time; return v ? v.slice(1, 5) : ''; };
// 02.12.2026, Антон: «новые тайтлы (до 3 в неделю) проходят огромнейшую проверку». Дата выхода — из Wikidata/AniList;
// здесь второй, независимый источник: английская Википедия должна называть ту же дату (день или хотя бы месяц и год).
// Не подтвердилась — тайтл не предлагаем (лучше пропустить, чем выложить неверную дату).
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
async function wikiText(c) {
  let title = c.article;
  if (!title) {
    const s = await getJson(`https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=1&srsearch=${encodeURIComponent(`${c.name} ${(c.date || '').slice(0, 4)}`)}`);
    title = s?.query?.search?.[0]?.title || '';
  }
  if (!title) return '';
  const j = await getJson(`https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&format=json&redirects=1&titles=${encodeURIComponent(title)}`);
  const p = Object.values(j?.query?.pages || {})[0];
  return p?.extract || '';
}
async function dateCheck(c) {
  if (!c.date) return { ok: true, why: 'уже идёт (AniList), дата старта в прошлом' };
  const [y, m, d] = c.date.split('-').map(Number);
  if (c.date < TODAY) return { ok: false, why: `дата ${c.date} уже прошла, а тайтл отмечен как будущий` };
  let txt = '';
  try { txt = await wikiText(c); } catch { /* сеть */ }
  if (!txt) return { ok: false, why: 'нет статьи в английской Википедии — дату нечем подтвердить' };
  const M = MONTHS_EN[m - 1];
  if (new RegExp(`\\b(${M} ${d}, ${y}|${d} ${M} ${y})\\b`).test(txt)) return { ok: true, why: `Википедия подтверждает ${c.date}` };
  if (new RegExp(`\\b${M}\\s+${y}\\b`).test(txt)) return { ok: true, why: `Википедия подтверждает ${M} ${y} (без дня)` };
  const other = (txt.match(new RegExp(`\\b(${MONTHS_EN.join('|')}) \\d{1,2}, ${y}\\b`)) || [])[0];
  return { ok: false, why: `Википедия не называет ${c.date}${other ? ` (там, например, «${other}»)` : ''}` };
}

async function factSheet(c) {
  const F = { name: c.name, media: c.media, film: Boolean(c.film), release_date: c.date || '', platforms: [], made_by: [], directed_by: [], based_on: [], series: [], follows: [], network: [], source: '', episodes: '', years: [] };
  const names = {};
  const meta = { classes: [], countries: [] };
  if (c.qid) {
    const e = (await entities([c.qid]))[c.qid];
    meta.classes = claimIds(e, 'P31'); meta.countries = claimIds(e, 'P495');   // вид и страна — для строгой проверки (не для ИИ)
    for (const l of LANGS13) { const v = e?.labels?.[WD_LANG[l]]?.value || (l === 'pt-BR' ? e?.labels?.pt?.value : '') || (l === 'zh-CN' ? (e?.labels?.['zh-hans']?.value || e?.labels?.zh?.value) : ''); if (v) names[l] = v; }
    const refs = { platforms: claimIds(e, 'P400'), made_by: [...claimIds(e, 'P178'), ...claimIds(e, 'P272')], directed_by: [...claimIds(e, 'P57'), ...claimIds(e, 'P1431')].slice(0, 3),
      based_on: claimIds(e, 'P144').slice(0, 2), series: claimIds(e, 'P179').slice(0, 1), follows: claimIds(e, 'P155').slice(0, 1), network: [...claimIds(e, 'P449'), ...claimIds(e, 'P750')].slice(0, 3) };
    const all = [...new Set(Object.values(refs).flat())];
    const R = all.length ? await entities(all, 'labels|claims') : {};
    const lab = (id) => R[id]?.labels?.en?.value || '';
    for (const [k, ids] of Object.entries(refs)) F[k] = [...new Set(ids.map(lab).filter(Boolean))];
    // первоисточник: автор и год (например, роман 1969 года) — только если они есть в Wikidata
    for (const id of refs.based_on) {
      const yr = claimYear(R[id], 'P577');
      if (yr) F.years.push(yr);
      const aIds = claimIds(R[id], 'P50').slice(0, 2);
      if (aIds.length) { const A = await entities(aIds, 'labels'); F.based_on_authors = [...new Set([...(F.based_on_authors || []), ...aIds.map((x) => A[x]?.labels?.en?.value).filter(Boolean)])]; }
    }
    F.wikidata = c.qid;
  }
  if (c.src === 'anilist') {
    names.en ||= c.name; names.ja ||= c.native || c.name;
    F.made_by = c.studios; F.source = { MANGA: 'manga', LIGHT_NOVEL: 'light novel', WEB_NOVEL: 'web novel', NOVEL: 'novel', VIDEO_GAME: 'video game', ORIGINAL: 'original story', WEB_MANGA: 'web manga' }[c.sourceKind] || '';
    F.episodes = c.episodes || ''; F.anilist = c.url; F.started = c.started || '';
    F.romaji = c.alt?.[0] || '';
  }
  F.years.push(...[F.release_date, F.started].filter(Boolean).map((d) => d.slice(0, 4)));
  F.years = [...new Set(F.years)];
  for (const l of LANGS13) names[l] ||= names.en || c.name;
  return { F, names, meta };
}

// ---------- текст страницы
const EXAMPLE_FIELDS = ['desc', 'lead', 'why_h', 'why'];
function examples(media, dated) {
  const pool = catalog.filter((t) => t.media === media && t.texts?.en?.lead && Boolean(t.release?.date) === dated && t.spoiler_safe_verified);
  const pick = (pool.length >= 2 ? pool : catalog.filter((t) => t.media === media && t.texts?.en?.lead)).slice(0, 2);
  return pick.map((t) => ({ name: t.names.en, ...Object.fromEntries(EXAMPLE_FIELDS.map((k) => [k, t.texts.en[k]])) }));
}
const WRITE = `You write the English text for one page of mutespoilers.com, a site that helps people avoid spoilers for upcoming games, films, TV shows and anime.
Return JSON {"desc":"...","lead":"...","why_h":"...","why":"<p>...</p><p>...</p>","basic":["..."]}.
HARD RULES (a program checks them; breaking one throws the text away):
- Use ONLY facts from FACT SHEET. Do not add any other names, people, places, characters, studios, years or numbers. You know nothing about the story.
- Zero spoilers and zero plot: no characters, no events, no twists, no "who", no setting details. Talk about WHERE and WHEN spoilers come from for this kind of title.
- You may name: the title, people/companies/works/platforms/networks listed in FACT SHEET, and these generic places: YouTube, Reddit, X, TikTok, Threads, Instagram, Discord, Twitch.
- If release_date is set, you may write {D} (full date) and {D0} (short date) ONLY inside desc and why; never write the date yourself; lead and why_h never contain dates. If release_date is empty, do not mention a date.
- desc: 120-190 characters, one or two plain sentences, like the examples.
- lead: 25-45 words, why this title is risky, plain words.
- why_h: a short heading, max 55 characters.
- why: exactly two <p> paragraphs, 60-140 words total, only <p> and <em> tags. Say where spoilers usually appear for this type of title (source material if FACT SHEET lists one, press screenings and premieres for films, streams and datamining for games, weekly episodes and manga readers for anime), and one practical tip about muting: mute the full title together with words like ending, spoilers and leak; only if the title is a common word or shares a name with a franchise or a book, warn not to mute that bare word because it hides unrelated posts. Never suggest muting people's or companies' names.
- basic: 2-4 lowercase mute phrases, ONLY variants of the title name (with and without subtitle, number as digit, romaji if given). No character names, no words like "ending".
- Style: short sentences, calm, honest ("lowers the risk", not "protects from everything"). No hype, no exclamation marks, no em dashes, no "Whether you're", no questions to the reader.`;

const PLATFORM_OK = new Set('youtube reddit x tiktok threads instagram discord twitch bluesky google netflix crunchyroll hbo max disney prime video amazon apple tv hulu peacock paramount steam playstation xbox nintendo switch pc'.split(' '));
function validateEn(T, F, t) {
  const errs = [];
  for (const k of ['desc', 'lead', 'why_h', 'why']) if (typeof T[k] !== 'string' || !T[k].trim()) errs.push(`нет поля ${k}`);
  if (errs.length) return errs;
  const words = (s) => s.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  if (T.desc.length < 100 || T.desc.length > 210) errs.push(`desc ${T.desc.length} знаков`);
  if (words(T.lead) < 22 || words(T.lead) > 55) errs.push(`lead ${words(T.lead)} слов`);
  if (T.why_h.length > 60) errs.push('why_h длинный');
  const ps = T.why.match(/<p>[\s\S]*?<\/p>/g) || [];
  if (ps.length !== 2 || T.why.replace(/<p>[\s\S]*?<\/p>/g, '').trim()) errs.push('why: нужно ровно два абзаца <p>');
  if (/<(?!\/?(p|em)>)[^>]+>/.test(T.why) || /<[^>]+>/.test(T.desc + T.lead + T.why_h)) errs.push('лишние теги');
  if (words(T.why) < 50 || words(T.why) > 160) errs.push(`why ${words(T.why)} слов`);
  const all = [T.desc, T.lead, T.why_h, T.why].join(' ');
  if (/[—!]/.test(all)) errs.push('длинное тире или «!»');
  if (/\{D0?\}/.test(all) && !F.release_date) errs.push('дата без даты');
  if (/\{D0?\}/.test(T.lead + T.why_h)) errs.push('{D} в lead или why_h (там дата не подставляется)');
  if (/\b(19|20)\d{2}\b/.test(all.replace(/\{D0?\}/g, ''))) {
    for (const y of all.match(/\b(19|20)\d{2}\b/g)) if (!F.years.includes(y)) errs.push(`год ${y} не из справки`);
  }
  // имена: только из справки
  const allowNames = new Set([...Object.values(F).flat().filter((x) => typeof x === 'string'), ...(F.based_on_authors || [])].flatMap((s) => norm(s).split(' ')).concat([...PLATFORM_OK]));
  const unk = unknownNames(all.replace(/<[^>]+>/g, ' ').replace(/\{D0?\}/g, ''), t, allowNames);
  if (unk.length) errs.push(`имена не из справки: ${unk.join(', ')}`);
  for (const p of checkText(all, t, 'page', allowNames)) if (p.code !== 'unknown') errs.push(p.why);
  if (PLOT_CLAIMS.test(all.replace(/who dies|who died/gi, ''))) errs.push('утверждение о сюжете');
  return [...new Set(errs)];
}

const TRANSLATE = (lang) => `Translate the JSON values of a page from mutespoilers.com into ${{ ru: 'Russian', pl: 'Polish', 'pt-BR': 'Brazilian Portuguese', uk: 'Ukrainian' }[lang]}.
Return the same JSON keys. Keep {D} and {D0} exactly. Keep <p> and <em> tags exactly where they are. Use the title name exactly as given: NAME.
Plain, natural, calm language like a careful local editor. No additions, no omissions, no em dashes. Names of platforms (YouTube, Reddit, X, TikTok) stay in Latin letters.${lang === 'uk' ? '\nUkrainian: address the reader informally as «ти», never «ви». Use the apostrophe ’ (as in «прем’єра»). Say «заглушити» for mute and «злив» for a leak.' : ''}${lang === 'ru' ? '\nRussian: address the reader informally as «ты», never «вы» (imperatives too: «скрывай», «открой», not «скрывайте», «откройте»).' : ''}`;
function validateTr(en, T) {
  const errs = [];
  for (const k of ['desc', 'lead', 'why_h', 'why']) {
    if (typeof T[k] !== 'string' || !T[k].trim()) { errs.push(`нет ${k}`); continue; }
    for (const tok of ['{D}', '{D0}', '<p>', '</p>', '<em>']) if ((en[k].split(tok).length) !== (T[k].split(tok).length)) errs.push(`${k}: не совпадает «${tok}»`);
    const r = T[k].length / Math.max(1, en[k].length);
    if (r < 0.55 || r > 2) errs.push(`${k}: длина перевода странная (${r.toFixed(2)})`);
  }
  if (/[—]/.test(Object.values(T).join(' '))) errs.push('длинное тире');
  return errs;
}

async function writePage(c, F, t) {
  const ex = examples(c.media, Boolean(F.release_date));
  const sheet = JSON.stringify(Object.fromEntries(Object.entries(F).filter(([, v]) => (Array.isArray(v) ? v.length : v))), null, 1);
  let en = null; let last = [];
  for (let i = 1; i <= 3 && !en; i++) {
    const user = `FACT SHEET:\n${sheet}\n\nEXAMPLES of our pages (style only, their facts are NOT yours):\n${JSON.stringify(ex, null, 1)}${last.length ? `\n\nYour previous attempt was rejected: ${last.join('; ')}. Fix exactly that.` : ''}`;
    try {
      const T = JSON.parse(await gemini(WRITE, user, { temperature: 0.4 }));
      const errs = validateEn(T, F, t);
      if (!errs.length) en = T; else { last = errs; say(`  текст EN, попытка ${i}: ${errs.join('; ')}`); }
    } catch (e) { last = [String(e.message).slice(0, 120)]; say(`  текст EN, попытка ${i}: ${last[0]}`); }
  }
  if (!en) return { error: `английский текст не прошёл проверку: ${last.join('; ')}` };
  const texts = { en: { name: t.names.en, desc: en.desc, lead: en.lead, why_h: en.why_h, why: en.why } };
  for (const lang of SITE_LANGS.filter((l) => l !== 'en')) {
    let ok = null; let errs = [];
    for (let i = 1; i <= 3 && !ok; i++) {
      try {
        const T = JSON.parse(await gemini(TRANSLATE(lang).replace('NAME', t.names[lang]), JSON.stringify({ desc: en.desc, lead: en.lead, why_h: en.why_h, why: en.why }), { temperature: 0.2 }));
        for (const k of Object.keys(T)) if (typeof T[k] === 'string') T[k] = T[k].replace(/\s+—\s+/g, ', ').replace(/—/g, '-');   // 03.12: длинное тире в переводе — запятая, а не потеря тайтла (King пропал из-за одного тире)
        errs = validateTr(en, T);
        if (!errs.length) ok = T; else say(`  перевод ${lang}, попытка ${i}: ${errs.join('; ')}`);
      } catch (e) { errs = [String(e.message).slice(0, 120)]; }
    }
    if (!ok) return { error: `перевод ${lang} не прошёл проверку: ${errs.join('; ')}` };
    texts[lang] = { name: t.names[lang], ...ok };
  }
  // ИИ-судья по всем языкам: может только запретить
  const strings = SITE_LANGS.flatMap((l) => ['desc', 'lead', 'why_h', 'why'].map((k) => `[${l}] ${texts[l][k].replace(/<[^>]+>/g, ' ')}`));
  const j = await aiJudge(t, strings);
  const judge = !j ? 'ИИ-судья не ответил — прочитай английский текст сам' : j.items.filter((x) => x.spoiler).map((x) => `ИИ-судья: ${strings[x.i].slice(0, 80)}… — ${x.why}`);
  if (Array.isArray(judge) && judge.length) return { error: judge.join('; ') };
  const basic = [...new Set([mute(t.names.en), ...(en.basic || []).map((x) => mute(x)).filter((x) => x && x.split(' ').some((w) => norm(t.names.en).split(' ').includes(w) || (F.romaji && norm(F.romaji).includes(w))) && !checkText(x, t, 'hidden').length)])].slice(0, 4);
  return { texts, basic, judge: Array.isArray(judge) ? 'ИИ-судья: спойлеров нет' : judge };
}

// слова для мьюта: без разложения букв (й и ё остаются собой, иначе «углей» превращается в «углеи»)
const mute = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
const slugify = (s) => norm(s).replace(/\+/g, ' plus').trim().replace(/\s+/g, '-').replace(/-+/g, '-').slice(0, 70).replace(/-$/, '');

// ---------- запуск
say(`# Новые тайтлы ${TODAY} (окно ${WIN[0]} … ${WIN[1]}, берём до ${MAX})`);
const raw = [...await fromWikidata(), ...await fromAniList()];
const cand = loadJson(path.join(ROOT, 'data', 'candidates.json'), {});
const asked = new Set(Object.entries(cand).filter(([, v]) => v.ready).map(([k]) => base(k)));
const pool = [];
for (const c of raw) {
  if (inCatalog(c)) continue;
  if (c.src === 'anilist' && c.prequels.some((p) => known.has(base(p)))) continue;   // новый сезон того, что уже есть в каталоге
  if (MEM.rejected[keyOf(c)] || MEM.accepted[keyOf(c)] || cooling(c)) continue;
  pool.push(c);
}
say(`кандидатов после каталога и памяти: ${pool.length} из ${raw.length}`);
// интерес: просмотры Википедии для первых 40 по числу языков статьи
pool.sort((a, b) => (b.links || 0) - (a.links || 0) || (b.popularity || 0) - (a.popularity || 0));
for (const c of pool.filter((x) => x.src === 'wikidata').slice(0, 40)) { c.pv = await pageviews(c.article); await sleep(150); }
for (const c of pool) {
  const near = c.date ? Math.max(0, 1 - ((Date.parse(c.date) - NOW) / 864e5) / 80) : 0.3;
  c.asked = asked.has(base(c.name));
  if (c.src === 'wikidata') c.score = Math.log10((c.pv || 0) + 1) + 0.4 * Math.log10(c.links + 1) + 0.6 * near + (c.asked ? 1 : 0) + (c.franchise ? 0.6 : 0);
  else c.score = Math.log10(c.popularity + 1) + 0.25 * Math.log10(c.trending + 1) + 0.6 * near + (c.asked ? 1 : 0) - 0.2;
  c.ok = c.src === 'wikidata' ? (c.pv || 0) >= 30000 || c.asked : c.popularity >= 20000 || c.asked;
}
const ranked = pool.filter((c) => c.ok).sort((a, b) => b.score - a.score);
say('\n## Лучшие кандидаты');
for (const c of ranked.slice(0, 12)) say(`- ${c.name} (${c.media}${c.date ? `, ${c.date}` : ', идёт'}) — оценка ${c.score.toFixed(2)}${c.pv ? `, Википедия ${c.pv} за 30 дн. (${c.article})` : ''}${c.franchise ? ', серия/экранизация' : ''}${c.popularity ? `, AniList ${c.popularity}` : ''}${c.asked ? ', о спойлерах уже спрашивают' : ''}`);

const made = [], skipped = [];
const perMedia = {};
for (const c of ranked) {
  if (made.length >= MAX) break;
  if ((perMedia[c.media] || 0) >= 2) continue;
  say(`\n## ${c.name}`);
  const dc = await dateCheck(c);
  say(`  дата: ${dc.why}`);
  if (!dc.ok) { skipped.push(`${c.name}: ${dc.why}`); continue; }
  let F, names, meta;
  try { ({ F, names, meta } = await factSheet(c)); } catch (e) { skipped.push(`${c.name}: справка не собралась (${e.message})`); say(`  справка: ${e.message}`); continue; }
  // A. вид — до текста: от него зависят шаблон и примеры для ИИ
  { const k = kindOf(c, meta.classes, meta.countries);
    if (k.error) { skipped.push(`${c.name}: вид — ${k.error}`); say(`  ✗ вид: ${k.error}`); continue; }
    if (k.media !== c.media) { say(`  вид: ${k.fixed}`); c.media = k.media; c.film = k.film; F.media = k.media; F.film = k.film; }
    if ((perMedia[c.media] || 0) >= 2) { say('  уже 2 тайтла этого вида на неделе — пропуск'); continue; } }
  let slug = slugify(names.en || c.name);
  if (!slug || catalog.some((t) => t.slug === slug) || made.some((m) => m.slug === slug)) slug = `${slug}-${(c.date || TODAY).slice(0, 4)}`;
  const t = {
    id: slug, slug, media: c.media, url: `/${c.media}/${slug}/`, names: Object.fromEntries(LANGS13.map((l) => [l, names[l]])),
    release: { date: c.date || null, status: c.qid && c.date ? 'confirmed' : 'unverified', source: c.qid ? `https://www.wikidata.org/wiki/${c.qid}` : (c.url || null),
      platforms: F.platforms.length ? F.platforms : null, ...(c.qid && c.date ? { wikidata_date: c.date } : {}) },
    season: null, wikidata: c.qid || null, checked: TODAY, published: TODAY, modified: TODAY,
    words: {}, spoiler_blocklist: [], spoiler_safe_verified: false, texts: {}, old_urls: {},
    legacy: { kind: KIND[c.media], ...(c.film && c.media === 'anime' ? { tmpl: 'film' } : {}) },
    changelog: [{ date: TODAY, what: 'добавлен роботом новых тайтлов (new-titles.mjs)' }],
  };
  const page = await writePage(c, F, t);
  if (page.error) { skipped.push(`${c.name}: ${page.error}`); say(`  ✗ ${page.error}`); continue; }
  t.texts = page.texts;
  // слова: название и его варианты + «название + спойлеры / концовка / слив» на языке страницы (имён героев до выхода не берём)
  const VOC = loadJson(path.join(ROOT, 'data', 'vocab.json'), {}).vocab || {};
  for (const l of SITE_LANGS) {
    const full = mute(t.names[l]);
    const short0 = mute(String(t.names[l]).split(/[:：–-]\s/)[0]);
    const short = short0.split(' ').length >= 2 || short0.length > 6 ? short0 : full;
    const combos = [1, 2, 5].map((i) => (VOC[l] || VOC.en || [])[i]).filter(Boolean).map((v) => `${short} ${v}`);
    t.words[l] = { basic: [...new Set([full, ...page.basic, ...combos])].filter(Boolean).slice(0, 8), balanced: [] };
  }
  // B–E. строгая проверка целиком: статус, дубль, языки, слова (03.12, план Е.4)
  const sc = strictCheck({ c, t, catalog, anilistIds: ANILIST_IDS, classes: meta.classes, countries: meta.countries, today: TODAY, langs: SITE_LANGS });
  if (sc.errors.length) { skipped.push(`${c.name}: ${sc.errors.join('; ')}`); say(`  ✗ строгая проверка: ${sc.errors.join('; ')}`); continue; }
  if (sc.run) t.run = sc.run;
  say(`  ✓ строгая проверка: ${sc.passed.join(' · ')}${sc.warns.length ? ` (внимание: ${sc.warns.join('; ')})` : ''}`);
  made.push({ slug, name: t.names.en, media: c.media, date: c.date, key: keyOf(c), why: c, judge: page.judge, facts: F, passed: [`дата: ${dc.why}`, ...sc.passed], warns: sc.warns });
  perMedia[c.media] = (perMedia[c.media] || 0) + 1;
  if (!DRY) fs.writeFileSync(path.join(TDIR, `${slug}.json`), JSON.stringify(t, null, 2) + '\n');
  say(`  ✓ ${slug}: ${page.judge}`);
  if (DRY) say(`  EN: ${t.texts.en.why_h}\n  ${t.texts.en.desc}\n  ${t.texts.en.lead}\n  ${t.texts.en.why.replace(/<[^>]+>/g, ' ')}\n  RU: ${t.texts.ru.lead}\n  слова: ${t.words.en.basic.join(', ')}\n  справка: ${JSON.stringify(F)}`);
}

fs.writeFileSync(path.join(OUT, 'new-titles-slugs.txt'), made.map((m) => m.slug).join(' '));
fs.writeFileSync(path.join(OUT, 'new-titles-names.txt'), made.map((m) => m.name).join(', '));
const MEDIA_RU = { games: 'игра', movies: 'фильм', tv: 'сериал', anime: 'аниме' };
const MON = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const ru = (d) => (d ? `${+d.slice(8)} ${MON[+d.slice(5, 7) - 1]}` : 'уже идёт');
fs.writeFileSync(path.join(OUT, 'new-titles-tg.txt'), made.map((m) => `• ${m.name} — ${MEDIA_RU[m.media]}, ${ru(m.date)}${m.why.pv ? `, ${Math.round(m.why.pv / 1000)} тыс. просмотров Википедии за месяц` : ''}${m.why.popularity ? `, ${Math.round(m.why.popularity / 1000)} тыс. на AniList` : ''}${m.why.asked ? ', о спойлерах уже спрашивают' : ''}\n  ${m.judge}`).join('\n')
  + (skipped.length ? `\n\nПропущено (не прошло проверку): ${skipped.map((s) => s.split(':')[0]).join(', ')}` : ''));
fs.writeFileSync(path.join(OUT, 'new-titles.json'), JSON.stringify(made.map((m) => ({ slug: m.slug, name: m.name, media: m.media, key: m.key,
  tg: `${m.name} — ${MEDIA_RU[m.media]}, ${ru(m.date)}${m.why.pv ? `, ${Math.round(m.why.pv / 1000)} тыс. просмотров Википедии за месяц` : ''}${m.why.popularity ? `, ${Math.round(m.why.popularity / 1000)} тыс. на AniList` : ''}${m.why.asked ? ', о спойлерах уже спрашивают' : ''}`,
  judge: m.judge, facts: m.facts, passed: m.passed, warns: m.warns })), null, 1) + '\n');
fs.writeFileSync(path.join(OUT, 'new-titles-skipped.txt'), skipped.join('\n'));
fs.writeFileSync(path.join(OUT, 'new-titles-marker.txt'), `<!--gate ${JSON.stringify({ kind: 'newtitles', keys: made.map((m) => m.key), slugs: made.map((m) => m.slug) })}-->`);
if (!DRY) {
  MEM.proposed ||= {};
  for (const m of made) MEM.proposed[m.key] = TODAY;
  fs.writeFileSync(MEMF, JSON.stringify(MEM, null, 1) + '\n');
}
say(`\nготово: ${made.length} (${made.map((m) => m.slug).join(', ') || '—'}), пропущено ${skipped.length}`);
for (const s of skipped) say(`  пропуск: ${s}`);
fs.writeFileSync(path.join(OUT, 'new-titles.md'), log.join('\n') + '\n');
