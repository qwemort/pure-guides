// «Мозг» бота Threads (29.12.2026, Антон: «максимально изучи третс и улучши бота»). Чистые функции без сети, проверка: tools/test-brain.mjs.
// Откуда правила: разбор 171 поста @hollieshittto (06.11–28.12), см. pure-extensions research/threads-2026-12-29.md:
//   просмотры живут первые сутки (84%), решает конкретный известный тайтл, краткость и то, хочется ли ответить одной строкой;
//   прошлый «критик» ИИ угадывал вслепую (лучшая четверть 152 просмотра, худшая 151), прогноз на своих же постах угадывает лучше (159 против 56).

export const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0; };
export const lastOf = (p) => (p.history || [])[p.history?.length - 1] || {};
export const viewsOf = (p) => lastOf(p).views || 0;
export const oneLine = (s) => String(s || '').replace(/\s+/g, ' ').trim();

// ---------- серии недели (29.12.2026, Антон: «б в да», волна Поттера). Только номер и день, без названий: они бывают спойлерами.
// entry = data/episodes.json titles[slug]; today = 'ГГГГ-ММ-ДД'. → { text, fresh } или null, если сезон не идёт. День считаем по Киеву:
// воскресный вечер в США у нас уже ночь на понедельник. Полдень UTC у TVmaze условный (часа нет) — тогда говорим просто «сьогодні».
export function episodeFact(entry, today) {
  const eps = entry?.eps; if (!eps?.length) return null;
  const at = (s) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kiev', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(s * 1000)).map((x) => [x.type, x.value]));
    return { day: `${p.year}-${p.month}-${p.day}`, night: s % 86400 !== 43200 && +p.hour < 7 }; };
  const L = eps.map(([n, s]) => ({ n, ...at(s) })), next = new Date(Date.parse(today) + 864e5).toISOString().slice(0, 10), dm = (d) => `${d.slice(8)}.${d.slice(5, 7)}`;
  const out = L.filter((e) => e.day <= today), wait = L.filter((e) => e.day > today);
  const now = L.filter((e) => e.day === today).pop(), tonight = wait.find((e) => e.day === next && e.night);
  if (!wait.length && !now) return null;
  const f = [];
  if (out.length && wait.length) f.push(`сезон зараз іде: вийшло серій ${out[out.length - 1].n}${entry.total ? ` з ${entry.total}, остання ${dm(L[L.length - 1].day)}` : ''}`);
  if (now) f.push(now.night ? `цієї ночі вийшла серія ${now.n}` : `сьогодні виходить серія ${now.n}`);
  if (tonight) f.push(`наступної ночі виходить серія ${tonight.n}`);
  if (now && !wait.length && entry.total && now.n >= entry.total) f.push('це фінал сезону');
  return f.length ? { text: f.join('; '), fresh: Boolean(now || tonight) } : null;
}

// ---------- какие посты считать «нашей темой» (монтаж и личное в примеры и среднее не идут)
const OUR = /спойл|спойд|заспойл|(?<!\p{L})гта(?!\p{L})|gta|месник|avengers|гаррі|harry|дюн|серіал|фільм|розшир|аніме|кіно|титр|прем'єр|прем’єр/iu;
const NOT_OUR = /монтаж|монту|(?<!\p{L})смм(?!\p{L})|smm|reels|вихідник|ugc|клієнт|індекс спойлер/iu;
export const isOurTopic = (t) => OUR.test(t || '') && !NOT_OUR.test(t || '');

// ---------- ответ ИИ часто с мусором вокруг или с переносами внутри строк: чиним, а не падаем
export function lenientJson(raw) {
  let s = String(raw || '').replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '').trim();
  const a = s.search(/[[{]/); if (a > 0) s = s.slice(a);
  const end = Math.max(s.lastIndexOf('}'), s.lastIndexOf(']')); if (end >= 0) s = s.slice(0, end + 1);
  try { return JSON.parse(s); } catch { /* чиним ниже */ }
  let out = '', inStr = false, esc = false;
  for (const c of s) {
    if (inStr && !esc && (c === '\n' || c === '\r' || c === '\t')) { out += c === '\n' ? '\\n' : c === '\t' ? '\\t' : ''; continue; }
    if (c === '"' && !esc) inStr = !inStr;
    esc = c === '\\' && !esc;
    out += c;
  }
  out = out.replace(/,\s*([}\]])/g, '$1');
  try { return JSON.parse(out); } catch { return null; }
}

