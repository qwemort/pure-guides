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
// пункты по фактам
const T = { slug: 'demon-slayer', media: 'anime', names: { en: 'Demon Slayer' }, release: {}, intel: { threat: { first_out: '2028-01-01' }, facts: [
  { type: 'platform_later', date: '2026-07-28', place: 'Japan', note: 'Infinity Castle streaming release in Japan.' },
  { type: 'world_premiere', date: '2026-12-14', place: 'Los Angeles', note: 'World premiere is scheduled for December 14' },
  { type: 'platform_later', date: '2026-10-20', place: 'Crunchyroll', note: 'Streams on Crunchyroll' }] } };
let items = factItems([T], {});
ok(items.length === 2, 'два сомнительных факта (страна вместо платформы; год спорит с прогнозом)', items.map((i) => i.reasons));
ok(items.every((i) => /^[0-9a-f]{10}$/.test(i.id)), 'id пунктов — 10 знаков');
ok(factItems([T], { [items[0].sig]: { decision: 'keep', date: today } }).length === 1, 'ответ «оставить» запомнен — второй раз не спрашивает');
ok(items[0].key === factKey('demon-slayer', T.intel.facts[0]), 'ключ факта совпадает с ключом для кнопки');
// статус: «не знаю» — спросить снова через 4 недели
const R = { slug: 'x', media: 'tv', names: { en: 'X' } };
ok(runItem(R, {}) !== null, 'статус не найден — спрашиваем');
ok(runItem(R, { 'run|x': { decision: 'unknown', date: today } }) === null, '«не знаю» сегодня — не спрашиваем');
ok(runItem(R, { 'run|x': { decision: 'unknown', date: '2026-01-01' } }) !== null, '«не знаю» давно — спрашиваем снова');
ok(runItem(R, { 'run|x': { decision: 'run', date: '2026-01-01' } }) === null, 'ответил — больше не спрашиваем');
// текст для Антона: только по-русски (кроме названий тайтлов и цитаты новости в кавычках), кнопки влезают
items = [...factItems([T], {}), runItem(R, {})];
const m = render(items, { place: { Japan: 'Япония', 'Los Angeles': 'Лос-Анджелес' }, note: { 'Infinity Castle streaming release in Japan.': 'Выход «Infinity Castle» на стриминге в Японии.' } });
const rest = m.text.replace(/«[^»]*»/g, '').replace(/Demon Slayer|\bX\b/g, '');
ok(!/[A-Za-z]{3,}/.test(rest), 'в сообщении нет английских слов', rest.match(/[A-Za-z]{3,}.{0,30}/g));
ok(m.buttons.flat().every((b) => Buffer.byteLength(b.callback_data) <= 64), 'кнопки влезают в лимит Telegram (64 байта)');
ok(m.buttons.length === items.length, 'у каждого пункта своя строка кнопок');
ok(m.text.includes('Япония') && !m.text.includes('Japan,'), 'страна в тексте по-русски');
ok(ruDate('2026-07-28') === '28 июля 2026' && ruDate('') === 'без даты', 'дата по-русски');
console.log(`доктор данных: ${fail ? 'ЕСТЬ ОШИБКИ' : 'все проверки прошли'}`);
process.exit(fail ? 1 : 0);
