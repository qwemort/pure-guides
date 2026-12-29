// Перевод постов украинского Threads на английский аккаунт (GitHub Models), текстовые посты.
//   node tools/translate-threads.mjs                 по умолчанию черновик: ничего не публикует
//   node tools/translate-threads.mjs --last 5        черновик по последним 5 постам (без записи состояния)
//   node tools/translate-threads.mjs --publish       публикует новые посты на английский аккаунт
//   node tools/translate-threads.mjs --publish --last 2   разово опубликовать N последних постов (уже опубликованные пропускает)
// Секреты: THREADS_TOKEN (укр.), THREADS_TOKEN_EN (англ.). Перевод: сначала Google Gemini (бесплатный ключ GEMINI_API_KEY из AI Studio), потом GitHub Models.
// Состояние: data/threads-en-done.json. Первый запуск запоминает время и ничего не переводит из старого.
// Посты с одной картинкой переводятся и публикуются с той же картинкой. Пропускает: видео и карусели, ответы (их API не отдаёт в списке), посты по правилам skip_regex, уже обработанные.
import fs from 'node:fs'; import path from 'node:path';
import { hidden, pollOk, pollParam, topicOk } from './lib/brain.mjs';   // 29.12: тема, опрос и скрытый текст, как у украинского
import { splitLink } from './split-link.mjs';   // ссылки — в первый комментарий (24.11)
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'threads-en.json'), 'utf8'));
const G = process.env.THREADS_API_BASE || 'https://graph.threads.net/v1.0';
const A = process.argv.slice(2);
const PUBLISH = A.includes('--publish');
const li = A.indexOf('--last'); const LAST = li >= 0 ? Math.max(1, +A[li + 1] || 5) : 0;
const { THREADS_TOKEN: TU, THREADS_TOKEN_EN: TE, GITHUB_TOKEN: GH, GEMINI_API_KEY: GK } = process.env;
const ENDPOINTS = process.env.MODELS_API_URL ? [process.env.MODELS_API_URL] : ['https://models.github.ai/inference/chat/completions', 'https://models.inference.ai.azure.com/chat/completions'];
fs.mkdirSync(path.join(ROOT, 'out'), { recursive: true });
const draft = [];
const say = (s) => { console.log(s); draft.push(s); };
const done = () => fs.writeFileSync(path.join(ROOT, 'out', 'threads-en-draft.md'), draft.join('\n') + '\n');
if (!TU) { say('нет THREADS_TOKEN: пропуск'); done(); process.exit(0); }
if (PUBLISH && !TE) { say('нет THREADS_TOKEN_EN: публикация невозможна'); done(); process.exit(0); }

const call = async (url, opt = {}) => {
  const r = await fetch(url, opt); const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(`${r.status} ${JSON.stringify(j.error || j).slice(0, 300)}`);
  return j;
};
const get = (token, p, q = {}) => call(`${G}/${p}?${new URLSearchParams({ ...q, access_token: token })}`);
const post = (token, p, q) => call(`${G}/${p}?${new URLSearchParams({ ...q, access_token: token })}`, { method: 'POST' });

