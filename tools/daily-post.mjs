// Ежедневный пост в укр. Threads (Антон 30.11.2026: «чтобы бот понял юмор и постил сам каждый день, на предельно ахуенном уровне»).
// Переделан 29.12.2026 (Антон: «максимально изучи третс и улучши бота который постит, анализировать надо»).
// Английский аккаунт получает перевод сам (threads-en.yml), если включена переменная THREADS_EN_PUBLISH.
//
// Как устроен день:
//   1. Очередь Антона (data/threads-manual.json) идёт первой. Нет её на сегодня — робот пишет сам.
//   2. Повод = форма × тема. Темы: свежая новость из RSS (lib/events.mjs), известные тайтлы (data/threads-brain.json), сцена после титров.
//      Формы: реакция, диалог, парадокс, выбор «або-або», самоирония, опрос, текст-спойлер, про расширение (редко).
//      Премьеры малоизвестных тайтлов и «на моїй сторінці слова» убраны: за месяц ни один такой пост не набрал 300.
//   3. ИИ пишет ~20 коротких вариантов → код отсекает (длина, повтор старого поста, реклама, числа, которых нет в фактах, спойлеры)
//      → ИИ-редактор выкидывает неживое, выдуманное и сюжет → ПРОГНОЗ просмотров на настоящих постах Антона выбирает лучший.
//   4. Время: окна из threads-brain.json по кругу, потом чаще лучшее (раньше всегда 17:07, самый слабый час).
//   5. Обучение: через 2 дня после выхода форма, тема, окно и формат получают вес; прогноз сверяется с фактом.
//
//   node tools/daily-post.mjs draft [--regen] [--dry]   сочинить пост на сегодня (queue/daily-<дата>.json); --dry ничего не пишет в queue и data
//   node tools/daily-post.mjs announce                   текст и кнопки для Telegram (out/tg.txt, out/tg-buttons.json)
//   node tools/daily-post.mjs learn                      пересчитать веса по просмотрам
//   node tools/daily-post.mjs week                       недельный отчёт для Telegram (out/daily-week.txt)
import fs from 'node:fs';
import path from 'node:path';
import { checkText, forbiddenPhrases, gemini, loadJson, norm, PLOT_STRICT } from './lib/spoiler-guard.mjs';
import { median, viewsOf, oneLine, isOurTopic, lenientJson, tooSimilar, lenBucket, effects, rankCorr, warsawISO, warsawHM, pickSlot, forecast, hidden, pollOk, episodeFact } from './lib/brain.mjs';
import { freshEvents, loudness } from './lib/events.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const Q = path.join(ROOT, 'queue');
const OUT = path.join(ROOT, 'out');
fs.mkdirSync(OUT, { recursive: true });
const MODE = process.argv[2] || 'draft';
const REGEN = process.argv.includes('--regen');
const DRY = process.argv.includes('--dry');
const TODAY = process.env.POST_DATE || new Date().toISOString().slice(0, 10);
const DAYN = (s) => Math.round(Date.parse(s + 'T00:00:00Z') / 864e5);
const days = (s) => DAYN(s) - DAYN(TODAY);
const CFG = loadJson(path.join(ROOT, 'data', 'post-config.json'), {});
const B = loadJson(path.join(ROOT, 'data', 'threads-brain.json'), {}); B.slots ||= ['12:30', '15:00', '19:30']; B.famous ||= {}; B.topics ||= {}; B.rare ||= {};
export const approveMode = () => !CFG.approve_until || TODAY <= CFG.approve_until;
const LEARNF = path.join(ROOT, 'data', 'post-learn.json');
const L = loadJson(LEARNF, {}); L.posts ||= []; L.rejected ||= []; L.brain ||= {};
const saveL = () => { if (!DRY) fs.writeFileSync(LEARNF, JSON.stringify(L, null, 1) + '\n'); };
const STATS = loadJson(path.join(ROOT, 'data', 'threads-stats.json'), { posts: {} });
const VOICE = (() => { try { return fs.readFileSync(path.join(ROOT, 'data', 'post-voice.md'), 'utf8'); } catch { return ''; } })();
const log = [];
const say = (s) => { console.log(s); log.push(s); };
const title = (slug) => loadJson(path.join(ROOT, 'data', 'titles', `${slug}.json`), null);
const MEDIA = { games: 'гра', movies: 'фільм', tv: 'серіал', anime: 'аніме' };
const WD = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const ask = (models) => async (sys, user, o = {}) => { const t0 = Date.now(); try { return await gemini(sys, user, { timeout: 45000, ...o, models }); } finally { console.log(`    ИИ: ${((Date.now() - t0) / 1000).toFixed(0)} с`); } };
const writer = ask(B.models_write), judge = ask(B.models_judge), guess = ask(B.models_forecast);

