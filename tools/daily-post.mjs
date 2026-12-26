// Ежедневный пост в укр. Threads (Антон 30.11.2026: «чтобы бот понял юмор и постил сам каждый день, на предельно ахуенном уровне»).
// Английский аккаунт получает перевод сам (threads-en.yml), если включена переменная THREADS_EN_PUBLISH.
//
// Как устроен день:
//   1. Повод — из сайта (data/titles): премьера через 1–4 дня, «опасно сейчас», ответ про сцену после титров,
//      новая серия аниме сегодня, вопрос людям, жизненная боль без тайтла, само расширение (не чаще раза в 3 дня).
//      Выбор: что сегодня есть × чему учат просмотры прошлых постов (data/post-learn.json) − что было недавно.
//   2. Голос — из ТВОИХ постов: лучшие и худшие по просмотрам (data/threads-stats.json) + правила (data/post-voice.md).
//      Плюс что сейчас пишут люди в Threads по теме (поиск Threads, если приложению дан доступ) — как контекст, не для копирования.
//   3. ИИ пишет 4 варианта → код отсекает (длина, тире, хештеги, техслова, «замьють эти слова», реклама без объяснения)
//      → ИИ-критик ставит баллы «звучит как живой Антон / смешно / понятно без контекста / не реклама», берёт лучший (≥ 7 из 10)
//      → ворота от спойлеров (как у разведки) + ИИ-судья.
//   4. Режим (data/post-config.json): approve — черновик Антону в Telegram «✅ Выложить / 🔄 Другой / ❌»;
//      auto — пост уходит сам в вечернее окно, Антону сообщение с «🗑 Удалить».
//   5. Обучение: каждый день просмотры постов через 2+ суток пересчитывают вес каждого типа повода.
//
//   node tools/daily-post.mjs draft [--regen]   сочинить пост на сегодня (queue/daily-<дата>.json)
//   node tools/daily-post.mjs learn              пересчитать веса по просмотрам
//   node tools/daily-post.mjs week               недельный отчёт для Telegram (out/daily-week.txt)
import fs from 'node:fs';
import path from 'node:path';
import { checkText, forbiddenPhrases, aiJudge, gemini, loadJson, norm } from './lib/spoiler-guard.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const Q = path.join(ROOT, 'queue');
const OUT = path.join(ROOT, 'out');
fs.mkdirSync(OUT, { recursive: true });
const MODE = process.argv[2] || 'draft';
const REGEN = process.argv.includes('--regen');
const TODAY = new Date().toISOString().slice(0, 10);
const DAYN = (s) => Math.round(Date.parse(s + 'T00:00:00Z') / 864e5);
const days = (s) => DAYN(s) - DAYN(TODAY);
const CFG = loadJson(path.join(ROOT, 'data', 'post-config.json'), {});
export const approveMode = () => !CFG.approve_until || TODAY <= CFG.approve_until;
const LEARNF = path.join(ROOT, 'data', 'post-learn.json');
const L = loadJson(LEARNF, {}); L.posts ||= []; L.weights ||= {}; L.rejected ||= [];
const STATS = loadJson(path.join(ROOT, 'data', 'threads-stats.json'), { posts: {} });
const VOICE = (() => { try { return fs.readFileSync(path.join(ROOT, 'data', 'post-voice.md'), 'utf8'); } catch { return ''; } })();
const SITE = 'https://mutespoilers.com';
const log = [];
const say = (s) => { console.log(s); log.push(s); };
const views = (p) => { const h = p.history || []; return h.length ? (h[h.length - 1].views || 0) : 0; };
const titles = () => fs.readdirSync(path.join(ROOT, 'data', 'titles')).filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'titles', f), 'utf8')));
const nameOf = (t) => (t.names?.en || t.slug);
const MEDIA = { games: 'гра', movies: 'фільм', tv: 'серіал', anime: 'аніме' };
const WD = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

