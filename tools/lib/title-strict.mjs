// Строгая проверка нового тайтла (03.12.2026, план Е.4; Антон: «по одному, очень качественно, чтобы не возвращались»).
// Вызывает tools/new-titles.mjs после текста и слов, ДО того как тайтл попадёт Антону на кнопку. Ошибка → тайтл пропускается
// (причина по-русски в отчёте). Пройденные проверки — строкой «проверено: …» в сообщении Антону.
//   A. Вид: аниме-фильм не «фильм», короткометражка/документалка/концерт/спецвыпуск/сборник не берутся, вид и шаблон не спорят.
//   B. Статус: «ещё не вышел» / «идёт» ставится сразу при рождении тайтла (дата в будущем / AniList «выходит»).
//   C. Дубль: тот же AniList-тайтл или Wikidata уже в каталоге; похожее название другого вида — предупреждение Антону.
//   D. Слова для заглушки: в каждом слове есть кусок названия, нет сюжетных слов, не меньше 3, азбука своего языка.
//   E. Переводы: текст на своём языке (украинский ≠ русский), название тайтла в тексте есть, нет непереведённых английских кусков.
const Q = { animeFilm: 'Q20650540', animatedFilm: 'Q202866', japan: 'Q17', short: 'Q24862', documentary: 'Q93204', concert: 'Q1251417',
  tvSpecial: 'Q1261214', compilation: 'Q336144', musicVideo: 'Q193977', trailer: 'Q622550', anthologyFilm: 'Q336144', webSeries: 'Q526877' };
const BAD_KIND = { [Q.short]: 'короткометражка', [Q.documentary]: 'документальный фильм', [Q.concert]: 'концертный фильм', [Q.tvSpecial]: 'телеспецвыпуск',
  [Q.compilation]: 'сборник', [Q.musicVideo]: 'клип', [Q.trailer]: 'трейлер' };
const MEDIA_RU = { games: 'игра', movies: 'фильм', tv: 'сериал', anime: 'аниме' };
const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** A. Вид по классам Wikidata (P31) и стране (P495). Возвращает { media, film, error } — media может поменяться (аниме-фильм). */
export function kindOf(c, classes = [], countries = []) {
  for (const [q, what] of Object.entries(BAD_KIND)) if (classes.includes(q)) return { error: `это ${what}, а не ${MEDIA_RU[c.media] || c.media}` };
  if (c.media === 'movies' && (classes.includes(Q.animeFilm) || (classes.includes(Q.animatedFilm) && countries.includes(Q.japan)))) {
    return { media: 'anime', film: true, fixed: 'японский анимационный фильм — это аниме (шаблон «фильм»)' };
  }
  return { media: c.media, film: Boolean(c.film) };
}

/** B. Статус при рождении. */
export function runAtBirth(c, today) {
  if (c.date && c.date > today) return { state: 'upcoming', ended: null, source: c.src === 'anilist' ? 'anilist' : 'wikidata', checked: today };
  if (c.src === 'anilist' && !c.date) return { state: 'ongoing', ended: null, source: 'anilist', checked: today };   // AniList «выходит», начался недавно
  return null;
}

/** C. Дубли. catalog — тайтлы сайта; anilistIds — AniList id, уже привязанные к тайтлам (data/episodes.json). */
export function duplicates(c, t, catalog, anilistIds = new Set()) {
  const errors = [], warns = [];
  if (c.anilist && anilistIds.has(Number(c.anilist))) errors.push(`этот тайтл с AniList (#${c.anilist}) уже есть на сайте`);
  if (c.qid && catalog.some((x) => String(x.wikidata?.id || x.wikidata || '') === c.qid)) errors.push(`этот тайтл из Wikidata (${c.qid}) уже есть на сайте`);
  const w = new Set(norm(t.names?.en).split(' ').filter((x) => x.length >= 4));
  for (const x of catalog) {
    if (x.slug === t.slug) continue;
    const xw = norm(x.names?.en).split(' ').filter((y) => y.length >= 4);
    const common = xw.filter((y) => w.has(y));
    if (common.length && common.length >= Math.min(2, Math.min(w.size, xw.length))) {
      warns.push(`на сайте уже есть похожий «${x.names?.en}» (${MEDIA_RU[x.media] || x.media}): глянь по 👀, что это не он же`);
    }
  }
  return { errors, warns: warns.slice(0, 2) };
}

