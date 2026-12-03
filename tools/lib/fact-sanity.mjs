// Правдивость фактов разведки (03.12.2026, Антон: «ультракачественно, от тебя зависит всё»).
// Проверки ловили противоречия, а не ложь. Здесь — три шаблона лжи, найденные на сайте 03.12:
//   1. Чужой продукт в тайтле: игра/фильм/live-action в аниме, саундтрек как выход GTA 6, главы манги как выход Boruto,
//      продление/съёмки/панели/бокс-сеты/дубляж/перевыпуск/предзагрузка как «выход».
//   2. Выдуманная точность: «выйдет в 2027» записано как 1 января 2027, «первый квартал» — как 31 марта.
//   3. Место не того вида: «другая платформа» с местом-страной, адрес сайта вместо места.
// Используют: tools/title-intel.mjs (чинит сам: убирает очевидное, стирает выдуманную дату, правит место),
// tools/intel-gate.mjs (держит сомнительное → Антону кнопки, по-русски), tools/fact-clean.mjs (разовая чистка),
// tools/fact-sanity-test.mjs (самопроверка). Решения: tidy() — что делать с фактом; judgeType() — ИИ-судья типа (только запрещает).

import fs from 'node:fs';
import path from 'node:path';

const MONTHS = 'january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec';
const RELEASE_LIKE = new Set(['release_country', 'world_premiere', 'early_screening', 'review_embargo', 'social_embargo']);
const PLATFORMS = ['Crunchyroll', 'Netflix', 'Prime Video', 'Amazon Prime Video', 'Disney+', 'Hulu', 'HBO Max', 'Max', 'Apple TV+', 'Apple TV', 'Paramount+',
  'Peacock', 'JioHotstar', 'Hotstar', 'HIDIVE', 'ADN', 'Bilibili', 'U-NEXT', 'Lemino', 'Sky Atlantic', 'NOW TV', 'FOX', 'Steam', 'PC', 'PlayStation 5', 'PS5',
  'Xbox Series X/S', 'Nintendo Switch 2', 'Nintendo Switch'];

// Чужой продукт / не то событие. why — по-русски (это видит Антон). media: для каких типов тайтла правило действует.
const OTHER = [
  { re: /\b(original )?soundtrack\b|\boriginal score\b|\bost\b|\bvinyl\b|\balbum\b/i, why: 'это саундтрек, а не выход самого тайтла' },
  { re: /\bchapters? \d+|\bmanga plus\b|\bshonen jump\b|\bviz media\b|\bmanga (volume|chapter)\b/i, why: 'это глава манги, а не выход аниме', media: ['anime', 'tv', 'movies'] },
  { re: /\bbox ?set\b|\bblu-?ray\b|\bdvd\b|\bphysical (media|release|edition)s?\b|\bsteelbook\b|\b4k uhd\b/i, why: 'это диск/бокс-сет, а не выход' },
  { re: /\brenew(al|ed|s)?\b|\b(production|filming|shooting) (has |reportedly )?(began|begins|started|kicked off|wrapped)|\bkicked off\b|\bcasting\b/i, why: 'это продление/съёмки, а не выход' },
  { re: /\bpanels?\b|\bjump festa\b|\bstage (event|show)\b|\bsuper stage\b|\bfirst-look photos?\b|\bphotos? (shown|revealed)\b/i, why: 'это панель/стенд на выставке, а не показ' },
  { re: /\b(video ?game|mmorpg|rpg|mobile game|console game)\b|\bgame (releas|launch)|\b(playstation|xbox|nintendo switch|steam)\b|\bkarma game\b/i, why: 'это игра, а не этот тайтл', media: ['anime', 'tv', 'movies'] },
  { re: /\blive-?action\b/i, why: 'это фильм/сериал с живыми актёрами, а не аниме', media: ['anime'] },
  { re: /\bre-?release\b|\breissue\b|\bremaster(ed)?\b|\bcomplete edition\b|\bdeluxe edition\b|\bexpansion\b|\bdlc\b|\b(black-and-white|monochrome|minus color) version\b|\b(switch 2|ps5|pc) edition\b/i, why: 'это переиздание/дополнение, а не первый выход', types: RELEASE_LIKE },
  { re: /\b(english |eng )?dub(bed)?\b/i, why: 'это дубляж, а не первый выход', types: RELEASE_LIKE },
  { re: /\bpre-?loads?\b|\bpre-?download\b/i, why: 'это предзагрузка, а не выход' },
];