// ---------- формы поста. prio — стартовый вес по разбору 171 поста, дальше его правит обучение
const FORMS = {
  event: { prio: 0.55, task: 'жива реакція на свіжу новину, ніби щойно побачив її в стрічці. спочатку сам факт кількома словами, потім несподіваний висновок або питання. якщо чіпляється до спойлерів чи до очікування гри/серіалу, добре, але не силуй' },
  paradox: { prio: 0.35, task: 'парадокс: дві правди поруч, від яких смішно. як «найбільший спойлер серіалу вийшов у 1997 році, і все одно хтось напише БЕЗ СПОЙЛЕРІВ»' },
  choice: { prio: 0.3, task: 'питання, на яке відповідають одним словом: вибір із двох або «хто за що». у питанні вже є смішний образ. не питай, який спойлер болить: це вже набридло' },
  selfirony: { prio: 0.3, task: 'самоіронія: я зробив розширення від спойлерів, а сам... або пк гравець, який чекає роками. без вигаданих подій «вчора зі мною сталося»' },
  dialog: { prio: 0.25, task: 'міні-діалог із другом, який уже подивився і «нічого не каже». 3-4 дуже короткі строки, останній рядок добиває' },
  hidden: { prio: 0.3, task: 'жарт із прихованим текстом: у threads частину тексту можна сховати, і людина тисне, щоб побачити. візьми сховане у подвійні вертикальні риски ||ось так||. під схованим НЕ спойлер, а смішна очевидність чи облом. видима частина обіцяє спойлер' },
  poll: { prio: 0.2, task: 'опитування: коротке питання і 3-4 варіанти відповіді, кожен до 24 знаків, останній варіант смішний. варіанти поверни окремо в полі poll' },
  observation: { prio: 0.1, task: 'коротке спостереження, яке кожен бачив у стрічці чи коментах. конкретний образ, а не «люди спойлерять»' },
  credits: { prio: 0.3 },
  ext: { prio: 0.25, task: 'про моє розширення через жарт, як у найкращому пості («поставив розширення, яке прибирає спойлери. норм гта 6?»): наслідок, який смішний, а не перелік можливостей. слово «розширення» має бути' },
};
const FORM_RU = { event: 'реакция на новость', paradox: 'парадокс', choice: 'выбор из двух', selfirony: 'самоирония', dialog: 'диалог с другом', hidden: 'скрытый текст', poll: 'опрос', observation: 'наблюдение', credits: 'сцена после титров', ext: 'про расширение',
  manual: 'из очереди', release_soon: 'премьера скоро', danger_now: 'опасно сейчас', weekly_today: 'новая серия', question: 'вопрос людям', relatable: 'жиза', product: 'про расширение' };

// ---------- посты «нашей темы» с просмотрами: на них учимся и по ним прогнозируем
const corpus = () => {
  const byId = Object.fromEntries(L.posts.filter((p) => p.threads_id).map((p) => [p.threads_id, p]));
  return Object.entries(STATS.posts).filter(([, p]) => isOurTopic(p.text) && viewsOf(p) > 0 && Date.now() - Date.parse(p.ts) > 1.5 * 864e5)
    .map(([id, p]) => ({ id, text: p.text, views: viewsOf(p), ts: p.ts, people: p.people, len: lenBucket(p.text), form: byId[id]?.kind, slot: byId[id]?.slot, slug: byId[id]?.slug, fmt: byId[id]?.fmt, forecast: byId[id]?.forecast }));
};
function learn() {
  const C = corpus();
  const recent = C.filter((x) => Date.now() - Date.parse(x.ts) < 45 * 864e5);
  const base = median((recent.length >= 15 ? recent : C).map((x) => x.views)) || 100;
  for (const p of L.posts) { const s = STATS.posts[p.threads_id]; if (s && days(p.date) <= -2) p.views = viewsOf(s); }
  const f = C.filter((x) => x.forecast);
  L.brain = { updated: TODAY, n: C.length, median: base, form: effects(C, 'form', base), slot: effects(C, 'slot', base, 3), slug: effects(C, 'slug', base), fmt: effects(C, 'fmt', base), len: effects(C, 'len', base),
    forecast: { n: f.length, corr: f.length >= 8 ? +rankCorr(f.map((x) => x.forecast), f.map((x) => x.views)).toFixed(2) : null } };
  delete L.weights; L.median = base;
  saveL();
  say(`обучение: ${C.length} постов нашей темы, обычный пост ${base} просмотров`);
}

// ---------- темы: известные тайтлы и правда о них на сегодня
function subjects() {
  const S = [], EPS = loadJson(path.join(ROOT, 'data', 'episodes.json'), {}).titles || {};
  for (const [slug, f] of Object.entries(B.famous)) {
    const t = title(slug); if (!t) continue;
    const d = t.release?.date && t.release.status === 'confirmed' ? days(t.release.date) : null;
    const w = t.intel?.weekly;
    const run = ['tv', 'anime'].includes(t.media) ? episodeFact(EPS[slug], TODAY) : null;   // 29.12: точное расписание главнее «каждое воскресенье»
    const ep = !run && !(EPS[slug]?.eps?.length) && w && w.official_day === WD[new Date(TODAY).getUTCDay()] && !(w.break_until && days(w.break_until) > 0) && (d === null || d <= 0) && t.media !== 'games';
    const facts = [`«${f.say}» (${MEDIA[t.media]})`]; let heat = 0;
    if (d !== null && d > 0 && d <= 30) { facts.push(d === 1 ? 'виходить завтра' : `виходить через ${d} дн., ${t.release.date.slice(8)}.${t.release.date.slice(5, 7)}`); heat = d <= 7 ? 1 : 0.6; }
    else if (d === 0) { facts.push('виходить сьогодні'); heat = 1.1; }
    else if (d !== null && d < 0 && d >= -45) { facts.push(`вже вийшов ${-d} дн. тому (${t.release.date.slice(8)}.${t.release.date.slice(5, 7)}), багато хто ще не дивився, спойлери всюди`); heat = d >= -21 ? 0.9 : 0.6; }
    if (run) { facts.push(run.text); heat = Math.max(heat, 0.6) + (run.fresh ? 0.3 : 0); }
    if (ep) { facts.push(`${t.media === 'anime' ? 'сьогодні новий випуск' : 'сьогодні нова серія'}`); heat += 0.2; }
    if (f.forever) { facts.push(f.forever); heat = Math.max(heat, 0.35); }
    if (heat) S.push({ slug, t, say: f.say, topic: f.topic || B.topics[t.media]?.uk, facts: facts.join('; '), heat, d });
  }
  return S.sort((a, b) => b.heat - a.heat);
}