// D/E. Азбука языка
const SCRIPT = {
  uk: { must: /[іїєґ]/i, never: /[ыэъё]/i, name: 'украинский' },
  ru: { must: /[а-яё]/i, never: /[іїєґ]/i, name: 'русский' },
  pl: { must: /[a-ząćęłńóśźż]/i, never: /[а-яёіїєґ]/i, name: 'польский' },
  'pt-BR': { must: /[a-zãõçáéíóúâêô]/i, never: /[а-яёіїєґ]|[ąęłńśźż]/i, name: 'португальский' },
  en: { must: /[a-z]/i, never: /[а-яёіїєґ]/i, name: 'английский' },
};
const EN_GLUE = /\b(the|and|with|of|are|this|that|will|before|after|you|your)\b/gi;   // без «to» и «is»: «to» — частое польское слово
const PLOT = /\b(dies?|died|death|killed|kills|betray(s|ed)?|twist|reveal(s|ed)|ending explained|final(e)? explained|who is the|identity of|death of)\b|помира|убива|вмира|zabija|umiera|morre|mata/i;

export function languageProblems(lang, text, nameHere, nameEn) {
  const p = [];
  const s = String(text || '').replace(/<[^>]+>/g, ' ').replace(/\{D0?\}/g, ' ');
  const sc = SCRIPT[lang]; if (!sc) return p;
  const noNames = s.split(nameHere || '\u0000').join(' ').split(nameEn || '\u0000').join(' ');
  if (!sc.must.test(noNames)) p.push(`текст не на языке «${sc.name}»`);
  if (sc.never.test(noNames)) p.push(lang === 'uk' ? 'в украинском тексте русские буквы (ы, э, ъ, ё)' : lang === 'ru' ? 'в русском тексте украинские буквы (і, ї, є, ґ)' : `в тексте «${sc.name}» чужая азбука`);
  if (lang !== 'en') {
    const glue = (noNames.match(EN_GLUE) || []).length, words = noNames.split(/\s+/).filter(Boolean).length;
    if (words >= 12 && glue / words > 0.08) p.push('в переводе остались английские куски');
  }
  return p;
}

export function wordsProblems(lang, list, names) {
  const p = [];
  const parts = new Set(Object.values(names || {}).flatMap((n) => norm(n).split(' ')).filter((x) => x.length >= 2));
  if (!Array.isArray(list) || list.length < 3) p.push(`слов для заглушки меньше трёх (${(list || []).length})`);
  for (const w of list || []) {
    if (!norm(w).split(' ').some((x) => parts.has(x))) p.push(`слово «${w}» без названия тайтла — заглушит лишнее`);
    if (PLOT.test(w)) p.push(`слово «${w}» про сюжет`);
    const sc = SCRIPT[lang];
    if (sc?.never.test(w) && !Object.values(names || {}).some((n) => norm(n) === norm(w))) p.push(`слово «${w}» в чужой азбуке`);
  }
  return [...new Set(p)];
}

/** Полная проверка. Возвращает { errors: [ru], warns: [ru], passed: [ru кратко], media, film, run }. */
export function strictCheck({ c, t, catalog, anilistIds, classes, countries, today, langs }) {
  const errors = [], warns = [], passed = [];
  const k = kindOf(c, classes, countries);
  if (k.error) errors.push(`вид: ${k.error}`);
  else { passed.push(`вид: ${MEDIA_RU[k.media]}${k.film ? ' (фильм)' : ''}`); if (k.fixed) warns.push(`вид исправлен: ${k.fixed}`); }
  const media = k.media || c.media;
  if (media !== 'anime' && t.legacy?.tmpl === 'film') errors.push('вид: шаблон «аниме-фильм» у не-аниме');
  const run = runAtBirth(c, today);
  if (run) passed.push(`статус: ${run.state === 'upcoming' ? 'ещё не вышел' : 'идёт'}`);
  else if (['tv', 'anime'].includes(media)) warns.push('статус «идёт / не вышел» не определился — доктор данных доделает в воскресенье');
  const d = duplicates(c, t, catalog, anilistIds);
  errors.push(...d.errors); warns.push(...d.warns);
  if (!d.errors.length) passed.push('не дубль');
  let langOk = true, wordsOk = true;
  for (const l of langs) {
    const T = t.texts?.[l];
    if (!T) { errors.push(`нет текста «${l}»`); langOk = false; continue; }
    const all = [T.desc, T.lead, T.why_h, T.why].join(' ');
    for (const x of languageProblems(l, all, t.names?.[l], t.names?.en)) { errors.push(`${l}: ${x}`); langOk = false; }
    const bare = (x) => norm(String(x || '').replace(/\s*\([^)]*\)\s*/g, ' '));   // «Чёрный шар (фильм, 2026)» → «чёрный шар»
    const nm = bare(t.names?.[l]), ne = bare(t.names?.en), body = norm(`${T.desc} ${T.lead}`);
    if (!(body.includes(nm) || body.includes(ne))) { errors.push(`${l}: в описании нет названия тайтла`); langOk = false; }
    for (const x of wordsProblems(l, t.words?.[l]?.basic, t.names)) { errors.push(`${l}: ${x}`); wordsOk = false; }
  }
  if (langOk) passed.push(`${langs.length} языков`);
  if (wordsOk) passed.push('слова');
  return { errors: [...new Set(errors)], warns: [...new Set(warns)], passed, media, film: k.film, run };
}
