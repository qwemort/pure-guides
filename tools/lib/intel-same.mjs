// Сравнение фактов разведки ПО СМЫСЛУ (01.12.2026, обещано Антону: «робот переформулирует старое — 40 тайтлов на проверку»).
// Один и тот же факт ИИ каждый день пишет по-разному: «PC via Steam» / «Steam» / «PC», «U.S.» / «United States»,
// выход в Индии то «ранний показ», то «выход», утечка то с датой, то без. Раньше это считалось новым фактом.
// Здесь: факт = (вид события, дата, места). Два факта — одно и то же, если вид из одной группы, дата та же
// (или у утечки/безымянного факта совпадает смысл заметки), а места не противоречат друг другу.
// Старый факт всегда остаётся как был (его текст Антон уже видел); новое слово про то же самое не пишется.

const N = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '');

// виды событий, которые на деле одно и то же «когда это можно увидеть»
const GROUP = {
  release_country: 'out', early_screening: 'out', world_premiere: 'out', platform_later: 'out',
  review_embargo: 'embargo', social_embargo: 'embargo',
  leak: 'leak', merch_leak: 'leak',
};
const group = (t) => GROUP[t] || t;

// места → набор канонических меток. «Весь мир» и пустое место = подходит к любому.
const PLACES = [
  [/\b(united states|u\.?\s?s\.?a?\.?|usa|north america|domestic)\b/, 'united states'],
  [/\b(united kingdom|u\.?\s?k\.?|britain|great britain|england)\b/, 'united kingdom'],
  [/\b(pc|steam|windows|epic games( store)?|gog)\b/, 'pc'],
  [/\b(ps ?5|ps ?4|playstation( 5| 4)?)\b/, 'playstation'],
  [/\bxbox\b/, 'xbox'],
  [/\b(nintendo )?switch( 2)?\b/, 'switch'],
  [/\b(netflix)\b/, 'netflix'], [/\b(hbo( max)?|max)\b/, 'hbo'], [/\b(disney\+?|disney plus)\b/, 'disney'],
  [/\b(prime video|amazon)\b/, 'prime'], [/\bcrunchyroll\b/, 'crunchyroll'], [/\bapple tv\+?\b/, 'apple'],
];
const WILD = /^(worldwide|global(ly)?|international(ly)?|all platforms|everywhere|theaters|theatres|cinemas)$/;
export function placeSet(p) {
  const s = N(p).replace(/[^\p{L}\p{N}+.|& ]+/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!s || WILD.test(s)) return new Set();
  const out = new Set();
  let rest = ` ${s} `;
  for (const [re, tag] of PLACES) { const g = new RegExp(re.source, 'g'); if (g.test(rest)) { out.add(tag); rest = rest.replace(g, ' '); } }
  // остаток (страны, города): каждый кусок через запятую/«and» — своя метка
  for (const part of rest.split(/,|\band\b|&|\/|\bvia\b|\bseries\b|\bx\|s\b|\bx\b|\bs\b/)) {
    const w = part.replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim();
    if (w.length >= 3 && !WILD.test(w)) out.add(w);
  }
  return out;
}
const placesFit = (a, b) => { const A = placeSet(a), B = placeSet(b); if (!A.size || !B.size) return true; for (const x of A) if (B.has(x)) return true; return false; };

// смысл заметки: слова длиннее 3 букв без служебных
const STOP = new Set(['with', 'from', 'that', 'this', 'will', 'have', 'been', 'into', 'online', 'reportedly', 'reported', 'date', 'release', 'releases', 'released', 'launch', 'launches', 'the', 'and', 'for']);
const words = (s) => new Set(N(s).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3 && !STOP.has(w)));
export function noteSim(a, b) {
  const A = words(a), B = words(b); if (!A.size || !B.size) return 0;
  let k = 0; for (const x of A) if (B.has(x)) k++;
  return k / Math.min(A.size, B.size);
}

// одно и то же событие?
export function sameFact(a, b) {
  if (group(a.type) !== group(b.type)) return false;
  if (a.date && b.date) {
    // одна и та же утечка, которую статьи датируют по-разному (GTA 6: «Xbox build leaked» 13.11, 20.11, 28.11) — одно событие
    if (group(a.type) === 'leak' && a.date !== b.date) return Math.abs(Date.parse(a.date) - Date.parse(b.date)) <= 30 * 864e5 && noteSim(a.note, b.note) >= 0.8;
    if (a.date !== b.date) return false;
    if (group(a.type) === 'leak') return noteSim(a.note, b.note) >= 0.5 || (!a.note || !b.note);
    return placesFit(a.place, b.place);
  }
  // хотя бы у одного нет даты: тогда решает смысл заметки (и тот же вид события)
  if (a.type !== b.type && group(a.type) !== 'leak') return false;
  return noteSim(a.note, b.note) >= 0.5 && placesFit(a.place, b.place);
}

const hosts = (f) => new Set((f.sources || []).map((s) => s.host));

// Склейка: старые факты остаются дословно; новый факт либо добавляет источник к старому
// (только пока у того меньше двух сайтов — дальше лишние ссылки ничего не меняют на странице), либо становится новым.
// Возвращает массив фактов без поля status (его считает вызывающий).
export function mergeFacts(oldFacts, newFacts) {
  const out = [];
  const add = (f, isOld) => {
    const g = out.find((x) => sameFact(x, f));
    if (!g) { out.push({ ...f, sources: [...new Map((f.sources || []).map((s) => [s.host, s])).values()] }); return; }
    // одно и то же внутри новых: оставляем более точное место, остальное — источники
    if (!isOld && !g._old && !placeSet(g.place).size && placeSet(f.place).size) { g.place = f.place; g.note = f.note; g.type = f.type; }
    if (!g.date && f.date && !g._old) g.date = f.date;
    if (g.date && f.date && f.date < g.date && group(g.type) === 'leak' && !g._old) g.date = f.date;   // у утечки остаётся самая ранняя дата
    const h = hosts(g);
    if (h.size >= 2) return;
    for (const s of (f.sources || [])) if (!h.has(s.host)) { g.sources.push(s); h.add(s.host); if (h.size >= 2) break; }
  };
  for (const f of oldFacts) add({ ...f, _old: true }, true);
  for (const f of newFacts) add(f, false);
  return out.map(({ _old, ...f }) => f);
}

// Угроза без «уровня на сегодня»: уровень сайт и так пересчитывает при каждой сборке (forecast.level_now).
export const threatSig = (th) => (th ? JSON.stringify([th.whispers_from, th.leaking_from, th.everyone_knows_from, th.all_clear, th.first_out]) : '');