// ---------- свежие новости: код убирает сюжет и чужую беду, ИИ-редактор берёт те, на которые хочется отреагировать
const BAD_NEWS = /\b(lawsuit|sued?|arrest\w*|assault\w*|abus\w*|harass\w*|war|shooting|shot|cancer|obituary|rip|passed away|suicide|layoffs?|trump|election|israel|gaza|russia\w*|nsfw|porn|deals?|discount|best .* (games|movies|shows)|review|guide|walkthrough|how to|where to|recap|merry christmas|podcast|quiz|wordle|connections hints?)\b|росі|війн|обстріл|загин|помер|суд |знижк/i;
async function events() {
  if (process.env.NO_EVENTS) return [];
  const all = await freshEvents({ hours: 60, log: (s) => console.log(`  новости ${s}`) });
  const usedLinks = new Set(L.posts.slice(-40).map((p) => p.key));
  const ok = all.filter((e) => !PLOT_STRICT.test(`${e.title} ${e.desc}`) && !BAD_NEWS.test(e.title) && !usedLinks.has(`event:${e.link}`)).slice(0, 220);
  if (!ok.length) return [];
  for (const e of ok) e.loud = loudness(e, all);
  ok.sort((a, b) => b.loud - a.loud || b.ts - a.ts);
  const list = ok.slice(0, 120);
  const sys = `Ти редактор живого українського акаунта в Threads про кіно, серіали, ігри, аніме і спойлери. Аудиторія: звичайні українці 18-30, які не читають англомовні новини.
З переліку новин обери 3-4, на які людина в стрічці зупиниться і захоче відповісти одним рядком: абсурдна цифра, дивний вчинок, довгоочікувана дата або перенос, ціна, рекорд. Тайтл має бути відомий усім (гта, месники, гаррі поттер, марвел, нетфлікс, плейстейшн, великі аніме) або сама подія смішна без контексту.
НЕ бери: сюжет, персонажів, хто кого грає в якій сцені, рецензії, гайди, чужу біду, політику, скандали навколо людей, чутки, вузькі новини для фанатів.
Поверни JSON {"items":[{"i":номер,"fact":"факт українською одним коротким реченням, тільки те, що прямо є в новині","media":"games|movies|tv|anime","hook":"чому зупиняться, 5 слів"}]}. Якщо гідних немає, {"items":[]}.`;
  try {
    const j = lenientJson(await judge(sys, list.map((e, i) => `${i}. [${e.src}${e.loud > 1 ? `, ще ${e.loud - 1} видань` : ''}] ${e.title}. ${e.desc.slice(0, 180)}`).join('\n')));
    const out = (j?.items || []).filter((x) => list[x.i] && x.fact).slice(0, 4).map((x) => ({ ...list[x.i], fact: oneLine(x.fact), media: x.media, hook: x.hook }));
    for (const e of out) say(`новость: ${e.fact} [${e.src}, изданий ${e.loud}]`);
    if (!out.length) say(j ? 'новостей, на которые хочется ответить, сегодня нет' : 'новости: ответ редактора не читается');
    return out;
  } catch (e) { say(`новости: редактор не ответил (${e.message.slice(0, 100)})`); return []; }
}

// ---------- что сегодня пробуем: форма × тема, 5 разных идей
async function ideas() {
  const S = subjects(); const EV = await events(); const W = L.brain || {}; const I = [];
  const last = (fn) => { const p = [...L.posts].reverse().find(fn); return p ? -days(p.date) : 99; };
  const rareOk = (k) => last((p) => (p.kind === k) || (k === 'ext' && p.kind === 'product') || (['poll', 'hidden'].includes(k) && p.fmt === k)) >= (B.rare[k] || 0);
  const pen = (form, slug) => (last((p) => p.kind === form) <= 1 ? 0.5 : last((p) => p.kind === form) <= 3 ? 0.2 : 0) + (slug ? (last((p) => p.slug === slug) <= 1 ? 0.4 : last((p) => p.slug === slug) <= 3 ? 0.15 : 0) : 0);
  const score = (form, s) => FORMS[form].prio + (W.form?.[form]?.w || 0) + (s ? s.heat * 0.4 + (W.slug?.[s.slug]?.w || 0) * 0.5 : 0) - pen(form, s?.slug) + Math.random() * 0.25;
  EV.forEach((e, i) => I.push({ form: 'event', key: `event:${e.link}`, topic: B.topics[e.media]?.uk || B.topics.any?.uk, media: e.media, source: `${e.title}. ${e.desc}`, facts: e.fact, task: FORMS.event.task, s: FORMS.event.prio + (W.form?.event?.w || 0) + Math.min(0.3, (e.loud - 1) * 0.1) - i * 0.08 - pen('event') }));
  for (const s of S) {
    for (const form of ['paradox', 'choice', 'selfirony', 'dialog', 'observation', 'hidden', 'poll', 'ext']) {
      if (!rareOk(form)) continue;
      I.push({ form, subj: s, slug: s.slug, t: s.t, key: `${form}:${s.slug}:${TODAY}`, topic: s.topic, media: s.t.media, facts: s.facts + (form === 'ext' ? '; розширення безкоштовне, я сам його зробив, розмиває спойлери на ютубі, реддіті і в Х' : ''), task: FORMS[form].task, s: score(form, s) });
    }
    const c = s.t.intel?.credits;
    if (c && c.status === 'confirmed' && s.d !== null && s.d <= 0 && s.d >= -30 && rareOk('credits') && !L.posts.some((p) => p.key === `credits:${s.slug}`)) {
      const ans = (c.mid || 0) + (c.post || 0) > 0 ? `посеред титрів сцен: ${c.mid ?? 0}, після всіх титрів: ${c.post ?? 0}` : 'сцен після титрів немає, можна вставати і йти';
      I.push({ form: 'credits', subj: s, slug: s.slug, t: s.t, key: `credits:${s.slug}`, topic: s.topic, media: s.t.media, facts: `${s.facts}; ${ans}`, s: score('credits', s),
        task: 'чи сидіти до кінця титрів: дай пряму відповідь у першій строці, без жодної підказки, що в сцені, і сухий жарт у другій. ти сам фільм НЕ дивився' });
    }
  }
  I.sort((a, b) => (b.form === 'event') - (a.form === 'event') || b.s - a.s);   // свежая новость пробуется всегда: реакция на событие у нас самая сильная форма
  const out = [], forms = {}, slugs = {};
  for (const x of I) {
    if ((forms[x.form] || 0) >= (x.form === 'event' ? 2 : 1) || (x.slug && (slugs[x.slug] || 0) >= 2)) continue;
    out.push(x); forms[x.form] = (forms[x.form] || 0) + 1; if (x.slug) slugs[x.slug] = (slugs[x.slug] || 0) + 1;
    if (out.length === 6) break;
  }
  return out;
}