// ---------- обучение: вес каждого типа повода по просмотрам наших постов (через 2+ суток после выхода)
function learn() {
  const all = Object.values(STATS.posts).map(views).filter((v) => v > 0).sort((a, b) => a - b);
  const median = all.length ? all[Math.floor(all.length / 2)] : 100;
  const byId = STATS.posts;
  const acc = {};
  for (const p of L.posts) {
    if (!p.threads_id || days(p.date) > -2) continue;
    const s = byId[p.threads_id]; if (!s) continue;
    p.views = views(s);
    (acc[p.kind] ||= []).push(p.views);
  }
  // сглаживание: 2 «виртуальных» поста с медианой, чтобы один удачный пост не перекосил всё
  for (const [k, arr] of Object.entries(acc)) {
    const avg = (arr.reduce((a, b) => a + b, 0) + 2 * median) / (arr.length + 2);
    L.weights[k] = +Math.max(-1, Math.min(1, Math.log10(avg / median))).toFixed(3);
  }
  L.median = median;
  fs.writeFileSync(LEARNF, JSON.stringify(L, null, 1) + '\n');
  say(`обучение: медиана ${median}, веса ${JSON.stringify(L.weights)}`);
}

// ---------- поводы на сегодня
function hooks() {
  const T = titles();
  const H = [];
  const link = (t) => `${SITE}/${t.media}/${t.slug}/`;
  for (const t of T) {
    const d = t.release?.date && t.release.status === 'confirmed' ? days(t.release.date) : null;
    if (d !== null && d >= 1 && d <= 4) H.push({ kind: 'release_soon', key: `release:${t.slug}`, t, link: d === 4 || d === 2 ? link(t) : '',
      task: { 4: 'через 4 дні виходить. почни з болю: скоро вся стрічка буде в спойлерах. потім одним реченням рішення: на моїй сторінці готові слова, вписуєш їх у налаштування threads, Х чи тт, і пости зі спойлерами просто не показуються',
        3: 'через 3 дні виходить. спитай людей: кому вже колись зіпсували серіал чи гру спойлером і як це було. коротко, без вигаданих подробиць про себе',
        2: 'через 2 дні виходить. як це бісить: відкриваєш стрічку, а там уже кінцівка. потім простими словами: на моїй сторінці є слова саме під це, вписуєш у налаштування і threads, Х чи тт їх ховають',
        1: 'завтра виходить. суха іронія в одну-дві строки: скільки хвилин протримаєшся в стрічці, поки хтось не зіпсує' }[d],
      facts: `${nameOf(t)} (${MEDIA[t.media]}), виходить через ${d} дн.` });
    const lv = t.intel?.threat?.level;
    if ((lv === 'leaking' || lv === 'everyone_knows') && d !== null && d <= 0 && d >= -14) H.push({ kind: 'danger_now', key: `danger:${t.slug}`, t, link: link(t),
      task: 'зараз найнебезпечніший час: фільм/гра вже вийшли, і стрічка повна кадрів і реакцій. жарт про те, як важко ще не подивитися і нічого не дізнатися. потім просто: на моїй сторінці слова, які ховають ці пости в налаштуваннях', facts: `${nameOf(t)} (${MEDIA[t.media]}) вийшов ${-d} дн. тому` });
    const c = t.intel?.credits;
    if (c && c.status === 'confirmed' && d !== null && d <= 0 && d >= -30) {
      const ans = (c.mid || 0) + (c.post || 0) > 0 ? `є: посеред титрів ${c.mid ?? '?'}, після всіх титрів ${c.post ?? '?'}${t.credits_check?.only_in && c.post ? `, але її показують лише в залах ${t.credits_check.only_in}, у звичайному залі після титрів нічого немає` : ''}` : 'немає ні посеред, ні після титрів';
      H.push({ kind: 'credits', key: `credits:${t.slug}`, t, link: link(t),
        task: `люди питають, чи сидіти до кінця титрів. дай відповідь без жодних подробиць, що в сцені (відповідь: ${ans}). ти сам фільм НЕ дивився: відповідь із новин, не пиши «додивився», «перевірив за вас». з легким жартом, що можна не гуглити і не нарватися на переказ`, facts: `${nameOf(t)}: сцени після титрів — ${ans}` });
    }
    const w = t.intel?.weekly;
    if (w && w.official_day === WD[new Date().getUTCDay()] && !(w.break_until && days(w.break_until) > 0) && (d === null || d <= 0))   // 06.12: до выхода сериала «нова серія сьогодні» — неправда
      H.push({ kind: 'weekly_today', key: `weekly:${t.slug}:${TODAY}`, t, link: link(t),
        task: 'сьогодні нова серія. жарт про те, що читачі манги/ті, хто дивиться раніше, вже все знають і сидять у коментах. коротко', facts: `${nameOf(t)}: нова серія сьогодні (${w.platform || ''})` });
  }
  H.push({ kind: 'question', key: `question:${TODAY}`, task: 'спитай людей щось просте і живе про спойлери: від яких найбільше бісить, хто з друзів спойлерить, який спойлер досі болить. одна строка, без тайтлів', facts: '' });
  H.push({ kind: 'relatable', key: `relatable:${TODAY}`, task: 'жиза без тайтлу: коротке спостереження про спойлери в стрічці, коментах, превʼю на ютубі, друзях у чатах. суха іронія, 1-2 строки. без реклами і без посилань', facts: '' });
  H.push({ kind: 'product', key: `product:${TODAY}`, link: `${SITE}/extension/`, mention: true,
    task: 'про моє розширення через жарт, як у моєму найкращому пості («поставив розширення, яке прибирає спойлери. норм гта 6?»). факти, які можна згадати (одне, не всі): безкоштовне; розмиває спойлери на ютубі, реддіті й Х; тепер працює і на телефоні через Firefox для Android; новий значок і назва «Pure Mute». простими словами, що людина отримує',
    facts: 'розширення Spoiler Blocker — Pure Mute, безкоштовне, Chrome і Firefox, на Android через Firefox' });
  return H;
}