// ---------- похожесть: не повторять то, что уже было (вопрос «який спойлер болить» за месяц упал 567 → 211 → 102 → 71)
const STOP = new Set('і й та а але що шо це як в у на з до не я ти ви ми він вона вони мені мене вам вас хто чи бо то ж же уже вже ще все по за для від про коли так там тут'.split(' '));
// названия и слово «спойлер» повторяются законно: сравниваем саму шутку, а не тему
const COMMON = new Set('спойл заспо серіа фільм гаррі потте месни дюна дюну дюни дюною грудн вийшо вийшл виход вийде дивит подив розши аніме'.split(' '));
export const stems = (t) => new Set(oneLine(t).toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').split(' ').filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.slice(0, 5)).filter((w) => !COMMON.has(w)));
export function similarity(a, b) {
  const x = stems(a), y = stems(b); if (!x.size || !y.size) return 0;
  let n = 0; for (const w of x) if (y.has(w)) n++;
  return n / Math.min(x.size, y.size);
}
// одного-двух общих слов мало
export const tooSimilar = (t, list, lim = 0.6) => { const st = stems(t); return list.find((o) => { const c = [...st].filter((w) => stems(o).has(w)).length; return c >= 3 && similarity(t, o) >= lim; }) || ''; };

// ---------- обучение: насколько признак сдвигает просмотры (в разах), со сжатием, чтобы пара удач не решала
export const lenBucket = (t) => { const n = oneLine(t).length; return n <= 60 ? 'до 60' : n <= 140 ? '61–140' : n <= 250 ? '141–250' : '250+'; };
export function effects(rows, key, base, k = 4) {
  const g = {};
  for (const r of rows) { const v = r[key]; if (v === undefined || v === null || v === '') continue; (g[v] ||= []).push(Math.log10((r.views + 10) / (base + 10))); }
  const out = {};
  for (const [v, a] of Object.entries(g)) out[v] = { n: a.length, w: +(a.reduce((x, y) => x + y, 0) / (a.length + k)).toFixed(3) };
  return out;
}

// ранговая связь прогноза с фактом: проверяем, что прогноз не гадание
const ranks = (a) => { const s = a.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]); const r = []; for (let i = 0; i < s.length;) { let j = i; while (j < s.length && s[j][0] === s[i][0]) j++; for (let k = i; k < j; k++) r[s[k][1]] = (i + j - 1) / 2; i = j; } return r; };
export function rankCorr(a, b) {
  const n = a.length; if (n < 3) return 0; const x = ranks(a), y = ranks(b), mx = x.reduce((p, c) => p + c, 0) / n, my = y.reduce((p, c) => p + c, 0) / n;
  let u = 0, v = 0, w = 0; for (let i = 0; i < n; i++) { u += (x[i] - mx) * (y[i] - my); v += (x[i] - mx) ** 2; w += (y[i] - my) ** 2; }
  return v && w ? u / Math.sqrt(v * w) : 0;
}

