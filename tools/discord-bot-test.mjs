// Проверка Discord-бота без Discord: подставные ответы API, подпись подменена. node tools/discord-bot-test.mjs
import fs from 'node:fs';
import { ruleBody, stateOf, MESSAGE, COMMANDS } from './lib/discord-rule.mjs';
// у Discord (Rust) \b знает все алфавиты, в JS только латиницу — для проверки делаем \b как в Rust
const rust = (r) => new RegExp(r.replace(/\\b/g, '(?:(?<=[\\p{L}\\p{N}_])(?![\\p{L}\\p{N}_])|(?<![\\p{L}\\p{N}_])(?=[\\p{L}\\p{N}_]))'), 'iu');
let fail = 0; const ok = (c, m, x) => { console.log((c ? '  ok  ' : '  FAIL ') + m + (c ? '' : ' — ' + JSON.stringify(x))); if (!c) fail++; };
const titles = JSON.parse(fs.readFileSync(process.argv[2] || 'dist/discord/titles.json', 'utf8'));
ok(titles.length > 30, 'тайтлов для бота много', titles.length);
ok(titles.every((t) => Object.values(t.rx).every((r) => r.length <= 260) && Object.values(t.kw).every((k) => k.every((w) => w.length <= 60))), 'все фильтры в лимитах Discord');
ok(titles.every((t) => Object.keys(t.rx).join() === 'en' || (t.rx.ru && t.rx.uk && t.rx.pl && t.rx['pt-BR'])) && titles.filter((t) => t.rx.ru).length >= 70, 'у всех тайтлов есть ru, uk, pl, pt-BR (кроме страниц только на английском)');
ok(MESSAGE.length <= 150, 'текст автору ≤150', MESSAGE.length);
ok(COMMANDS.every((c) => c.name.length <= 32 && c.description.length <= 100 && (c.options || []).every((o) => o.description.length <= 100 && (o.choices || []).every((x) => x.name.length <= 100))), 'команды в лимитах');
// Rust-regex Discord не знает lookaround и обратных ссылок
ok(titles.every((t) => Object.values(t.rx).every((r) => !/\(\?[=!<]|\\[1-9]/.test(r))), 'regex без lookaround');
ok(titles.every((t) => Object.values(t.rx).every((r) => { try { new RegExp(r, 'iu'); return true; } catch { return false; } })), 'regex собираются');
const av = titles.find((t) => t.slug === 'avengers-doomsday');
ok(av && new RegExp(av.rx.en, 'i').test('in avengers doomsday thor dies at the end'), 'спойлер Мстителей ловится');
for (const [l, txt] of [['ru', 'короче тор умирает в конце'], ['uk', 'локі помирає наприкінці'], ['pl', 'thor umiera na końcu'], ['pt-BR', 'thor morre no final']]) ok(rust(av.rx[l]).test(txt), `${l}: «${txt}» ловится`);
ok(!rust(av.rx.ru).test('жду мстителей судный день, взял билеты') && !rust(av.rx.ru).test('торговля упала, спойлер'), 'ru: обычный разговор проходит');
ok(av && !new RegExp(av.rx.en, 'i').test('cant wait for avengers doomsday tickets'), 'обычный разговор проходит');
// ревью 11.12: имя внутри чужого слова не ловится
const fp = [['avengers-doomsday', 'the author died last year'], ['ink', 'I think the ending was great'], ['black-clover', 'my pasta recipe is a spoiler'], ['dune-part-three', 'Australia death toll']];
for (const [sl, txt] of fp) { const t = titles.find((x) => x.slug === sl); ok(!t || !new RegExp(t.rx.en, 'i').test(txt), 'не ложное срабатывание: ' + txt); }
ok(av && new RegExp(av.rx.en, 'i').test('Thor died!'), '«Thor died!» ловится');
ok(titles.every((t) => Object.values(t.rx).every((r) => !/\\[wW]/.test(r))), 'без тяжёлых \\w/\\W (предел размера у Discord)');
const b = ruleBody([{ slug: av.slug, mode: 's' }, { slug: titles[0].slug, mode: 'e' }], titles, ['123']).body;
ok(b.trigger_metadata.regex_patterns.length === 1 && b.trigger_metadata.keyword_filter.length === titles[0].kw.en.length && b.exempt_channels[0] === '123', 'тело правила');
ok(JSON.stringify(stateOf(b)) === JSON.stringify([{ slug: av.slug, mode: 's', lang: 'en' }, { slug: titles[0].slug, mode: 'e', lang: 'en' }]), 'состояние читается из правила');
ok(stateOf({ trigger_metadata: { allow_list: ['mutespoilers:x:s'] } })[0].lang === 'en', 'старая метка без языка = английский');
ok(ruleBody(titles.slice(0, 11).map((t) => ({ slug: t.slug, mode: 's' })), titles).error, '11 тайтлов «только спойлеры» — понятная ошибка');
ok(ruleBody([], titles).empty, 'пусто — правило удаляется');

// сам обработчик: подпись верна (подмена), Discord отвечает как настоящий
const calls = []; let rules = [];
globalThis.fetch = async (u, o = {}) => {
  const url = String(u), m = o.method || 'GET';
  calls.push([m, url.replace('https://discord.com/api/v10', ''), o.body ? JSON.parse(o.body) : null]);
  const res = (st, j) => ({ ok: st < 300, status: st, text: async () => (j === undefined ? '' : JSON.stringify(j)), json: async () => j });
  if (/auto-moderation\/rules$/.test(url) && m === 'GET') return res(200, rules);
  if (/auto-moderation\/rules$/.test(url) && m === 'POST') { const r = { id: 'r1', creator_id: '1581049047458906235', ...JSON.parse(o.body) }; rules = [...rules, r]; return res(200, r); }
  if (/auto-moderation\/rules\/r1$/.test(url) && m === 'PATCH') { rules = rules.map((r) => r.id === 'r1' ? { ...r, ...JSON.parse(o.body) } : r); return res(200, rules.find((r) => r.id === 'r1')); }
  if (/auto-moderation\/rules\/mod$/.test(url)) { calls.push(['TOUCHED-MOD']); return res(200, {}); }
  if (/auto-moderation\/rules\/r1$/.test(url) && m === 'DELETE') { rules = rules.filter((r) => r.id !== 'r1'); return res(204); }
  return res(200, {});
};
const realVerify = crypto.subtle.verify.bind(crypto.subtle), realImport = crypto.subtle.importKey.bind(crypto.subtle);
crypto.subtle.importKey = async () => ({}); crypto.subtle.verify = async () => true;
const { onRequestPost } = await import('../functions/discord/interactions.js');
const env = { DISCORD_BOT_TOKEN: 'x', ASSETS: { fetch: async () => ({ ok: true, json: async () => titles }) } };
const send = async (i) => { const w = []; const r = await onRequestPost({ request: new Request('https://mutespoilers.com/discord/interactions', { method: 'POST', headers: { 'X-Signature-Ed25519': 'a'.repeat(128), 'X-Signature-Timestamp': String(Math.floor(Date.now() / 1000)) }, body: JSON.stringify(i) }), env, waitUntil: (p) => w.push(p) }); await Promise.all(w); return r.json(); };
ok((await send({ type: 1 })).type === 1, 'PING');
// правило модератора с тем же именем — не наше, не трогаем
rules = [{ id: 'mod', name: 'MuteSpoilers', trigger_type: 1, creator_id: '42', trigger_metadata: { keyword_filter: ['badword'], allow_list: [] }, exempt_channels: [] }];
const ac = await send({ type: 4, data: { name: 'protect', options: [{ name: 'title', value: 'aveng', focused: true }] } });
ok(ac.type === 8 && ac.data.choices.some((c) => c.value === 'avengers-doomsday'), 'подсказка находит Мстителей', ac);
const acRu = await send({ type: 4, data: { name: 'protect', options: [{ name: 'title', value: 'мстители', focused: true }] } });
ok(acRu.data.choices.some((c) => c.value === 'avengers-doomsday'), 'подсказка находит «мстители» по-русски', acRu);
const r1 = await send({ type: 2, guild_id: 'g1', guild_locale: 'ru', token: 't', data: { name: 'protect', options: [{ name: 'title', value: 'avengers-doomsday' }, { name: 'spoilers_channel', value: '555' }] } });
ok(r1.type === 4 && !r1.data.flags, '/protect отвечает сразу и публично', r1);
const post = calls.find((c) => c[0] === 'POST' && c[1].endsWith('/rules'));
ok(post && post[2].trigger_metadata.regex_patterns.includes(av.rx.en) && post[2].trigger_metadata.regex_patterns.includes(av.rx.ru) && post[2].exempt_channels[0] === '555' && post[2].actions[0].metadata.custom_message === MESSAGE, 'правило создано: английский + язык сервера (ru)', post && post[2].trigger_metadata.allow_list);
ok(/Русский/.test(r1.data.content) && /protected from \*\*Avengers: Doomsday\*\*/.test(r1.data.content) && /<#555>/.test(r1.data.content) && !calls.some((c) => c[1].includes('/webhooks/')), 'ответ модератору в том же запросе', r1.data);
await send({ type: 2, guild_id: 'g1', token: 't', data: { name: 'protect', options: [{ name: 'title', value: titles[0].slug }, { name: 'mode', value: 'e' }] } });
{ const r1 = rules.find((r) => r.id === 'r1'); ok(rules.filter((r) => r.id === 'r1').length === 1 && r1.trigger_metadata.allow_list.length === 3 && r1.trigger_metadata.keyword_filter.length > 0, 'второй тайтл добавлен в то же правило', r1); }
const st = await send({ type: 2, guild_id: 'g1', token: 't', data: { name: 'status' } });
ok(st.type === 4 && st.data.flags === 64 && /Avengers/.test(st.data.content), '/status видит только спросивший и показывает тайтлы', st);
await send({ type: 2, guild_id: 'g1', token: 't', data: { name: 'unprotect', options: [{ name: 'title', value: 'avengers-doomsday' }] } });
await send({ type: 2, guild_id: 'g1', token: 't', data: { name: 'unprotect', options: [{ name: 'title', value: titles[0].slug }] } });
ok(!rules.some((r) => r.id === 'r1') && rules.some((r) => r.id === 'mod'), 'снято всё — наше правило удалено, правило модератора на месте');
ok(!calls.some((c) => c[0] === 'TOUCHED-MOD'), 'правило модератора не меняли');
const envEmpty = { ...env };
open: {
  const w = []; const { onRequestPost: h } = await import('../functions/discord/interactions.js?empty');
  const r = await h({ request: new Request('https://mutespoilers.com/discord/interactions', { method: 'POST', headers: { 'X-Signature-Ed25519': 'a'.repeat(128), 'X-Signature-Timestamp': String(Math.floor(Date.now() / 1000)) }, body: JSON.stringify({ type: 2, guild_id: 'g1', token: 't', data: { name: 'unprotect', options: [{ name: 'title', value: 'x' }] } }) }), env: { DISCORD_BOT_TOKEN: 'x', ASSETS: { fetch: async () => ({ ok: false }) } }, waitUntil: (p) => w.push(p) });
  const j = await r.json(); ok(j.type === 4 && /updating/.test(j.data.content), 'список не загрузился — «попробуйте позже», правило не трогаем', j);
}
const dm = await send({ type: 2, token: 't', data: { name: 'protect', options: [] } });
ok(dm.type === 4 && dm.data.flags === 64, 'в личке — подсказка добавить на сервер');
crypto.subtle.verify = realVerify; crypto.subtle.importKey = realImport;
const bad = await onRequestPost({ request: new Request('https://x/discord/interactions', { method: 'POST', headers: { 'X-Signature-Ed25519': 'a'.repeat(128), 'X-Signature-Timestamp': String(Math.floor(Date.now() / 1000)) }, body: '{"type":1}' }), env, waitUntil() {} });
ok(bad.status === 401, 'чужая подпись — отказ');
console.log(fail ? `\nПРОВАЛ: ${fail}` : '\nDiscord-бот: все проверки прошли');
process.exit(fail ? 1 : 0);