const SYSTEM = `You translate short social media posts from Ukrainian into English for the personal Threads account of a solo developer who builds a spoiler-blocking browser extension.
Keep the voice: casual, short lines, same line breaks, dry humor. Start with a lowercase letter, usually no period at the end. Keep the emoji that are in the source, add none, no hashtags.
Never use dashes as punctuation (use a comma or a period). Keep the product name Pure Spoiler Blocker and write 'gta 6' in lowercase. Write dates in English style like 'nov 14' (never 14.11), and keep the quotation marks around button names. Do not add, remove or change facts, numbers or links.
Output only the translation, nothing else.`;
const SHOTS = [
  ['це моє розширення, я його сам зробив 😅 безкоштовне, розмиває спойлери на ютубі, реддіті і в Х. можна вибрати гру, серіал чи аніме',
   'this is my extension, i made it myself 😅 free, blurs spoilers on youtube, reddit and x. you can pick a game, a show or an anime'],
  ['а від яких спойлерів вас найбільше бісить? у мене гта і аніме', "which spoilers annoy you the most? for me it's gta and anime"],
];
async function translate(text) {
  const msgs = [{ role: 'system', content: SYSTEM }];
  for (const [u, e] of SHOTS) msgs.push({ role: 'user', content: u }, { role: 'assistant', content: e });
  msgs.push({ role: 'user', content: text });
  const errs = [];
  if (GK) for (const model of CFG.gemini_models) for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((x) => setTimeout(x, 8000 * attempt));
    try {
      const body = { systemInstruction: { parts: [{ text: SYSTEM }] }, generationConfig: { temperature: 0.3 },
        contents: msgs.slice(1).map((x) => ({ role: x.role === 'assistant' ? 'model' : 'user', parts: [{ text: x.content }] })) };
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', signal: AbortSignal.timeout(40000), headers: { 'x-goog-api-key': GK, 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const raw = await r.text(); let j = {}; try { j = JSON.parse(raw); } catch {}
      if (r.status === 503 || r.status === 429) { errs.push(`gemini ${model}: HTTP ${r.status}, повтор`); continue; }
      if (!r.ok) throw new Error(`HTTP ${r.status} ${raw.replace(/\s+/g, ' ').slice(0, 200)}`);
      const out = (j.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('').trim();
      if (out) return out;
      errs.push(`gemini ${model}: пустой ответ ${raw.replace(/\s+/g, ' ').slice(0, 150)}`); break;
    } catch (e) { errs.push(`gemini ${model}: ${e.message.slice(0, 220)}`); break; }
  }
  if (GK && !globalThis.__listed) {   // один раз за запуск: какие модели Gemini доступны этому ключу (помогает подобрать имя)
    globalThis.__listed = true;
    try {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': GK }, signal: AbortSignal.timeout(30000) });
      const j = await r.json();
      const names = (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m) => m.name.replace('models/', ''));
      errs.push('доступные модели Gemini: ' + names.filter((n) => /flash|lite|gemma/i.test(n)).join(', '));
    } catch (e) { errs.push('список моделей Gemini: ' + e.message); }
  }
  if (!GH && !GK) throw new Error('нет ни GEMINI_API_KEY, ни GITHUB_TOKEN');
  for (const url of GH ? ENDPOINTS : []) for (const model0 of CFG.models) {   // пробуем по очереди, пока кто-то не вернёт текст
    const model = url.includes('azure.com') ? model0.replace(/^openai\//, '') : model0;   // у старого шлюза имена без «openai/»
    try {
      const r = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(45000), headers: { authorization: `Bearer ${GH}`, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ model, messages: msgs, temperature: 0.3 }) });
      const raw = await r.text(); let j = {}; try { j = JSON.parse(raw); } catch {}
      if (!r.ok || j.error) throw new Error(`HTTP ${r.status} ${raw.slice(0, 200)}`);
      if (!j.choices) throw new Error(`HTTP ${r.status} ${r.headers.get('content-type')} тело: ${raw.slice(0, 120) || '(пусто)'}`);
      const c = j.choices[0]?.message?.content;
      const out = (Array.isArray(c) ? c.map((x) => x.text || '').join('') : c || '').trim();
      if (out) return out;
      errs.push(`${url.split('/')[2]} ${model}: пустой ответ`);
    } catch (e) { errs.push(`${url.split('/')[2]} ${model}: ${e.message.replace(/\s+/g, ' ').slice(0, 200)}`); }
  }
  throw new Error('\n  ' + errs.join('\n  '));
}
function check(src, en) {
  if (!en) return 'пустой перевод';
  if (/[—–]/.test(en)) return 'длинное тире в переводе';
  const urls = (s) => (s.match(/https?:\/\/\S+/g) || []).sort().join('|');
  if (urls(src) !== urls(en)) return 'ссылки в переводе не совпали с оригиналом';
  if (/[а-яіїєґ]/i.test(en)) return 'в переводе остались украинские буквы';
  if ((en + (CFG.suffix || '')).length > CFG.max_len) return `длиннее ${CFG.max_len} символов`;
  return '';
}

const stateFile = path.join(ROOT, 'data', 'threads-en-done.json');
const st = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : null;
const save = (s) => fs.writeFileSync(stateFile, JSON.stringify(s, null, 2) + '\n');

const me = await get(TU, 'me', { fields: 'id,username' });
const list = (await get(TU, `${me.id}/threads`, { fields: 'id,text,timestamp,media_type,media_url', limit: '25' })).data || [];
say(`# Перевод Threads: укр. @${me.username} → англ. (${PUBLISH ? 'ПУБЛИКАЦИЯ' : 'черновик, ничего не публикуется'})`);

if (!st && !LAST) {
  save({ since: new Date().toISOString(), done: {} });
  say('Первый запуск: запомнил время, старые посты не трогаю. Переводиться будут только посты, вышедшие после этого момента.');
  done(); process.exit(0);
}
const since = st ? new Date(st.since).getTime() : 0;
const state = st || { since: new Date().toISOString(), done: {} };
const skipRe = (CFG.skip_regex || []).map((r) => new RegExp(r, 'i'));
let queue = list.filter((m) => LAST ? !(PUBLISH && state.done[m.id]) : (new Date(m.timestamp).getTime() > since && !state.done[m.id]));
if (LAST) queue = queue.slice(0, LAST);
queue.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
if (!queue.length) { say('Новых постов нет.'); done(); process.exit(0); }

