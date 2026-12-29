// Общая защита от спойлеров для роботов сайта (Антон 28.11.2026: «одна из основных автоматизаций, должна быть превосходной»).
// Миссия, фильтр №2: ни одного спойлера на сайте, это важнее SEO и скорости. Поэтому правило одно:
// робот НИЧЕГО не выкладывает сам, если хоть один слой сомневается. Сомнение = Pull Request и кнопка Антону в Telegram.
// Слои (идут по порядку, любой может остановить):
//   1. словарь сюжета (умер, убит, предал, «оказывается», финал, камео, сцена после титров...);
//   2. запретные слова тайтла: spoiler_blocklist + имена героев из words.*.balanced (кроме тех, что входят в само название);
//   3. незнакомые имена: слово с большой буквы, которого нет в названии тайтла, странах, месяцах, платформах, брендах
//      и в «разрешённых» (их Антон уже одобрил, нажав «замержить», память в ветке intel-memory) → может быть персонаж;
//   4. кавычки, чужая азбука, слишком длинная заметка об утечке (пересказ утечки начинается с длины);
//   5. ИИ-судья (Gemini) читает всё, что увидит посетитель, и может только ЗАПРЕТИТЬ, никогда не разрешает сам.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');

// 1. Сюжет. Строгий список — для коротких заметок прогноза (там не бывает законных «ending» и «twist»).
export const PLOT_STRICT = /\b(dies|died|dying|death|deaths|dead|kill(s|ed|er|ers|ing)?|murder\w*|betray\w*|twists?|ending|endings|ends with|final boss|cameos?|resurrect\w*|sacrific\w*|traitor|pregnan\w*|post[- ]credits?|mid[- ]credits?|true identity|secret identity|turns out|is revealed|was revealed|reveals that|revealed that|revealed to be|reveals who|who wins|fate of|explained|spoils?|marries|married|survives?|villain)\b/i;
// Мягкий — для текстов страниц: «ending», «twist», «final chapter» там законны (это слова, которые человек мьютит),
// а утверждения о сюжете — нет.
export const PLOT_CLAIMS = /\b(dies|died|death of|killed|kills|murdered|betrays|betrayed|turns out|is revealed|was revealed|revealed to be|reveals that|true identity is|secret identity|resurrect\w*|sacrifices|pregnant|is the villain|is the traitor|survives|marries|comes back to life|returns from the dead)\b/i;
// Адрес статьи: посетитель видит только имя сайта, но ссылка ведёт туда — пересказ в адресе = не ссылаемся без Антона
export const PLOT_URL = /\b(dies|died|death|deaths|killed|kills|ending explained|endings explained|twist|twists|betray\w*|identity revealed|true identity|cameos?|post credits?|mid credits?|who dies|fate of)\b/i;
const GENERIC_OK = /\b(who dies|who died|who survives|ending explained|post[- ]credits? scene)\b/gi;   // это слова для мьюта, не сюжет