// «дата выдумана из года/квартала»: день 1-й или последний в месяце, а в заметке нет числа дня
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export function fakePrecision(f) {
  const d = String(f.date || '');
  if (!/^\d{4}-\d\d-\d\d$/.test(d)) return null;
  const [y, m, day] = d.split('-').map(Number);
  if (day !== 1 && day !== lastDay(y, m)) return null;
  const note = String(f.note || '');
  if (/^release in /i.test(note)) return null;   // заметка, собранная из Wikidata: дата там точная
  const hasDay = new RegExp(`\\b(${MONTHS})\\.?\\s+\\d{1,2}(st|nd|rd|th)?\\b|\\b\\d{1,2}(st|nd|rd|th)?\\s+(of\\s+)?(${MONTHS})\\b|\\b\\d{4}-\\d\\d-\\d\\d\\b`, 'i').test(note);
  if (hasDay) return null;
  const vague = /\b(20\d\d)\b|\b(q[1-4]|first|second|1st|2nd) (quarter|half)\b|\b(h[12]|q[1-4])\b|\b(spring|summer|fall|autumn|winter|early|mid|late|next year|this year|window|between)\b/i.test(note)
    || new RegExp(`\\b(${MONTHS})\\b`, 'i').test(note);
  return vague ? 'дата выдумана из года/квартала/месяца: в заметке нет числа дня' : null;
}

const isUrl = (s) => /(^https?:\/\/)|(\.[a-z]{2,6}(\/|$))/i.test(String(s || '').trim());
let COUNTRIES = null;
function countries() {   // страны/города из data/places.json (их сайт переводит); бренды и платформы сюда не входят
  if (!COUNTRIES) {
    const j = JSON.parse(fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), '..', '..', 'data', 'places.json'), 'utf8'));
    COUNTRIES = new Set(Object.keys(j.places || {}).filter((p) => !(j.brands || []).includes(p) && !['PC', 'Windows', 'Online', 'Theaters'].includes(p)));
  }
  return COUNTRIES;
}

const platformIn = (note) => PLATFORMS.find((x) => new RegExp(`(^|[^\\w])${x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\w]|$)`, 'i').test(note || '')) || null;

/**
 * Что делать с фактом. Возвращает { drop: причина|null, fix: {поле: значение}, hold: [причины] }.
 * drop — очевидная ложь, робот убирает сам; fix — робот правит сам (стирает выдуманную дату, чинит место);
 * hold — сомнительно, решает Антон кнопкой.
 */
