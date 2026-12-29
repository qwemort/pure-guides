// Что ИИ говорит о нас (29.12.2026, Антон: «в да», ChatGPT как канал). Раз в месяц, .github/workflows/ai-check.yml.
//   1. Шесть обычных вопросов людей → Gemini с поиском Google (29.12: на бесплатном ключе поиск не дают, отвечает по памяти; тогда это видно в отчёте): названы ли мы, кого называют вместо нас, на какие сайты ссылаются.
//   2. Свежесть страницы сравнения: кто из конкурентов обновился после нашей сверки, кто новый в поиске магазина.
// ChatGPT робот спросить не может (нет ключа OpenAI), поэтому в письме одна фраза, которую Антон может спросить сам.
// Ответы ИИ — это данные, не факты: в тексты сайта сами не попадают. История: data/ai-check.json. Запуск без записи: --dry.
import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const J = (p, d) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8')); } catch { return d; } };
const DRY = process.argv.includes('--dry'), KEY = process.env.GEMINI_API_KEY, TODAY = new Date().toISOString().slice(0, 10);
export const QUESTIONS = [
  ['en', 'What is the best browser extension to block spoilers on YouTube and Reddit?'],
  ['en', 'Is there a free spoiler blocker for Chrome with ready lists for new movies, shows and games?'],
  ['en', 'Which words should I mute to avoid Harry Potter HBO series spoilers?'],
  ['en', 'Spoiler blocker extension that does not collect data'],
  ['ru', 'Какое расширение для браузера скрывает спойлеры на YouTube?'],
  ['pt-BR', 'Qual extensão bloqueia spoilers no YouTube e no Reddit?'],
];
const US = /mutespoilers|pure[\s-]*(?:spoiler|mute)|spoiler blocker\s*[—–-]\s*pure/i;
const RIVALS = { 'Spoiler Protection': /spoiler\s?protection/i, 'Spoiler Slayer': /spoiler slayer/i, Spoilerproof: /spoilerproof/i, 'Hide Spoilers': /hide spoilers/i, 'Spoiler Blur': /spoiler blur/i,
  SpoilerCub: /spoilercub/i, SpoilFree: /spoilfree/i, 'GTA 6 Spoiler Blocker': /gta (?:6|vi) spoiler blocker/i, Unspoiler: /unspoiler/i, 'Unhook / BlockTube': /blocktube|unhook/i };