const MONTHS = 'january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec'.split(' ');
const WEEKDAYS = 'monday tuesday wednesday thursday friday saturday sunday mon tue wed thu fri sat sun'.split(' ');
// Платформы, сервисы, бренды, события, общие слова, которые пишут с большой буквы. Только то, что НЕ может быть героем.
const BRANDS = `pc playstation ps4 ps5 xbox series one switch nintendo steam epic games store game pass gog mac macos windows linux android ios mobile
netflix hbo max disney disney+ hulu prime video amazon apple tv tv+ crunchyroll hidive peacock paramount paramount+ premium mgm mgm+ starz showtime
fox abc nbc cbs amc bbc itv sky channel cw fx tbs tnt adult swim toonami tokyo mx tv tokyo nhk fuji abema u-next bilibili iqiyi
imax dolby cinema cinemas theaters theatres theater theatre 4dx screenx regal amc cineworld odeon
manga plus mangaplus shonen shōnen jump sunday magazine weekly monthly viz kodansha shueisha shogakukan square enix yen press
lego funko amiibo hasbro mattel bandai namco figuarts s.h.figuarts hot toys mcfarlane neca good smile nendoroid
comic-con sdcc nycc ccxp festival fest festa expo anime gamescom summer showcase direct awards tga state play e3 tokyo game show tgs pax
trailer teaser dlc early access beta demo edition deluxe ultimate standard collector's collectors remaster remastered remake port
season part episode episodes chapter chapters volume film movie series special premiere premieres world worldwide global international
english japanese dub dubbed sub subbed simulcast broadcast digital physical home streaming release released launch launches debut debuts
google youtube twitch kick reddit x twitter tiktok instagram threads bluesky discord facebook wikipedia
fortnite roblox minecraft eshop psn atlantic stan hotstar jiohotstar crave binge foxtel canal+ movistar globoplay viaplay
hindi tamil telugu spanish french german italian portuguese korean chinese mandarin cantonese polish russian ukrainian turkish arabic
q1 q2 q3 q4 h1 h2 ce bce`.split(/\s+/);
// крупные города и штаты, которые бывают местом премьеры/показа
const PLACES = `los angeles new york london paris tokyo berlin madrid rome milan seoul shanghai beijing sydney melbourne toronto
mexico city sao paulo são paulo rio de janeiro buenos aires mumbai osaka hollywood cannes venice toronto sundance jersey california texas
florida atlanta chicago las vegas san diego san francisco miami hong kong taipei singapore dubai warsaw kyiv amsterdam brussels
hawaii nevada georgia washington leicester square westwood vancouver montreal
inglewood burbank culver santa monica anaheim pasadena glendale brooklyn manhattan queens atlanta orlando toronto berlinale tiff`.split(/\s+/);
// страны на английском — из самого Node (Intl), чтобы не держать список руками
const COUNTRY = new Set();
{
  const dn = new Intl.DisplayNames(['en'], { type: 'region' });
  for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) {
    const c = String.fromCharCode(a, b);
    try { const n = dn.of(c); if (n && n !== c) for (const w of n.toLowerCase().split(/[^\p{L}]+/u)) if (w) COUNTRY.add(w); } catch { /* нет такого кода */ }
  }
  for (const w of 'czech czechia republic turkey people peoples ivory coast burma holland emirates arab kingdom states united states america usa uk britain england scotland wales korea south north europe european asia latin oceania nordics scandinavia middle east africa'.split(' ')) COUNTRY.add(w);
}
// Обычные английские слова (пакет word-list, ставится в workflow): Night, Valley, Studio — не персонажи.
// Нет словаря → строже (больше сомнений → больше вопросов Антону), а не мягче.
const DICT = (() => {
  for (const f of [process.env.WORDLIST, path.join(ROOT, 'node_modules', 'word-list', 'words.txt'), '/tmp/wl/node_modules/word-list/words.txt']) {
    try { if (f) return new Set(fs.readFileSync(f, 'utf8').split('\n')); } catch { /* дальше */ }
  }
  return new Set();
})();
export const hasDictionary = () => DICT.size > 0;
const BASE_ALLOW = new Set([...MONTHS, ...WEEKDAYS, ...BRANDS, ...PLACES, ...COUNTRY, 'and', 'the', 'of', 'in', 'on', 'for', 'to', 'a', 'an', 'at', 'by', 'with', 'via']);

export const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}+]+/gu, ' ').trim();
const has = (text, phrase) => { const p = norm(phrase); return p.length >= 3 && ` ${norm(text)} `.includes(` ${p} `); };

// Слова самого названия (все языки + варианты для мьюта из basic): их можно, это не персонажи
export function nameTokens(t) {
  const out = new Set();
  const add = (s) => { for (const w of norm(s).split(' ')) if (w) out.add(w); };
  for (const n of Object.values(t.names || {})) add(n);
  for (const w of Object.values(t.words || {})) for (const x of (w.basic || [])) add(x);
  add(t.slug || '');
  return out;
}

// Запретные слова тайтла: blocklist + имена героев (balanced) на всех языках, кроме кусков самого названия
export function forbiddenPhrases(t) {
  const names = Object.values(t.names || {}).map(norm);
  const inName = (p) => names.some((n) => ` ${n} `.includes(` ${norm(p)} `));
  const set = new Set();
  for (const w of (t.spoiler_blocklist || [])) set.add(String(w));
  for (const w of Object.values(t.words || {})) for (const x of (w.balanced || [])) set.add(String(x));
  return [...set].filter((p) => norm(p).length >= 3 && !inName(p));
}