// ---------- проверка кодом
const SAYS = Object.values(B.famous).map((f) => f.say);
const nums = (s) => { let x = oneLine(s).toLowerCase(); for (const n of [...SAYS, 'ps5', 'ps4']) x = x.replaceAll(n, ' '); return [...x.matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => m[0]); };
let FAMOUS_T = null;
function check(v, h, past) {
  const { text } = hidden(v.text); const low = text.toLowerCase(); const flat = oneLine(text);
  const max = h.form === 'dialog' || h.form === 'event' ? 170 : 140;
  if (!/[а-яіїєґ]/i.test(text) || /[ыэъё]/i.test(text)) return 'не українською';
  if (/[—–]/.test(text) || / - /.test(text)) return 'тире';
  if (/#|https?:|www\.|\.com\b/.test(text)) return 'хештег або посилання';
  if ((text.match(/\p{Extended_Pictographic}/gu) || []).length > 1) return 'більше одного емодзі';
  if (text.split('\n').filter(Boolean).length > (h.form === 'dialog' ? 5 : 4)) return 'забагато строк';
  if (flat.length > max) return `задовго (${flat.length} > ${max})`;
  if (flat.length < 12) return 'закоротко';
  if (/(^|\n)друзі(?!\p{L})|погнали|не просто .* а |давайте разом|уявіть собі|ніхто:|^пов:/u.test(low)) return 'штамп';
  if (/список слів|тайтл|пресет|мьют|фільтр|заглуш|контент/.test(low)) return 'технічні слова';
  if (/тг канал|тг-канал|телеграм|моїй сторінц|на сайті|посилання|в коментар[іі] лінк|підпис(уй|ат|ка)/.test(low)) return 'реклама в тексті';
  if (/(?<!\p{L})(бля\p{L}*|йопт|жесть|скуф\p{L}*|пізд\p{L}*|хуй\p{L}*)(?!\p{L})/u.test(low)) return 'російський сленг або мат';
  if (h.form !== 'ext' && h.form !== 'selfirony' && /розширен/.test(low)) return 'розширення не до місця';
  if (h.form === 'ext' && !/розширен/.test(low)) return 'пост про розширення без розширення';
  if (h.form === 'credits' && !/титр/.test(low)) return 'не про титри';
  if (/(я (вже |вчора |сьогодні )?(подивив|дивив|сходив|пройшов|дограв)|(вже |давно )?знаю (весь |увесь )?(сюжет|фінал)|знає весь сюжет|був у кіно|перевірив за вас|мій (кіт|брат|батько)|моя (мама|дівчина|сестра))/.test(low)) return 'вигаданий факт про себе';
  const src = new Set(nums(`${h.facts} ${h.source || ''}`).flatMap((n) => [n, ...n.split(/[.,]/), n.length === 4 ? n.slice(2) : n])); const extra = nums(text).filter((n) => !src.has(n) && !src.has(n.replace(',', '.')) && +n > 3);
  if (extra.length) return `числа немає у фактах: ${extra.join(', ')}`;
  const yrs = low.match(/(?<!\p{L})(два|три|чотири|п['’ʼ]ять|шість|сім|вісім|дев['’ʼ]ять|десять|двадцять|тридцять)(?!\p{L})[^\n]{0,12}(?:рок|серпн|годин)/u);
  if (yrs && !h.facts.toLowerCase().includes(yrs[1])) return `вигадана цифра словами: «${yrs[0]}»`;
  if (h.form === 'hidden' && (!/\|\|[^|]+\|\|/.test(v.text) || v.text.split('||').length !== 3)) return 'схована частина має бути одна';
  if (h.form === 'hidden' && /\p{Extended_Pictographic}/u.test(v.text)) return 'емодзі поруч зі схованим';   // Threads не пишет, как считает место: эмодзи может его сдвинуть
  if (h.form !== 'hidden' && /\|\|/.test(v.text)) return 'зайві риски';
  if (h.form === 'poll' && !pollOk(v.poll)) return 'варіанти опитування не підходять';
  const all = `${text}\n${(v.poll || []).join('\n')}`;
  if (PLOT_UA.test(all)) return `схоже на сюжет: «${all.match(PLOT_UA)[0]}»`;
  FAMOUS_T ||= Object.keys(B.famous).map(title).filter(Boolean);
  for (const t of h.t ? [h.t, ...FAMOUS_T.filter((x) => x.slug !== h.t.slug)] : FAMOUS_T) {
    for (const f of forbiddenPhrases(t)) if (` ${norm(all)} `.includes(` ${norm(f)} `)) return `заборонене слово «${f}»`;
  }
  if (h.t) for (const p of checkText(all, h.t, 'page')) if (p.code !== 'unknown') return `спойлер-ризик: ${p.why}`;
  const same = tooSimilar(text, past);
  if (same) return `вже було схоже: «${same.slice(0, 50)}»`;
  return '';
}
// кто умер, кто предал, кто оказался: даже выдуманное звучит как спойлер. «хтось помер» без имени — жарт, это можно
const PLOT_UA = /(?<!(?:хтось|хто|ніхто|всі|він|шо|що) )(?<!\p{L})(помер(?:ла|ли)?|загину\p{L}+|вбив\p{L}*|вбил\p{L}*|зрадив\p{L}*|зрадил\p{L}*|воскрес\p{L}*|вагітн\p{L}*|одружи\p{L}*)(?!\p{L})|(?:виявився|виявилась|виявиться|виявилося) [^\n]{0,20}(?:лиході|батьк|брат|злоді|зрадник)/iu;
const clean = (s) => { s = String(s || '').replace(/\\n/g, '\n').replace(/^["'«»\s]+(?=[^«»]*$)|["'\s]+$/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/(?<![.])\.$/, '').trim(); return s.charAt(0).toLowerCase() + s.slice(1); };

// ---------- сочинение
const RULES = `Правила (порушення = в смітник):
все з маленької літери; до 90 знаків ідеально, 140 максимум; 1-3 короткі строки; крапки в кінці немає; емодзі нуль або одне; без хештегів, посилань, тире, списків;
назви так, як кажуть у стрічці, з маленької: «гта 6», «месники», «гаррі поттер»;
розмовне «шо», «та ну», «капець» можна, але одне на пост; російських слів і сленгу не треба;
НІЧОГО про сюжет, персонажів, акторів у ролях, хто помер чи переміг, навіть вигаданого жартома;
не вигадуй фактів: числа, дати, події тільки з рядка «факти». про себе правда лише одна: українець, сам зробив безкоштовне розширення від спойлерів, фільмів цих ще не бачив;
не рекламуй, не давай порад, не пояснюй жарт; не пиши «на моїй сторінці», «в тг каналі».`;
async function write(h, ex, avoid) {
  const sys = `Ти пишеш пости в Threads від імені Антона. Він українець, сухий гумор, пише як у чат другу, а не як смм.
Його пости, які злетіли (перегляди):
${ex.top.map((x) => `[${x.views}] ${x.text}`).join('\n---\n')}

Не злетіли (так не треба):
${ex.bottom.map((x) => `[${x.views}] ${oneLine(x.text)}`).join('\n')}
${VOICE ? `\nНотатки про голос:\n${VOICE}\n` : ''}
${RULES}
Чому злітає: конкретний відомий фільм чи гра, несподіваний поворот в останніх словах, хочеться відповісти одним рядком. Перша ідея завжди банальна: відкинь її і бери третю.
Поверни JSON {"variants":[{"text":"..."${h.form === 'poll' ? ',"poll":["...","...","..."]' : ''}}]} рівно 5 різних варіантів, різні заходи, а не перефразування одного.`;
  const user = `Форма: ${h.task}\nФакти (тільки ці): ${h.facts}${h.source ? `\nТекст новини (англійською, для розуміння): ${h.source.slice(0, 400)}` : ''}${avoid.length ? `\nНе повторюй, це вже було:\n${avoid.map((x) => `- ${x}`).join('\n')}` : ''}`;
  const j = lenientJson(await writer(sys, user, { temperature: 1.1 }));
  return (j?.variants || []).map((v) => (typeof v === 'string' ? { text: v } : v)).filter((v) => v?.text).map((v) => ({ text: clean(v.text), ...(h.form === 'poll' && Array.isArray(v.poll) ? { poll: v.poll.map((x) => oneLine(x).toLowerCase()) } : {}) })).slice(0, 6);
}
const EDITOR = `Ти прискіпливий редактор українського акаунта в Threads. Для кожного варіанта поверни:
alive 1-10 (жива людина в чаті = 10; ШІ, смм, гумор із рекламного щита = 1), clear 1-10 (зрозуміло тому, хто бачить автора вперше),
bad: "" або одна причина з цих: "вигадка" (є твердження, якого немає у фактах, або автор каже, що дивився, грав, читав, знає сюжет, чи розповідає вигадану історію зі свого життя; легка самоіронія про власне розширення дозволена), "сюжет" (є будь-яка подробиця сюжету, персонаж чи доля героя, навіть вигадана), "мова" (русизм, калька або помилка), "образа" (жарт з конкретної людини чи групи), "незв'язно" (жарт не складається).
Будь чесним: слабких більше, ніж сильних. Поверни JSON {"scores":[{"i":0,"alive":n,"clear":n,"bad":""}]} для кожного.`;

// Судья спойлеров для шуток. Общий судья сайта резал «фінал дюни: будуть титри і в залі ввімкнуть світло», хотя о сюжете там ничего.
// Сомневается или молчит = не публикуем (как и везде: ни одного спойлера важнее одного поста).
const SPOIL = `Ти останній захист від спойлерів. Чи дізнається людина, яка ще НЕ дивилась чи не грала, хоч щось про події, персонажів, місця, конфлікт або фінал саме цього фільму, серіалу чи гри (навіть якщо це вигадка чи натяк)?
НЕ спойлер: жарт про самих глядачів, коментарі, ютуб, похід у кіно, титри, світло в залі, попкорн, дату виходу, касові збори; загальновідоме з назви чи обкладинки (хлопець зі шрамом у гаррі поттері).
Спойлер: будь-яке твердження, що відбувається в історії, хто там є, хто живий, чим закінчилось.
Оцінюй ТІЛЬКИ текст посту, а не довідку. Поверни JSON {"spoiler":true|false,"why":"коротко"}.`;
async function spoils(v) {
  try { const j = lenientJson(await judge(SPOIL, `${v.h.t ? `Тайтл: ${v.h.t.names?.en}` : `Довідка, про що новина: ${v.h.facts}`}\nПост: ${v.text}\n${(v.poll || []).join(' | ')}`)); return j && j.spoiler === false ? '' : j?.why || 'не відповів'; } catch (e) { return `не відповів: ${e.message.slice(0, 80)}`; }
}

// ---------- готовые посты Антона (03.12: «по одному посту в тредс»): идут первыми, по одному в день, from/until — в какие дни можно
function manualToday() {
  if (REGEN) return null;
  const M = loadJson(path.join(ROOT, 'data', 'threads-manual.json'), { posts: [] });
  const used = new Set(L.posts.map((p) => p.key));
  const rej = (t) => L.rejected.some((r) => r.slice(0, 60) === oneLine(t).slice(0, 60));
  const byDate = [...(M.posts || [])].sort((a, b) => (a.until || '9999').localeCompare(b.until || '9999'));   // сначала то, что раньше протухнет (новорічний жарт завтра вже не жарт)
  for (const m of byDate) {
    const key = `manual:${m.id}`;
    if (!m.id || !m.text || used.has(key) || rej(hidden(m.text).text) || (m.until && TODAY > m.until) || (m.from && TODAY < m.from) || (m.needs_image && !m.image)) continue;
    if (m.poll && !pollOk(m.poll)) { say(`очередь ${m.id}: опрос не по правилам Threads, выйдет без вариантов`); delete m.poll; }
    return { text: m.text, kind: 'manual', key, mention: true, channel: true, channel_text: m.comment || M.comment || '', slug: m.slug || null, topic: m.topic || B.famous[m.slug]?.topic || B.topics.any?.uk, topic_en: m.topic_en || B.famous[m.slug]?.topic_en || B.topics.any?.en, poll: m.poll, image: m.image, at: m.at };
  }
  return null;
}

function save(p) {
  const h = hidden(p.text);
  // вышедшие, но ещё не посчитанные посты тоже занимают окно, иначе первые дни всё уйдёт в одно время
  const seen = Object.fromEntries(B.slots.map((x) => [x, { w: L.brain?.slot?.[x]?.w || 0, n: L.posts.filter((q) => q.slot === x).length }]));
  const slot = p.at || pickSlot(B.slots, seen, { turn: L.posts.length });
  const at = new Date(Math.max(Date.parse(warsawISO(TODAY, slot)), Date.now() + 45 * 6e4)).toISOString();   // поздний черновик: у Антона всё равно есть 45 минут, чтобы отменить
  const post = { threads: h.text, kind: p.kind, key: p.key, slug: p.slug || null, topic: p.topic || '', topic_en: p.topic_en || '', fmt: h.entities.length ? 'hidden' : p.poll ? 'poll' : p.image ? 'image' : 'text',
    ...(h.entities.length ? { entities: h.entities, marked: p.text } : {}), ...(p.poll ? { poll: p.poll } : {}), ...(p.image ? { image: p.image } : {}), slot, publish_at: at, forecast: p.forecast || null, usual: L.median || null,
    mention: Boolean(p.mention), ...(p.channel ? { channel: true, channel_text: p.channel_text } : {}), ...(p.source ? { source: p.source } : {}), release: null, auto: true, daily: true, announced: false, created: new Date().toISOString() };
  if (!DRY) fs.writeFileSync(path.join(Q, `daily-${TODAY}.json`), JSON.stringify(post, null, 1) + '\n');
  say(`готово: ${FORM_RU[p.kind] || p.kind}, окно ${slot}, тема «${post.topic}»${post.forecast ? `, прогноз ${post.forecast}` : ''}\n---\n${p.text}${p.poll ? `\n[${p.poll.join(' | ')}]` : ''}\n---`);
  fs.writeFileSync(path.join(OUT, 'daily-post.md'), log.join('\n') + '\n');
  return post;
}

async function draft() {
  const man = manualToday();
  if (man) return save(man);
  const C = corpus();
  const good = [...C].sort((a, b) => b.views - a.views), poor = C.filter((x) => x.views < (L.median || 100) * 0.6).slice(-6);
  const ex = { top: good.filter((x) => x.text.length <= 200).slice(0, 9), bottom: poor };
  const past = [...C.map((x) => x.text), ...L.posts.map((p) => p.text), ...L.rejected].filter(Boolean).map(oneLine);
  const prev = loadJson(path.join(Q, `daily-${TODAY}.json`), null);
  if (REGEN && prev?.threads) past.push(oneLine(prev.threads));
  const avoid = past.slice(-14).map((x) => x.slice(0, 120));
  const I = await ideas();
  const pool = [];
  const drafts = [];
  for (let i = 0; i < I.length; i += 2) drafts.push(...await Promise.all(I.slice(i, i + 2).map((h) => write(h, ex, avoid).catch((e) => { say(`${h.form}: ИИ не ответил (${e.message.slice(0, 120)})`); return []; }))));
  I.forEach((h, k) => {
    let ok = 0;
    for (const v of drafts[k]) { const why = check(v, h, past); if (why) say(`  ✗ ${why}: ${oneLine(v.text)}`); else { pool.push({ ...v, h }); ok++; } }
    say(`${h.form}${h.slug ? ` · ${h.slug}` : ''}: ${ok} из ${drafts[k].length} прошли`);
  });
  if (pool.length) {
    let ed = null;
    for (let i = 0; i < 2 && !ed; i++) try { ed = lenientJson(await judge(EDITOR, pool.map((v, k) => `${k}. ${v.text.replace(/\n/g, ' / ')}${v.poll ? ` [${v.poll.join(' | ')}]` : ''}\n   факти: ${v.h.facts}`).join('\n'))); } catch (e) { say(`редактор: ${e.message.slice(0, 120)}`); }
    const E = Object.fromEntries((ed?.scores || []).map((x) => [x.i, x]));
    pool.forEach((v, i) => { v.ed = E[i]; });
    const alive = pool.filter((v) => v.ed && !v.ed.bad && v.ed.alive >= 6 && v.ed.clear >= 6);   // нет оценки = не берём
    for (const v of pool.filter((x) => !alive.includes(x))) say(`  − ${v.ed ? v.ed.bad || `живость ${v.ed.alive}, ясность ${v.ed.clear}` : 'без оценки'}: ${oneLine(v.text)}`);
    if (alive.length) {
      const fc = await forecast(alive.map((v) => hidden(v.text).text), C, guess, { runs: 3 });
      alive.forEach((v, i) => { v.forecast = fc[i]; v.total = Math.log10((fc[i] || 50) + 10) + (v.ed.alive - 6) * 0.06 + (v.h.s || 0) * 0.15; });
      alive.sort((a, b) => b.total - a.total);
      for (const v of alive.slice(0, 8)) say(`  ${String(v.forecast ?? '?').padStart(5)} просм. · живость ${v.ed.alive} · ${v.h.form} · ${oneLine(v.text)}`);
      for (const v of alive.slice(0, 5)) {
        const why = await spoils(v);
        if (why) { say(`  судья спойлеров: ${why}, беру следующий`); continue; }
        const fam = B.famous[v.h.slug] || {};
        return save({ text: v.text, poll: v.poll, kind: v.h.form, key: v.h.key, slug: v.h.slug, topic: v.h.topic, topic_en: fam.topic_en || B.topics[v.h.media]?.en || B.topics.any?.en, forecast: v.forecast, mention: v.h.form === 'ext', source: v.h.form === 'event' ? v.h.key.slice(6) : '' });
      }
    }
  }
  // сегодня ничего достойного: запасной пост, написанный заранее (threads-manual.json → reserve)
  const M = loadJson(path.join(ROOT, 'data', 'threads-manual.json'), {}); const used = new Set(L.posts.map((p) => p.key));
  const r = (M.reserve || []).find((m) => m.id && m.text && `reserve:${m.id}` !== prev?.key && !(m.until && TODAY > m.until) && !used.has(`reserve:${m.id}`) && !L.rejected.some((x) => x.slice(0, 60) === oneLine(hidden(m.text).text).slice(0, 60)));
  if (r) { say('ИИ сегодня не справился, беру запасной'); return save({ text: r.text, poll: r.poll, kind: r.form || 'observation', key: `reserve:${r.id}`, slug: r.slug, topic: r.topic || B.famous[r.slug]?.topic || B.topics.any?.uk, topic_en: B.famous[r.slug]?.topic_en || B.topics.any?.en }); }
  fs.writeFileSync(path.join(OUT, 'daily-fail.txt'), '⚠️ Пост на сегодня не собрался: ни один вариант не прошёл проверку, запасные закончились. Напиши Claude «нужны посты».');
  fs.writeFileSync(path.join(OUT, 'daily-post.md'), log.join('\n') + '\n');
  return null;
}

// ---------- сообщение Антону о черновике
function announce() {
  const p = loadJson(path.join(Q, `daily-${TODAY}.json`), null); if (!p) return;
  const kept = fs.existsSync(path.join(OUT, 'daily-fail.txt'));   // «🔄 Другой» не получился: показываем прежний снова, с кнопками
  p.publish_at = new Date(Math.max(Date.parse(p.publish_at) || 0, Date.now() + 45 * 6e4)).toISOString();   // с момента, когда Антон увидел, у него всегда есть 45 минут
  const shown = (p.marked || p.threads).replace(/\|\|([\s\S]+?)\|\|/, '▓ $1 ▓');
  const extra = [p.poll ? `Опрос: ${p.poll.join(' / ')}` : '', p.fmt === 'hidden' ? 'Текст между ▓ спрятан: в Threads его видно только по нажатию.' : '', p.image ? `Картинка: ${p.image}` : '', p.source ? `Новость: ${p.source}` : ''].filter(Boolean).join('\n');
  const why = [FORM_RU[p.kind] || '', p.topic ? `тема «${p.topic}»` : '', p.forecast ? `прогноз: ${p.forecast >= p.usual * 1.6 ? 'сильнее обычного' : p.forecast <= p.usual * 0.7 ? 'слабее обычного' : 'обычный'}` : ''].filter(Boolean).join(' · ');
  const head = approveMode() ? '🧵 Пост на сегодня, выйдет только по кнопке «Выложить»:' : `🧵 Сегодня в ${warsawHM(p.publish_at)} выйдет в Threads:`;
  fs.writeFileSync(path.join(OUT, 'tg.txt'), `${kept ? '⚠️ Другой вариант не собрался, остаётся прежний. Не нравится: «❌ Не публиковать».\n\n' : ''}${head}\n\n${shown}${extra ? `\n\n${extra}` : ''}\n\n${why}`);
  const other = { text: '🔄 Другой', callback_data: `pr:${TODAY}` };
  fs.writeFileSync(path.join(OUT, 'tg-buttons.json'), JSON.stringify([approveMode() ? [{ text: '✅ Выложить', callback_data: `pp:${TODAY}` }, other, { text: '❌', callback_data: `px:${TODAY}` }] : [other, { text: '❌ Не публиковать', callback_data: `px:${TODAY}` }]]));
  if (!DRY) fs.writeFileSync(path.join(Q, `daily-${TODAY}.json`), JSON.stringify({ ...p, announced: true }, null, 1) + '\n');
  console.log(fs.readFileSync(path.join(OUT, 'tg.txt'), 'utf8'));
}

// запись о вышедшем посте (вызывает workflow/tg-inbox после публикации)
function record(date, id) {
  const p = loadJson(path.join(Q, `daily-${date}.json`), {});
  L.posts.push({ date, threads_id: id, text: oneLine(p.threads).slice(0, 300), kind: p.kind, key: p.key, mention: Boolean(p.mention), slug: p.slug || undefined, slot: p.slot, topic: p.topic, topic_en: p.topic_en, fmt: p.fmt, forecast: p.forecast || undefined, ...(p.poll ? { poll: p.poll } : {}), ...(p.marked ? { marked: p.marked } : {}) });
  L.posts = L.posts.slice(-250);
  saveL();
}

// ---------- недельный отчёт: что зашло, почему, что робот меняет, что может только Антон
function week() {
  learn();
  const wk = L.posts.filter((p) => days(p.date) >= -7 && days(p.date) < 0).map((p) => ({ ...p, st: STATS.posts[p.threads_id] || {} })).map((p) => ({ ...p, v: viewsOf(p.st) }));
  if (!wk.length) { fs.writeFileSync(path.join(OUT, 'daily-week.txt'), ''); return; }
  const x = (v) => { const r = v / (L.median || 100); return r >= 1.3 ? `в ${r.toFixed(1)} раза больше обычного` : r <= 0.7 ? 'слабее обычного' : 'как обычно'; };
  const old = wk.filter((p) => days(p.date) <= -2 && p.v > 0);   // вчерашний пост ещё набирает, его не судим
  if (!old.length) { fs.writeFileSync(path.join(OUT, 'daily-week.txt'), ''); return; }
  const best = [...old].sort((a, b) => b.v - a.v);
  const m = Math.round(median(old.map((p) => p.v))) || 0;
  const people = wk.reduce((n, p) => n + (p.st.people || 0), 0), un = wk.reduce((n, p) => n + Math.max(0, (p.st.people || 0) - (p.st.answered || 0)), 0);
  const fol = STATS.account || []; const f1 = fol[fol.length - 1]?.followers, f0 = fol.filter((a) => days(a.date) <= -7).pop()?.followers;
  const top = (e, name) => Object.entries(e || {}).filter(([k, z]) => z.n >= 3 && z.w > 0.03 && k !== 'manual').sort((a, b) => b[1].w - a[1].w).slice(0, 1).map(([k, z]) => `${name}: ${FORM_RU[k] || k} (×${(10 ** z.w).toFixed(1)}, постов ${z.n})`)[0];
  const know = [top(L.brain.form, 'форма'), top(L.brain.slot, 'время'), top(L.brain.len, 'длина')].filter(Boolean);
  const slotLeft = B.slots.filter((s) => (L.brain.slot?.[s]?.n || 0) < 6);
  const fc = L.brain.forecast;
  const T = [`🧵 Threads за неделю: ${wk.length} постов, обычный набрал ${m} (раньше ${L.median}).${f1 ? ` Подписчиков ${f1}${f0 && f1 !== f0 ? ` (${f1 > f0 ? '+' : ''}${f1 - f0})` : ''}.` : ''}`, '',
    `👍 Лучший: ${best[0].v}, ${x(best[0].v)}\n«${best[0].text.slice(0, 110)}»\n${FORM_RU[best[0].kind] || best[0].kind}${best[0].slot ? `, вышел в ${best[0].slot}` : ''}`,
    ...(best.length > 2 ? ['', `👎 Слабый: ${best[best.length - 1].v}\n«${best[best.length - 1].text.slice(0, 90)}»`] : []),
    '', know.length ? `Что работает: ${know.join('; ')}.` : 'Данных пока мало, продолжаю пробовать.',
    ...(slotLeft.length ? [`Проверяю время выхода, мало данных по: ${slotLeft.join(', ')}.`] : []),
    ...(fc?.corr != null ? [`Прогноз ${fc.corr >= 0.25 ? 'угадывает' : 'пока почти не угадывает'} (связь ${fc.corr} на ${fc.n} постах).`] : []),
    ...(people ? ['', `💬 Написали людей: ${people}, без твоего ответа: ${un}.${un ? ' Ответь хотя бы одним словом.' : ''}`] : [])];
  fs.writeFileSync(path.join(OUT, 'daily-week.txt'), T.join('\n'));
  console.log(T.join('\n'));
}

if (MODE === 'learn') learn();
else if (MODE === 'week') week();
else if (MODE === 'announce') announce();
else if (MODE === 'record') record(process.argv[3], process.argv[4]);
else if (MODE === 'reject') { const p = loadJson(path.join(Q, `daily-${TODAY}.json`), null); if (p) { L.rejected.push(oneLine(p.threads).slice(0, 200)); L.rejected = L.rejected.slice(-50); saveL(); } }
else { learn(); await draft(); }