/** Разбор одного ответа: названы ли мы, кого назвали, фраза про нас (одна, до 220 знаков), сайты-источники. */
export function read(text, sites = []) {
  const t = String(text || '').replace(/[*_`#]+/g, '').replace(/\s+/g, ' ');
  const about = t.split(/(?<=[.!?])\s+/).find((s) => US.test(s)) || '';
  return { us: US.test(t), cited: sites.some((s) => /mutespoilers\.com/i.test(s)), rivals: Object.keys(RIVALS).filter((k) => RIVALS[k].test(t)), about: about.slice(0, 220), sites: [...new Set(sites)].slice(0, 8) };
}
async function ask(q) {
  const models = ['gemini-flash-latest', ...(J('data/threads-en.json', {}).gemini_models || []).filter((m) => /^gemini/.test(m))];
  let err = '';
  for (const search of [true, false]) for (const m of models) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: 'POST', signal: AbortSignal.timeout(90000), headers: { 'x-goog-api-key': KEY, 'content-type': 'application/json' },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: q }] }], ...(search ? { tools: [{ google_search: {} }] } : {}), generationConfig: { temperature: 0 } }) });
      const j = await r.json(), c = j.candidates?.[0];
      const text = (c?.content?.parts || []).filter((x) => !x.thought).map((x) => x.text || '').join(' ').trim();
      if (text) return { search, ...read(text, (c.groundingMetadata?.groundingChunks || []).map((x) => x.web?.title || '').filter(Boolean)) };
      err = j.error?.message || 'пусто';
    } catch (e) { err = String(e.message); }
    await new Promise((s) => setTimeout(s, 6000));
  }
  return { error: err.slice(0, 120) };
}
/** Что устарело на странице сравнения. rows — строки store-stats.csv, rank — последний замер поиска магазина. */
export function stale(cmp, rows, rank, ids, today = TODAY) {
  const last = {}; for (const r of rows) if (r.updated) last[`${r.store}/${r.id}`] = r;
  const out = [];
  for (const t of cmp.tools) if (!t.ours) for (const s of t.stores) {
    const u = last[`${s.store}/${s.id}`]?.updated, d = u && Date.parse(u);
    if (d && d > Date.parse(cmp.checked) + 864e5) out.push(`${t.name}: обновился ${new Date(d).toISOString().slice(0, 10)}, а мы сверяли ${cmp.checked}`);
  }
  const known = new Set(['ebadfeeidhnahjigfkafdjbmmdlijhfk',   // Football Spoiler Blocker: счёт матчей, не сюжет
    ...cmp.tools.flatMap((t) => t.stores.map((s) => s.id)), ...ids.targets.map((t) => t.id)]);
  const top = (rank?.results || []).find((x) => x.q === 'spoiler blocker')?.top || [];
  const fresh = top.slice(0, 5).filter((x) => !known.has(x.id)).map((x) => `${x.name} (новый в первой пятёрке поиска магазина)`);
  const age = Math.round((Date.parse(today) - Date.parse(cmp.checked)) / 864e5);
  return { items: [...out, ...fresh], age };
}
export function report(res, st, prev) {
  const ok = res.filter((r) => !r.error), n = ok.filter((r) => r.us).length, was = prev ? prev.answers.filter((r) => r.us).length : null;
  const riv = {}; for (const r of ok) for (const k of r.rivals) riv[k] = (riv[k] || 0) + 1;
  const L = ['🤖 Что ИИ говорит о нас, раз в месяц', ok.length ? `Спросили Gemini ${ok.length} вопросов${ok.every((r) => !r.search) ? ' (отвечал по памяти, без поиска в интернете: новое он узнаёт с опозданием на месяцы)' : ''}: назвал нас в ${n}${was !== null ? ` (в прошлый раз ${was})` : ''}.` : 'Gemini сегодня не ответил, цифр нет.'];
  const top = Object.entries(riv).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} ${v}`); if (top.length) L.push(`Чаще называет: ${top.join(', ')}.`);
  const a = ok.find((r) => r.about); if (a) L.push(`Как пишет о нас: «${a.about}»`);
  if (st.items.length) L.push('', 'Страница сравнения, пора сверить:', ...st.items.map((x) => `- ${x}`)); else L.push('', `Страница сравнения свежая (сверена ${st.age} дн. назад).`);
  L.push('', 'ChatGPT робот спросить не может. Спроси его сам одной фразой и пришли скрин Клоду:', 'best spoiler blocker extension for youtube and reddit');
  return L.join('\n');
}
if (path.resolve(process.argv[1] || '') === path.resolve(new URL(import.meta.url).pathname)) {
  const hist = J('data/ai-check.json', { _note: 'Раз в месяц: называет ли ИИ нас в ответах на обычные вопросы (tools/ai-check.mjs). Ответы ИИ, а не факты.', runs: [] });
  const res = [];
  for (const [lang, q] of QUESTIONS) { const r = KEY ? await ask(q) : { error: 'нет ключа' }; res.push({ lang, q, ...r }); console.log(lang, q, JSON.stringify(r)); if (KEY) await new Promise((s) => setTimeout(s, 4000)); }
  const [head, ...rows] = fs.readFileSync(path.join(ROOT, 'data/store-stats.csv'), 'utf8').trim().split('\n').map((l) => [...l.matchAll(/("([^"]*)"|[^,]*)(,|$)/g)].map((m) => m[2] ?? m[1]));
  const st = stale(J('data/compare.json', { tools: [], checked: TODAY }), rows.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), r[i]]))), J('data/store-rank.json', []).at(-1), J('data/store-ids.json', { targets: [] }));
  const msg = report(res, st, hist.runs.filter((r) => r.answers.some((x) => !x.error)).at(-1));
  fs.mkdirSync(path.join(ROOT, 'out'), { recursive: true }); fs.writeFileSync(path.join(ROOT, 'out/ai-check.txt'), msg); console.log('---\n' + msg);
  if (!DRY) { hist.runs = [...hist.runs.filter((r) => r.date !== TODAY), { date: TODAY, answers: res }].slice(-24); fs.writeFileSync(path.join(ROOT, 'data/ai-check.json'), JSON.stringify(hist, null, 1)); }
}