// Слова с большой буквы, которых мы не знаем. skipFirst — первое слово предложения пишут с большой буквы всегда.
export function unknownNames(text, t, allow = new Set(), { skipFirst = true } = {}) {
  const nt = nameTokens(t);
  const out = [];
  const s = String(text || '').trim();
  for (const m of s.matchAll(/[\p{Lu}][\p{L}\p{M}\p{N}'’.+\-]*/gu)) {
    // первое слово предложения не пропускаем: «Mahito figure...» — имя героя тоже бывает первым. Обычные слова пройдут по словарю.
    if (skipFirst && (m.index === 0 || /[.!?:]\s+$/.test(s.slice(0, m.index))) && DICT.has(m[0].toLowerCase())) continue;
    const raw = m[0].replace(/['’]s$/, '').replace(/[.\-']+$/, '');
    if (!raw) continue;
    if (/^[\p{Lu}\p{N}+&\-]{2,5}$/u.test(raw)) continue;   // аббревиатуры: PC, PS5, IMAX, LEGO, HBO
    const parts = norm(raw).split(' ').filter(Boolean);
    if (parts.length && parts.every((w) => BASE_ALLOW.has(w) || DICT.has(w) || nt.has(w) || allow.has(w) || /^\d/.test(w) || w.length === 1)) continue;
    out.push(raw);
  }
  return [...new Set(out)];
}

// Проверка одной строки. kind: note | leak | place | platform | url | page | hidden (не показывается на сайте)
export function checkText(text, t, kind, allow = new Set()) {
  const s = String(text || '');
  if (!s.trim()) return [];
  const p = [];
  if (kind === 'url') {
    let u; try { u = new URL(s); } catch { return [{ code: 'url', why: 'ссылка не читается' }]; }
    if (u.protocol !== 'https:') p.push({ code: 'url', why: 'ссылка не https' });
    let slug = ' ' + norm(decodeURIComponent(u.pathname + ' ' + u.search)) + ' ';
    for (const w of nameTokens(t)) slug = slug.replaceAll(` ${w} `, ' ');   // «Only Murders in the Building» — слово из названия, не сюжет
    const m = slug.match(PLOT_URL);
    if (m) p.push({ code: 'plot', why: `адрес статьи похож на пересказ: «${m[0]}»` });
    return p;
  }
  const body = kind === 'page' ? s.replace(/<[^>]+>/g, ' ').replace(GENERIC_OK, ' ') : s;
  const rx = kind === 'page' ? PLOT_CLAIMS : PLOT_STRICT;
  const m = body.match(rx);
  if (m) p.push({ code: 'plot', why: `слово про сюжет «${m[0]}»` });
  for (const f of forbiddenPhrases(t)) if (has(body, f)) p.push({ code: 'name', why: `имя героя или запретное слово тайтла «${f}»` });
  if (kind === 'hidden') return p;   // заметка, которую сайт не показывает: только сюжет и имена героев
  const unk = unknownNames(body, t, allow, { skipFirst: kind !== 'place' && kind !== 'platform' });
  if (unk.length) p.push({ code: 'unknown', why: `незнакомое имя: ${unk.map((x) => `«${x}»`).join(', ')} (может быть персонаж)`, tokens: unk });
  if (kind !== 'page') {
    if (/["“”«»„]/.test(s)) p.push({ code: 'quote', why: 'кавычки в заметке (похоже на цитату из утечки)' });
    if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Cyrillic}\p{Script=Arabic}]/u.test(s)) p.push({ code: 'script', why: 'чужая азбука, не могу проверить' });
    if (kind === 'leak' && s.split(/\s+/).length > 12) p.push({ code: 'long', why: 'заметка об утечке длиннее 12 слов (риск пересказа)' });
    if (s.length > 140) p.push({ code: 'long', why: 'заметка длиннее 140 знаков' });
  }
  return p;
}

// ---------- ИИ-судья: только запрещает. Нет ответа → null (решает вызывающий: для утечек это «не выкладывать»).
const CFG = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'release-posts.json'), 'utf8')); } catch { return {}; } })();
export async function gemini(system, user, { json = true, temperature = 0, models = null, timeout = 90000, patient = true } = {}) {   // models: свой порядок моделей (бот Threads пишет более сильной)
  const GK = process.env.GEMINI_API_KEY;
  if (!GK) throw new Error('нет GEMINI_API_KEY');
  const errs = [];
  const chain = models?.length ? models : CFG.gemini_models || ['gemini-flash-lite-latest'];
  for (const m of chain) {
    const last = m === chain[chain.length - 1];
    for (let attempt = 0; attempt < (models?.length && last && patient ? 4 : 2); attempt++) try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: 'POST', signal: AbortSignal.timeout(timeout), headers: { 'x-goog-api-key': GK, 'content-type': 'application/json' },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: { temperature, ...(json ? { responseMimeType: 'application/json' } : {}) } }) });
      const j = await r.json();
      const out = (j.candidates?.[0]?.content?.parts || []).filter((x) => !x.thought).map((x) => x.text || '').join('').trim();   // без «мыслей» модели
      if (out) return out;
      errs.push(`${m}: ${j.error?.message || 'пусто'}`);
      if (models?.length && /quota|high demand|overload/i.test(j.error?.message || '')) { if (!last || !patient) break; await new Promise((s) => setTimeout(s, 20000)); continue; }   // есть запасная модель: не ждём; последняя: ждём минутный лимит
      if (!/overload|unavailable|rate|quota|resource|internal|deadline/i.test(j.error?.message || '')) break;
      await new Promise((s) => setTimeout(s, 8000));
    } catch (e) { errs.push(`${m}: ${e.message}`); if (models?.length) break; }
  }
  throw new Error(errs.join('; ').slice(0, 400));
}