export function tidy(t, f) {
  const out = { drop: null, fix: {}, hold: [] };
  const text = `${f.note || ''} ${f.place || ''}`;
  const titleText = Object.values(t.names || {}).join(' ');
  const leakish = f.type === 'leak' || f.type === 'merch_leak';   // утечка через саундтрек/мерч/мангу — тоже спойлер для тайтла: не трогаем
  for (const r of leakish ? [] : OTHER) {
    if (r.media && !r.media.includes(t.media)) continue;
    if (r.types && !r.types.has(f.type)) continue;
    if (!r.re.test(text)) continue;
    if (r.re.test(titleText)) continue;   // слово есть в самом названии («… Game», «… Live Action») — не чужой продукт
    if (/переиздание/.test(r.why) && /\b(preview|footage|sneak peek|first look)\b/i.test(f.note || '') && f.type === 'early_screening') continue;   // превью нового фильма при перевыпуске старого — это показ
    out.drop = r.why; return out;
  }
  // дата из Wikidata больше чем через 300 дней после выхода — это переиздание/порт, а не выход тайтла (Metaphor: 2024 → 2026-11-12)
  const rel = t.release?.date;
  if (f.type === 'release_country' && /^release in /i.test(f.note || '') && /^\d{4}-\d\d-\d\d$/.test(rel || '') && /^\d{4}-\d\d-\d\d$/.test(f.date || '')
    && (Date.parse(f.date) - Date.parse(rel)) / 864e5 > 300) { out.drop = 'дата из Wikidata больше чем через 300 дней после выхода — это переиздание или порт'; return out; }
  const fp = fakePrecision(f);
  if (fp) out.fix.date = '';
  if (f.place && isUrl(f.place)) out.fix.place = '';
  // выход/премьера без места, а платформа названа в заметке («premiered on Netflix») — ставим платформу
  if (['release_country', 'world_premiere'].includes(f.type) && !String(f.place || '').trim()) {
    const p = platformIn(f.note);
    if (p) out.fix.place = p;
  }
  if (f.type === 'platform_later' && f.place && countries().has(f.place)) {
    const p = platformIn(f.note);
    if (p) out.fix.place = p;
    else out.hold.push(`«другая платформа», но место — страна «${f.place}», а платформы в заметке нет`);
  }
  // фильм в сериале/аниме без «фильм/movie» в названии — не роняем сами, спрашиваем
  if (['anime', 'tv'].includes(t.media) && RELEASE_LIKE.has(f.type) && /\b(film|movie)\b/i.test(f.note || '') && !/\b(film|movie|фильм|фільм)\b/i.test(titleText)) {
    out.hold.push('заметка про фильм, а тайтл — сериал/аниме: тот ли это продукт?');
  }
  return out;
}

/** Применить tidy к списку фактов. Возвращает { facts, log: [{f, what, why}] } — log по-русски для Telegram и журнала. */
export function tidyAll(t, facts) {
  const res = []; const log = [];
  for (const f of facts || []) {
    const r = tidy(t, f);
    if (r.drop) { log.push({ f, what: 'убран', why: r.drop }); continue; }
    const g = { ...f, ...r.fix };
    if ('date' in r.fix && f.date) log.push({ f, what: 'дата стёрта', why: fakePrecision(f) });
    if ('place' in r.fix && r.fix.place !== f.place) log.push({ f, what: r.fix.place ? `место → ${r.fix.place}` : 'место убрано', why: r.fix.place ? (f.place ? 'у «другой платформы» место — платформа из заметки' : 'места не было, платформа названа в заметке') : 'вместо места был адрес сайта' });
    res.push(g);
  }
  return { facts: res, log };
}

// ИИ-судья типа события (только запрещает; недоступен — решают правила выше).
const TYPE_EN = { world_premiere: 'world premiere', review_embargo: 'review embargo lift', social_embargo: 'social media reactions embargo lift',
  early_screening: 'early screening / early access before release', release_country: 'release of the title itself in a country or on a platform',
  platform_later: 'later release on another platform', leak: 'leak of content', merch_leak: 'leak through merchandise' };
const JUDGE_TYPE = `You check facts collected about ONE title (a game, film, TV series or anime). For each fact answer strictly:
same_work: true only if the fact is about this exact work in this exact medium (not a game/film/live-action/manga/novel/soundtrack/merch/box set/other season spin-off of the same franchise, unless the title itself is that).
type_ok: true only if the fact really is the stated event type (a renewal, production start, panel, trailer, dub, re-release, preload or box set is NOT a release or screening).
Return JSON {"items":[{"i":number,"same_work":bool,"type_ok":bool,"why":"short reason in Russian"}]}.`;
export async function judgeType(gemini, t, facts) {
  if (!facts.length) return { items: [] };
  const user = JSON.stringify({ title: t.names?.en || t.slug, medium: t.media, release: t.release?.date || null,
    facts: facts.map((f, i) => ({ i, type: TYPE_EN[f.type] || f.type, date: f.date || null, place: f.place || null, note: f.note || '' })) });
  try {
    const r = JSON.parse(await gemini(JUDGE_TYPE, user));
    return { items: Array.isArray(r.items) ? r.items : [] };
  } catch { return null; }
}