function pick(H) {
  const recent = L.posts.filter((p) => days(p.date) >= -14);
  const used = new Set(recent.map((p) => p.key));
  const lastKinds = L.posts.slice(-2).map((p) => p.kind);
  const lastMention = [...L.posts].reverse().find((p) => p.mention);
  const prio = { release_soon: 1.2, credits: 1.0, danger_now: 0.8, weekly_today: 0.6, product: 0.5, question: 0.3, relatable: 0.4 };
  const scored = H.filter((h) => !used.has(h.key))
    .filter((h) => !(h.mention || h.link) || !lastMention || days(lastMention.date) <= -3 || h.kind === 'release_soon')   // ссылка/расширение не чаще раза в 3 дня (кроме премьер)
    .map((h) => ({ h, s: (prio[h.kind] || 0.3) + (L.weights[h.kind] || 0) - (lastKinds.includes(h.kind) ? 0.7 : 0) + Math.random() * 0.25 }))
    .sort((a, b) => b.s - a.s);
  return scored.map((x) => x.h);
}

// ---------- голос: твои лучшие и худшие посты, плюс чем сейчас живёт Threads
async function fullText(id) {
  const T = process.env.THREADS_TOKEN; if (!T) return null;
  try { const j = await fetch(`https://graph.threads.net/v1.0/${id}?fields=text&access_token=${encodeURIComponent(T)}`, { signal: AbortSignal.timeout(15000) }).then((r) => r.json()); return j.text || null; } catch { return null; }
}
async function examples() {
  const own = Object.entries(STATS.posts).filter(([, p]) => !/індекс спойлерів|spoiler index/i.test(p.text));   // отчёты робота — не голос
  own.sort((a, b) => views(b[1]) - views(a[1]));
  const top = [], bottom = [];
  for (const [id, p] of own.slice(0, 6)) top.push({ v: views(p), text: (await fullText(id)) || p.text });
  for (const [id, p] of own.filter(([, p]) => views(p) > 0 && days(p.ts.slice(0, 10)) < -3).slice(-5)) bottom.push({ v: views(p), text: (await fullText(id)) || p.text });
  return { top, bottom };
}
async function trending(q) {
  const T = process.env.THREADS_TOKEN; if (!T || !q) return [];
  try {
    const j = await fetch(`https://graph.threads.net/v1.0/keyword_search?${new URLSearchParams({ q, search_type: 'TOP', fields: 'text', limit: '8', access_token: T })}`, { signal: AbortSignal.timeout(15000) }).then((r) => r.json());
    if (j.error) { say(`поиск Threads недоступен: ${String(j.error.message).slice(0, 100)}`); return []; }
    return (j.data || []).map((x) => String(x.text || '').replace(/\s+/g, ' ').slice(0, 200)).filter(Boolean).slice(0, 6);
  } catch { return []; }
}