let me_en = null;
// оформление украинского поста (опрос, скрытый текст, тема) лежит в data/post-learn.json: переносим его и в английский
const LEARN = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'post-learn.json'), 'utf8')).posts || []; } catch { return []; } })();
for (const m of queue) {
  const head = `\n## ${m.timestamp} (${m.id})`;
  const reason = m.media_type && !['TEXT_POST', 'IMAGE'].includes(m.media_type) ? `пропуск: пост с медиа (${m.media_type}), поддерживаются текст и одна картинка`
    : m.media_type === 'IMAGE' && !m.media_url ? 'пропуск: у картинки нет media_url'
    : !m.text ? 'пропуск: нет текста' : skipRe.some((r) => r.test(m.text)) ? 'пропуск: правило skip_regex (пост бота)' : '';
  say(head);
  if (reason) { say(reason); if (!LAST) state.done[m.id] = { skipped: reason }; continue; }
  say(`UA${m.media_type === 'IMAGE' ? ' (+картинка)' : ''}: ${m.text}`);
  let en;
  const look = LEARN.find((x) => x.threads_id === m.id) || {};
  const src = look.marked || m.text;   // ||скрытое|| переводим вместе с рисками, чтобы знать, что прятать
  try { en = await translate(src); } catch (e) { say(`ошибка перевода: ${e.message}`); continue; }
  if (look.marked && !/\|\|[^|]+\|\|/.test(en)) en = en.replaceAll('||', '');   // перевод потерял риски: выйдет обычным текстом
  const bad = check(src, en);
  if (bad) { say(`EN (отклонён: ${bad}): ${en}`); if (!LAST) state.done[m.id] = { skipped: bad }; continue; }
  const final = en + (CFG.suffix || '');
  say(`EN: ${final}`);
  const extra = {}; const sp = splitLink(final); const hid = hidden(sp.body);   // в самом посте ссылок нет; место скрытого текста — по итоговому тексту
  if (hid.entities.length) extra.text_entities = JSON.stringify(hid.entities);
  if (topicOk(look.topic_en)) extra.topic_tag = topicOk(look.topic_en);
  if (pollOk(look.poll) && m.media_type !== 'IMAGE') try {
    const o = (await translate(look.poll.join('\n'))).split('\n').map((x) => x.trim()).filter(Boolean);
    if (o.length === look.poll.length && pollOk(o)) { extra.poll_attachment = pollParam(o); delete extra.text_entities; say(`опрос: ${o.join(' | ')}`); } else say('варианты опроса не перевелись как надо, выйдет без опроса');
  } catch (e) { say(`опрос: ${e.message.slice(0, 120)}`); }
  if (PUBLISH) {
    try {
      me_en ||= await get(TE, 'me', { fields: 'id,username' });
      const base = m.media_type === 'IMAGE' ? { media_type: 'IMAGE', image_url: m.media_url, text: hid.text } : { media_type: 'TEXT', text: hid.text };
      if (m.media_type === 'IMAGE') delete extra.text_entities;
      let c; try { c = await post(TE, `${me_en.id}/threads`, { ...base, ...extra }); }
      catch (e) { if (!Object.keys(extra).length) throw e; say(`оформление не принято (${e.message.slice(0, 120)}), публикую просто текст`); c = await post(TE, `${me_en.id}/threads`, base); }
      await new Promise((s) => setTimeout(s, 30000));
      const p = await post(TE, `${me_en.id}/threads_publish`, { creation_id: c.id });
      // ссылки: из перевода и из своего комментария под украинским постом → первым комментарием под английским
      let links = sp.links;
      try {
        const rep = (await get(TU, `${m.id}/replies`, { fields: 'id,text,username' })).data || [];
        for (const r of rep) if (r.username === me.username) links = links.concat(splitLink(r.text || '').links);
      } catch { /* нет доступа к ответам — только ссылки из перевода */ }
      links = [...new Set(links)].filter((l) => !/\bt\.me\//i.test(l));   // 29.12: украинский тг-канал англоязычным не нужен
      if (links.length) try {
        await new Promise((s) => setTimeout(s, 10000));
        const rc = await post(TE, `${me_en.id}/threads`, { media_type: 'TEXT', text: links.join('\n'), reply_to_id: p.id });
        await new Promise((s) => setTimeout(s, 20000));
        await post(TE, `${me_en.id}/threads_publish`, { creation_id: rc.id });
        say(`ссылка в комментарии: ${links.join(' ')}`);
      } catch (e) { say(`ссылку в комментарий добавить не удалось: ${e.message}`); }
      state.done[m.id] = { en_id: p.id, at: new Date().toISOString() };
      say(`опубликовано на @${me_en.username}: ${p.id}`);
      save(state);
    } catch (e) { say(`ошибка публикации: ${e.message}`); }
  }
}
if (!LAST || PUBLISH) save(state);
if (PUBLISH && TE) {
  try { const rf = await call(`https://graph.threads.net/refresh_access_token?grant_type=th_refresh_token&access_token=${encodeURIComponent(TE)}`);
    if (rf.access_token && rf.access_token !== TE) fs.writeFileSync(path.join(ROOT, 'out', 'new-token-en.txt'), rf.access_token); } catch (e) { say(`продление токена EN: ${e.message}`); }
}
done();