const JUDGE = `You are the last safety check of a website that helps people AVOID spoilers. Zero spoilers is the top rule.
You get a title and short strings that visitors will read on its page. For each string decide: could it spoil the story for someone who has not seen/played/read it yet?
Spoiler = anything about plot, ending, twists, who dies/lives/returns, character fates, secret identities, villains, cameos, which characters appear in an unreleased work (including via leaked toys, posters, files), what a leak or trailer showed, specific scenes, boss names, chapter/episode contents.
NOT a spoiler: release dates, countries, platforms, prices, that a leak happened (without what it showed), embargo times, streaming services, season/episode numbers, the title's own name, real people (actors, studios, leakers).
When in doubt, mark it as a spoiler.
Return JSON {"items":[{"i":number,"spoiler":true|false,"why":"short reason"}]}`;

export async function aiJudge(t, strings) {
  if (!strings.length) return { items: [] };
  const user = `Title: ${t.names?.en || t.slug} (${t.media}). Release: ${t.release?.date || 'unknown'}.\nStrings:\n` + strings.map((s, i) => `${i}. ${s}`).join('\n');
  try {
    const r = JSON.parse(await gemini(JUDGE, user));
    const items = (r.items || []).filter((x) => Number.isInteger(x.i) && x.i >= 0 && x.i < strings.length);
    if (items.length < strings.length) return null;   // ответил не на всё — не верим
    return { items };
  } catch (e) { console.log(`ИИ-судья: ${e.message}`); return null; }
}

// Память разрешений и запретов (ветка intel-memory, не сайт)
export function loadJson(f, def) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return def; } }
export const MEM = {
  allow: path.join(ROOT, 'data', 'intel-allow.json'),         // { slug: [слова, которые Антон одобрил] , "*": [...] }
  block: path.join(ROOT, 'data', 'intel-blocklist.json'),     // { facts: { "slug|type|date|place": "дата причина" }, weekly: { slug: "day|platform" } }
  titles: path.join(ROOT, 'data', 'new-titles-memory.json'),  // { rejected: {key: date}, proposed: {key: date} }
};
export function allowFor(slug) {
  const a = loadJson(MEM.allow, {});
  return new Set([...(a['*'] || []), ...(a[slug] || [])].map((w) => norm(w)).flatMap((w) => w.split(' ')).filter(Boolean));
}
export const factKey = (slug, f) => `${slug}|${f.type}|${f.date || ''}|${norm(f.place || '')}`;