// ---------- время выхода: Варшава, летнее и зимнее время учтены
export function warsawISO(date, hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  for (const off of [1, 2]) {
    const d = new Date(Date.parse(`${date}T00:00:00Z`) + (h - off) * 36e5 + m * 6e4);
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d).map((x) => [x.type, x.value]));
    if (`${p.year}-${p.month}-${p.day}` === date && +p.hour === h && +p.minute === m) return d.toISOString();
  }
  return new Date(`${date}T16:07:00Z`).toISOString();
}
export const warsawHM = (iso) => new Date(iso).toLocaleTimeString('ru-RU', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit' });
// Окно выхода: пока по каждому меньше min постов — по кругу наименее проверенное, дальше чаще лучшее (каждый 4-й раз всё равно проверяем другое)
export function pickSlot(slots, eff, { min = 6, turn = 0 } = {}) {
  const n = (s) => eff[s]?.n || 0;
  const least = [...slots].sort((a, b) => n(a) - n(b) || slots.indexOf(a) - slots.indexOf(b))[0];
  if (n(least) < min || turn % 4 === 3) return least;
  return [...slots].sort((a, b) => (eff[b]?.w || 0) - (eff[a]?.w || 0))[0];
}

// ---------- прогноз просмотров: ИИ видит настоящие посты с просмотрами и оценивает новые; несколько прогонов усредняются
export const FORECAST_SYS = (corpus) => {
  const s = corpus.filter((x) => x.views > 0).sort((a, b) => b.views - a.views);
  const mid = s.slice(12, -8).filter((_, i) => i % 6 === 3).slice(0, 8);
  return `Ти прогнозуєш, скільки переглядів набере пост у Threads маленького українського акаунта (55 підписників, майже всі перегляди дають рекомендації незнайомим людям).
Що показали попередні пости цього акаунта: короткі (до 60 знаків) набирають помітно більше за довгі; про конкретний відомий фільм чи гру, про яку зараз говорять, краще, ніж «про спойлери взагалі»; жива реакція на подію, парадокс чи жарт краще за корисну пораду; згадка «на моїй сторінці», «в тг каналі» не злітала жодного разу; одне й те саме питання щоразу слабше; краще ті, на які хочеться відповісти одним рядком.
Реальні пости і їхні перегляди:
${[...s.slice(0, 12), ...mid, ...s.slice(-8)].map((x) => `[${x.views}] ${x.text.replace(/\n/g, ' / ').slice(0, 200)}`).join('\n')}
Поверни JSON {"scores":[{"i":0,"views":число}]} для КОЖНОГО поста зі списку.`;
};
// ИИ завышает числа, поэтому рядом с новыми постами он оценивает и несколько старых с известными просмотрами (якоря):
// по ним прогноз приводится к настоящему масштабу. Якоря в примеры не попадают, иначе это подсказка.
export async function forecast(texts, corpus, ask, { runs = 3, anchors = 6 } = {}) {
  const c = corpus.filter((x) => x.views > 0).sort((a, b) => b.views - a.views);
  const A = c.length >= 30 ? Array.from({ length: anchors }, (_, i) => c[Math.round(8 + (c.length - 12) * (i / (anchors - 1)))]).filter(Boolean) : [];
  const all = [...texts, ...A.map((x) => x.text)]; const sum = all.map(() => []); const sys = FORECAST_SYS(c.filter((x) => !A.includes(x)));
  await Promise.all(Array.from({ length: runs }, async (_, r) => {
    const order = all.map((t, i) => ({ t, i })).sort(() => Math.random() - 0.5);   // порядок каждый раз другой: ИИ любит первые
    let j = null;
    try { j = lenientJson(await ask(sys, `Пости:\n${order.map((x, k) => `${k}. ${x.t.replace(/\n/g, ' / ')}`).join('\n')}`, { temperature: 0.7 })); } catch (e) { console.log(`прогноз ${r + 1}: ${e.message.slice(0, 120)}`); }
    for (const s of j?.scores || []) if (order[s.i] && Number.isFinite(+s.views)) sum[order[s.i].i].push(Math.log10(1 + Math.max(0, +s.views)));
  }));
  const avg = sum.map((a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null));
  const pa = A.map((x, i) => [avg[texts.length + i], Math.log10(1 + x.views)]).filter(([x]) => x !== null);
  const mid = pa.length >= 3 ? [median(pa.map((x) => x[0])), median(pa.map((x) => x[1]))] : null;
  return avg.slice(0, texts.length).map((x) => (x === null ? null : Math.round(10 ** (mid ? mid[1] + (x - mid[0]) * 0.5 : x) - 1)));   // половина отклонения: прогноз скромный
}

// ---------- текст-спойлер Threads: в черновике прячем ||так||, публикуем отдельной разметкой
export function hidden(text) {
  const m = String(text).match(/\|\|([\s\S]+?)\|\|/);
  if (!m) return { text: String(text), entities: [] };
  return { text: String(text).replace(m[0], m[1]), entities: [{ entity_type: 'SPOILER', offset: [...String(text).slice(0, m.index)].length, length: [...m[1]].length }] };
}
// варианты опроса: 2–4 штуки, каждый до 25 знаков (правило Threads)
export const pollOk = (p) => Array.isArray(p) && p.length >= 2 && p.length <= 4 && p.every((x) => oneLine(x).length > 0 && [...oneLine(x)].length <= 25) && new Set(p.map((x) => oneLine(x).toLowerCase())).size === p.length;
export const pollParam = (p) => JSON.stringify(Object.fromEntries(p.map((x, i) => [`option_${'abcd'[i]}`, oneLine(x)])));
export const topicOk = (t) => { const s = oneLine(t).replace(/[.&]/g, '').trim(); return s.length >= 1 && s.length <= 50 ? s : ''; };