// ---------- проверка текста кодом
const RULES = `Правила (код перевіряє, порушення = в смітник):
усе з маленької літери; 1-3 короткі строки; максимум одне емодзі або жодного; без хештегів; без посилань (посилання додам сам у коментар); без тире; без лапок-ялинок; без списків; без «друзі», «погнали», «не просто… а», без трьох прикметників підряд; без мату;
ніяких подробиць сюжету, персонажів, акторів чи сцен; не вигадуй фактів про себе: ти не дивився ці фільми і не грав у ці ігри, якщо це не сказано (ти: українець, сам зробив безкоштовне розширення від спойлерів і сайт з готовими словами);
не пиши технічних слів («список слів», «мьют-лист», «пресет», «тайтл», «фільтр», «заглушити слова»: люди не розуміють, що це; кажи результатом — «щоб тікток не показував спойлери», «прибрав з рекомендацій»); ніколи не роби пост у форматі «замьютьте ці слова»;
якщо згадуєш сайт чи розширення — одним простим реченням, що людина отримує (наприклад «вписуєш слова в налаштування, і пости зі спойлерами не показуються» або «розмиває спойлери на ютубі»);
Х і threads пиши латиницею; пиши «через N дні», а не «за N дні».`;
function check(s, h) {
  const low = s.toLowerCase();
  if (!/[а-яіїєґ]/i.test(s)) return 'не українською';
  if (/[—–]/.test(s)) return 'тире';
  if (/#|https?:|www\.|\.com\b/.test(s)) return 'хештег або посилання';
  if ((s.match(/\p{Extended_Pictographic}/gu) || []).length > 1) return 'більше одного емодзі';
  if (s.split('\n').filter(Boolean).length > 4) return 'більше 4 строк';
  if (s.length > 300) return 'задовго (> 300 знаків)';
  if (/(^|\n)друзі\b|погнали|не просто|давайте разом/.test(low)) return 'штамп ШІ';
  if (/список слів|тайтл|пресет|мьют-лист|фільтр|заглуш/.test(low)) return 'технічні слова';
  if (/замьют(те|ьте)|додайте в мьют|ось слова/.test(low)) return 'формат «замьютьте ці слова»';
  if (/(сайт|сторінк|розширен)/.test(low) && !/(сховат|ховає|ховают|не бач|не показ|не видно|розмива|блюр|вписуєш|встав|налаштуван)/.test(low)) return 'сайт/розширення без пояснення';
  if (h.kind === 'product' && !/розширен/.test(low)) return 'пост про розширення без розширення';
  if (/(додивив|подивив(ся|сь)|дивився|сходив|був у кіно|перевірив за вас|пройшов гру|грав у)/.test(low)) return 'вигаданий факт про себе (Антон цього не дивився/не грав)';
  if (h.kind === 'credits' && !/титр/.test(low)) return 'не відповідає на питання про сцену після титрів';
  if (h.link && h.kind !== 'credits' && !/(налаштуван|вписуєш|встав|ховає|ховают|не показ|не видно|розмива|блюр)/.test(low)) return 'під пост піде посилання, а що людина отримує — не сказано';
  if (h.t) for (const p of checkText(s, h.t, 'page')) if (p.code !== 'unknown') return `спойлер-ризик: ${p.why}`;
  if (h.t) for (const f of forbiddenPhrases(h.t)) if (` ${norm(s)} `.includes(` ${norm(f)} `)) return `заборонене слово «${f}»`;
  return '';
}
const clean = (s) => { s = String(s || '').replace(/^["'«»\s]+|["'«»\s]+$/g, '').replace(/\n{3,}/g, '\n\n'); return s.charAt(0).toLowerCase() + s.slice(1); };

const CRITIC = `Ти суворий редактор Threads-акаунта українця Антона. Тобі дають його справжні найкращі пости і 4 нових варіанти.
Оціни кожен варіант від 1 до 10 за кожним пунктом: fit (виконує завдання дня), human (звучить як живий Антон, а не як ШІ чи SMM), funny (смішно або чіпляє), clear (зрозуміло без контексту, навіть хто не знає ні сайту, ні розширення), noad (не схоже на рекламу).
Штрафуй: пафос, «ми», маркетингові слова, пояснення жарту, вигадані історії, все, що схоже на типовий ШІ-пост.
Поверни JSON {"scores":[{"i":0,"fit":n,"human":n,"funny":n,"clear":n,"noad":n,"why":"коротко"}],"best":i}`;

async function compose(h, ex, trend, avoid) {
  // 02.12.2026, Антон: «сначала учить, потом ссылкой гнать в тг». Чётность — как в daily-publish (queue/link-alt.json).
  let altN = 0; try { altN = JSON.parse(fs.readFileSync(path.join(ROOT, 'queue', 'link-alt.json'), 'utf8')).n || 0; } catch {}
  const mode = altN % 2
    ? 'СЬОГОДНІ ПОСТ БЕЗ ПОСИЛАННЯ: він має сам по собі навчити однієї конкретної речі (звідки саме прилітають спойлери, або куди натиснути в тіктоку/інсті, щоб їх не показувало). без «посилання в коменті».'
    : 'сьогодні в коментарі буде посилання на мій тг канал, де бот попереджає, коли починаються спойлери. можна в кінці коротко натякнути на це («в тг каналі попереджаю»), без самого посилання.';
  const sys = `${mode}\nТи пишеш пост у Threads від імені Антона, українця, який сам зробив безкоштовне розширення від спойлерів і сайт mutespoilers.com.
Пиши українською, як він. Його найкращі пости (за переглядами):
${ex.top.map((x, i) => `${i + 1}. [${x.v}] ${x.text}`).join('\n')}
Пости, які НЕ зайшли (так не треба):
${ex.bottom.map((x) => `- [${x.v}] ${x.text}`).join('\n')}
${VOICE ? `\nНотатки про голос:\n${VOICE}\n` : ''}
${RULES}
Поверни JSON {"variants":["...","...","...","..."]} — 4 різні варіанти, різні заходи (питання, сухий жарт, спостереження, самоіронія).`;
  const user = `Привід: ${h.task}.${h.facts ? `\nФакти (тільки ці): ${h.facts}. Назву пиши так, як кажуть люди в стрічці (часто оригінал англійською), маленькими літерами.` : ''}
${trend.length ? `\nПро що зараз пишуть люди в threads на цю тему (тільки для розуміння настрою, НЕ копіюй):\n${trend.map((x) => `- ${x}`).join('\n')}` : ''}
${avoid.length ? `\nНе повторюй ці формулювання (вже були або Антон відхилив):\n${avoid.map((x) => `- ${x}`).join('\n')}` : ''}`;
  const out = JSON.parse(await gemini(sys, user, { temperature: 1.0 }));
  return (out.variants || []).map(clean).filter(Boolean).slice(0, 6);
}

// 03.12.2026, Антон: «по одному посту в тредс» — его готовые посты (data/threads-manual.json) идут первыми, по одному в день.
// «🔄 Другой» (--regen) — сегодня пост робота, ручной переносится; ❌ (reject) — больше не предлагается; вне from/until — пропуск.
function manualToday() {
  if (REGEN) return null;
  const M = loadJson(path.join(ROOT, 'data', 'threads-manual.json'), { posts: [] });
  const used = new Set(L.posts.map((p) => p.key));
  const rej = (t) => L.rejected.some((r) => r.slice(0, 60) === t.replace(/\s+/g, ' ').slice(0, 60));
  for (const m of M.posts || []) {
    const key = `manual:${m.id}`;
    if (!m.id || !m.text || used.has(key) || rej(m.text) || (m.until && TODAY > m.until) || (m.from && TODAY < m.from)) continue;
    return { threads: m.text, kind: 'manual', key, mention: true, channel: true, channel_text: m.comment || M.comment || '', score: 10,
      release: null, auto: true, daily: true, created: new Date().toISOString() };
  }
  return null;
}

async function draft() {
  const man = manualToday();
  if (man) {
    fs.writeFileSync(path.join(Q, `daily-${TODAY}.json`), JSON.stringify(man, null, 1) + '\n');
    say(`готово: пост Антона из очереди (${man.key})\n---\n${man.threads}\n---`);
    fs.writeFileSync(path.join(OUT, 'daily-post.md'), log.join('\n') + '\n');
    return man;
  }
  const ex = await examples();
  say(`голос: ${ex.top.length} лучших, ${ex.bottom.length} худших постов`);
  const avoid = [...L.posts.slice(-10).map((p) => p.text), ...L.rejected.slice(-10)].filter(Boolean).map((x) => x.replace(/\s+/g, ' ').slice(0, 140));
  const prev = loadJson(path.join(Q, `daily-${TODAY}.json`), null);
  if (REGEN && prev?.threads) avoid.push(prev.threads.replace(/\s+/g, ' '));
  for (const h of pick(hooks()).slice(0, 4)) {
    say(`повод: ${h.kind} ${h.key}`);
    const trend = await trending(h.t ? nameOf(h.t) : 'спойлери');
    let best = null;
    for (let round = 1; round <= 2 && !best; round++) {
      let vars;
      try { vars = await compose(h, ex, trend, avoid); } catch (e) { say(`  ИИ не ответил: ${e.message}`); break; }
      const ok = [];
      for (const v of vars) { const why = check(v, h); if (why) say(`  ✗ ${why}: ${v.replace(/\n/g, ' / ')}`); else ok.push(v); }
      if (!ok.length) continue;
      let sc;
      try { sc = JSON.parse(await gemini(CRITIC, `Завдання дня: ${h.task}\n\nНайкращі пости Антона:\n${ex.top.slice(0, 5).map((x) => `- ${x.text}`).join('\n')}\n\nВаріанти:\n${ok.map((v, i) => `${i}. ${v}`).join('\n')}`)); } catch { sc = null; }
      const rows = (sc?.scores || []).filter((x) => Number.isInteger(x.i) && ok[x.i]).map((x) => ({ ...x, total: Math.min(x.fit ?? 10, (x.human * 1.5 + x.funny + x.clear + x.noad) / 4.5) }));
      rows.sort((a, b) => b.total - a.total);
      for (const r of rows) say(`  ${r.total.toFixed(1)} · ${ok[r.i].replace(/\n/g, ' / ')} (${r.why || ''})`);
      const top = rows[0];
      if (!top || top.total < 7) { say('  критик: лучше 7 из 10 нет, ещё раунд'); avoid.push(...ok.slice(0, 2)); continue; }
      // ИИ-судья по спойлерам (только запрещает)
      if (h.t) { const j = await aiJudge(h.t, [ok[top.i]]); if (!j || j.items[0].spoiler) { say(`  ИИ-судья: ${j ? j.items[0].why : 'не ответил'} — не берём`); continue; } }
      best = { text: ok[top.i], score: +top.total.toFixed(1) };
    }
    if (!best) continue;
    const post = { threads: best.text + (h.link ? `\n${h.link}` : ''), kind: h.kind, key: h.key, mention: Boolean(h.mention || h.link), score: best.score,
      release: h.t?.slug || null, auto: true, daily: true, created: new Date().toISOString() };
    fs.writeFileSync(path.join(Q, `daily-${TODAY}.json`), JSON.stringify(post, null, 1) + '\n');
    say(`готово: ${h.kind}, балл ${best.score}\n---\n${post.threads}\n---`);
    fs.writeFileSync(path.join(OUT, 'daily-post.md'), log.join('\n') + '\n');
    return post;
  }
  fs.writeFileSync(path.join(OUT, 'daily-fail.txt'), '⚠️ Пост на сегодня не собрался: ни один вариант не набрал 7 из 10 у критика или не прошёл проверки.');
  fs.writeFileSync(path.join(OUT, 'daily-post.md'), log.join('\n') + '\n');
  return null;
}

// запись о вышедшем посте (вызывает workflow/tg-inbox после публикации)
function record(date, id, text, kind, key, mention) {
  L.posts.push({ date, threads_id: id, text: String(text).replace(/\s+/g, ' ').slice(0, 300), kind, key, mention: Boolean(mention) });
  L.posts = L.posts.slice(-200);
  fs.writeFileSync(LEARNF, JSON.stringify(L, null, 1) + '\n');
}

function week() {
  learn();
  const wk = L.posts.filter((p) => days(p.date) >= -7);
  const KR = { release_soon: 'премьера скоро', danger_now: 'опасно сейчас', credits: 'сцена после титров', weekly_today: 'новая серия', question: 'вопрос людям', relatable: 'жиза', product: 'про расширение' };
  const lines = wk.map((p) => `${p.date.slice(8)}.${p.date.slice(5, 7)} · ${KR[p.kind] || p.kind} · ${p.views ?? '…'} просм.\n   «${p.text.slice(0, 80)}»`);
  const w = Object.entries(L.weights).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${KR[k] || k} ${v > 0 ? '+' : ''}${v}`).join(', ');
  fs.writeFileSync(path.join(OUT, 'daily-week.txt'), lines.length ? `🧵 Threads за неделю (${lines.length} постов, медиана аккаунта ${L.median}):\n\n${lines.join('\n')}\n\nЧто заходит лучше: ${w || 'пока мало данных'}` : '');
  console.log(fs.readFileSync(path.join(OUT, 'daily-week.txt'), 'utf8') || 'за неделю постов нет');
}

if (MODE === 'learn') learn();
else if (MODE === 'week') week();
else if (MODE === 'record') { const [, , , date, id, kind, key, mention] = process.argv; const p = loadJson(path.join(Q, `daily-${date}.json`), {}); record(date, id, p.threads || '', kind || p.kind, key || p.key, mention === 'true' || p.mention); }
else if (MODE === 'reject') { const p = loadJson(path.join(Q, `daily-${TODAY}.json`), null); if (p) { L.rejected.push(p.threads.replace(/\s+/g, ' ').slice(0, 200)); L.rejected = L.rejected.slice(-50); fs.writeFileSync(LEARNF, JSON.stringify(L, null, 1) + '\n'); } }
else { learn(); await draft(); }
