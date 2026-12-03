#!/usr/bin/env node
// Самопроверка доктора данных (03.12.2026): статусы, пункты для Антона, память ответов, текст ТОЛЬКО по-русски, кнопки влезают в Telegram.
// Выход 1 = доктор сломан. Запускается в data-doctor.yml перед работой.
import { sameTitle, stateFromEpisodes, guardEnded, factItems, runItem, render, factKey, itemId, ruDate } from './data-doctor.mjs';
let fail = 0;
const ok = (c, what, x) => { if (!c) { fail++; console.log(`✗ ${what}${x !== undefined ? ' → ' + JSON.stringify(x) : ''}`); } };
// статусы из AniList / TVmaze
for (const [s, want] of [['RELEASING', 'ongoing'], ['NOT_YET_RELEASED', 'upcoming'], ['FINISHED', 'ended'], ['HIATUS', 'ongoing'], ['Running', 'ongoing'],
  ['Ended', 'ended'], ['In Development', 'upcoming'], ['To Be Determined', 'ongoing'], ['что-то новое', null]]) ok(stateFromEpisodes({ status: s }) === want, `статус ${s} → ${want}`, stateFromEpisodes({ status: s }));
ok(stateFromEpisodes(null) === null, 'нет данных — нет статуса');
ok(sameTitle('JoJo: Steel Ball Run', "JoJo's Bizarre Adventure: Steel Ball Run"), 'JoJo находится на AniList по словам');
ok(!sameTitle('Chainsaw Man', 'Fire Force'), 'чужое аниме не совпадает');
ok(sameTitle('Harry Potter', 'Harry Potter'), 'точное совпадение');
// «закончился» только без свежих/будущих фактов (франшиза)
const today = new Date().toISOString().slice(0, 10);
const soon = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10);
ok(guardEnded({ intel: { facts: [{ date: soon }] } }, 'ended') === 'ongoing', 'есть будущий факт — не «закончился»');
ok(guardEnded({ intel: { facts: [{ date: '2023-01-01' }] } }, 'ended') === 'ended', 'старые факты — «закончился»');
ok(guardEnded({ intel: { facts: [] } }, 'ongoing') === 'ongoing', 'идёт остаётся идёт');
// 03.12: то, что раньше спрашивали у Антона и было ему непонятно, доктор решает сам — вопросов по этим фактам нет
const T = { slug: 'demon-slayer', media: 'anime', names: { en: 'Demon Slayer' }, release: {}, intel: { threat: { first_out: '2028-01-01' }, facts: [
  { type: 'platform_later', date: '2026-07-28', place: 'Japan', note: 'Infinity Castle streaming release in Japan.' },
  { type: 'release_country', date: '', place: 'Japan', note: 'One Piece Film: God Valley opens in Japan next summer' },
  { type: 'platform_later', date: '2026-10-20', place: 'Crunchyroll', note: 'Streams on Crunchyroll' }] } };
ok(factItems([T], {}).length === 0, 'по «стране вместо платформы» и «фильму у сериала» Антона не спрашиваем', factItems([T], {}).map((i) => i.reasons));
ok(factKey('demon-slayer', T.intel.facts[0]) === 'demon-slayer|platform_later|2026-07-28|japan', 'ключ факта для кнопки');
// если вопрос всё же будет (новое правило «держать») — текст простой и по-русски
const items0 = [{ id: itemId('fact|x'), sig: 'fact|x', kind: 'fact', slug: 'demon-slayer', name: 'Demon Slayer', key: 'k', fact: T.intel.facts[0], reasons: ['непонятно, на какой платформе вышло в «Japan»'] }];
// статус: «не знаю» — спросить снова через 4 недели
const R = { slug: 'x', media: 'tv', names: { en: 'X' } };
ok(runItem(R, {}) !== null, 'статус не найден — спрашиваем');
ok(runItem(R, { 'run|x': { decision: 'unknown', date: today } }) === null, '«не знаю» сегодня — не спрашиваем');
ok(runItem(R, { 'run|x': { decision: 'unknown', date: '2026-01-01' } }) !== null, '«не знаю» давно — спрашиваем снова');
ok(runItem(R, { 'run|x': { decision: 'run', date: '2026-01-01' } }) === null, 'ответил — больше не спрашиваем');
// текст для Антона: только по-русски (кроме названий тайтлов и цитаты новости в кавычках), кнопки влезают
let items = [...items0, runItem(R, {})];
const m = render(items, { place: { Japan: 'Япония', 'Los Angeles': 'Лос-Анджелес' }, note: { 'Infinity Castle streaming release in Japan.': 'Выход «Infinity Castle» на стриминге в Японии.' } });
const rest = m.text.replace(/«[^»]*»/g, '').replace(/Demon Slayer|\bX\b/g, '');
ok(!/[A-Za-z]{3,}/.test(rest), 'в сообщении нет английских слов', rest.match(/[A-Za-z]{3,}.{0,30}/g));
ok(m.buttons.flat().every((b) => Buffer.byteLength(b.callback_data) <= 64), 'кнопки влезают в лимит Telegram (64 байта)');
ok(m.buttons.length === items.length, 'у каждого пункта своя строка кнопок');
ok(m.text.includes('Япония') && !/\bJapan\b/.test(m.text.replace(/«новость[^»]*»/g, '')), 'страна в тексте по-русски', m.text);
ok(m.text.includes('На сайте:') && m.text.includes('Сомневаюсь:') && m.text.includes('Убрать эту строку с сайта?'), 'вопрос по шаблону: что на сайте → почему сомневаюсь → что сделать');
ok(ruDate('2026-07-28') === '28 июля 2026' && ruDate('') === 'без даты', 'дата по-русски');
console.log(`доктор данных: ${fail ? 'ЕСТЬ ОШИБКИ' : 'все проверки прошли'}`);
process.exit(fail ? 1 : 0);
