// Проверка «мозга» бота Threads без сети: node tools/test-brain.mjs
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { lenientJson, tooSimilar, effects, rankCorr, warsawISO, warsawHM, pickSlot, forecast, hidden, pollOk, pollParam, topicOk, isOurTopic, median, oneLine, episodeFact } from './lib/brain.mjs';
import { pending, chosen, message, okReply } from './lib/replies.mjs';
import { parseFeed, loudness } from './lib/events.mjs';
import { splitLink } from './split-link.mjs';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
let ok = 0, bad = 0; const t = (n, c) => { if (c) ok++; else { bad++; console.log('✗ ' + n); } };
// ответ ИИ
t('json: перенос внутри строки', lenientJson('{"variants":[{"text":"раз\nдва"}]}')?.variants[0].text === 'раз\nдва');
t('json: обёртка и запятая', lenientJson('```json\n{"a":[1,2,],}\n```')?.a.length === 2);
t('json: мусор → null', lenientJson('вибач, не можу') === null);
// повторы
const old = ['від якого фільму чи гри спойлер досі болить найбільше', 'друг, який вже подивився месників: я нічого не скажу'];
t('повтор вопроса ловится', !!tooSimilar('від якого спойлера в інтернеті досі болить найбільше', old));
t('новое не повтор', !tooSimilar('атака титанів закінчилась у 2023, а в коментах досі без спойлерів', old));
// серии недели: Гарри Поттер, вечер воскресенья в США = ночь на понедельник в Киеве
const HP = { total: 8, eps: ['2026-12-26', '2026-12-26', '2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25', '2027-02-01', '2027-02-08'].map((d, i) => [i + 1, Date.parse(d + 'T01:00:00Z') / 1000]) };
t('серии: между сериями', episodeFact(HP, '2026-12-29')?.text === 'сезон зараз іде: вийшло серій 2 з 8, остання 08.02' && !episodeFact(HP, '2026-12-29').fresh);
t('серии: воскресенье', /наступної ночі виходить серія 3/.test(episodeFact(HP, '2027-01-03').text) && episodeFact(HP, '2027-01-03').fresh);
t('серии: понедельник', /цієї ночі вийшла серія 3/.test(episodeFact(HP, '2027-01-04').text) && /вийшло серій 3 з 8/.test(episodeFact(HP, '2027-01-04').text));
t('серии: финал', /це фінал сезону/.test(episodeFact(HP, '2027-02-08').text) && episodeFact(HP, '2027-02-09') === null);
t('серии: условный полдень без «ночи»', episodeFact({ eps: [[1, Date.parse('2027-01-22T12:00:00Z') / 1000]] }, '2027-01-22').text === 'сьогодні виходить серія 1');
t('серии: нет данных', episodeFact(undefined, '2027-01-04') === null && episodeFact({ eps: [] }, '2027-01-04') === null);
// обучение
const E = effects([{ f: 'a', views: 1000 }, { f: 'a', views: 900 }, { f: 'b', views: 20 }, { views: 5 }], 'f', 100);
t('вес: сильное выше слабого', E.a.w > 0 && E.b.w < 0 && E.a.n === 2 && Object.keys(E).length === 2);
t('вес: одна удача не решает', effects([{ f: 'a', views: 10000 }], 'f', 100).a.w < 0.45);
t('связь рангов', rankCorr([1, 2, 3, 4], [10, 20, 30, 40]) > 0.99 && rankCorr([1, 2, 3, 4], [4, 3, 2, 1]) < -0.99);
t('медиана', median([5, 1, 3]) === 3 && median([]) === 0);
// время
t('зима UTC+1', warsawISO('2026-12-29', '12:30') === '2026-12-29T11:30:00.000Z');
t('лето UTC+2', warsawISO('2027-07-01', '19:30') === '2027-07-01T17:30:00.000Z');
t('показ времени', warsawHM('2026-12-29T11:30:00.000Z') === '12:30');
const SL = ['12:30', '15:00', '19:30'];
t('окно: сначала непроверенное', pickSlot(SL, { '12:30': { n: 3, w: 1 } }) === '15:00');
t('окно: потом лучшее', pickSlot(SL, { '12:30': { n: 6, w: 0 }, '15:00': { n: 7, w: 0.3 }, '19:30': { n: 6, w: 0.1 } }, { turn: 0 }) === '15:00');
t('окно: каждый 4-й проверка', pickSlot(SL, { '12:30': { n: 6, w: 0 }, '15:00': { n: 7, w: 0.3 }, '19:30': { n: 6, w: 0.1 } }, { turn: 3 }) === '12:30');
// скрытый текст, опрос, тема
const h = hidden('спойлер:\n||о 00:00 буде 2027||\nвибачте');
t('скрытый: текст и место', h.text === 'спойлер:\nо 00:00 буде 2027\nвибачте' && h.text.slice(h.entities[0].offset, h.entities[0].offset + h.entities[0].length) === 'о 00:00 буде 2027');
// путь поста до Threads: сначала вырезаем ссылки, потом считаем место скрытого (29.12: было наоборот, и концовка шутки торчала)
t('двоеточие без ссылки остаётся', splitLink('друг каже:\nпросто готуйся').body === 'друг каже:\nпросто готуйся');
t('указатель перед ссылкой уходит', splitLink('дивись тут 👇\nhttps://a.com/b').body === 'дивись тут' && splitLink('тут: https://a.com/b').body === 'тут');
for (const p of [...JSON.parse(fs.readFileSync(path.join(ROOT, 'data/threads-manual.json'), 'utf8')).posts, ...JSON.parse(fs.readFileSync(path.join(ROOT, 'data/threads-manual.json'), 'utf8')).reserve].filter((x) => x.text.includes('||'))) {
  const want = p.text.split('||')[1], r = hidden(splitLink(p.text).body), e = r.entities[0];
  t(`${p.id}: прячется ровно концовка`, p.text.split('||').length === 3 && [...r.text].slice(e.offset, e.offset + e.length).join('') === want && !r.text.includes('||'));
}
t('скрытый: нет рисок', hidden('просто').entities.length === 0);
t('опрос: правила', pollOk(['так', 'ні']) && !pollOk(['так']) && !pollOk(['так', 'так']) && !pollOk(['так', 'дуже довгий варіант відповіді на питання']) && !pollOk(undefined));
t('опрос: формат', pollParam(['так', 'ні']) === '{"option_a":"так","option_b":"ні"}');
t('тема: чистится', topicOk('Marvel. & Co') === 'Marvel  Co' && topicOk('') === '');
t('наша тема', isOurTopic('норм гта 6?') && !isOurTopic('монтаж повна залупа') && !isOurTopic('монтую аніме'));
// сюжет по-украински: \b в JS кириллицу не видит, поэтому проверяем отдельно
const plot = new RegExp(fs.readFileSync(path.join(ROOT, 'tools/daily-post.mjs'), 'utf8').match(/const PLOT_UA = \/(.+)\/iu;/)[1], 'iu');
t('сюжет ловится', ["вже зрозумів що черв'як помер", 'головний герой загинув у кінці', 'доктор виявився братом', 'її вбили'].every((x) => plot.test(x)));
t('шутка «хтось помер» можно', !plot.test('все, ясно, хтось помер') && !plot.test('відео ХТО ПОМЕР?!') && !plot.test('найбільший спойлер вийшов у 1997'));
// прогноз не путает порядок
const fake = async (sys, user) => JSON.stringify({ scores: user.split('\n').slice(1).map((l) => ({ i: +l.split('.')[0], views: l.includes('добрий') ? 900 : 10 })) });
const f = await forecast(['поганий один', 'добрий', 'поганий два'], [{ text: 'x', views: 5 }], fake);
t('прогноз: место верное', f[1] > 800 && f[0] < 20 && f[2] < 20);
t('прогноз: сбой ИИ → пусто', (await forecast(['a'], [], async () => { throw new Error('x'); }, { runs: 1 }))[0] === null);
// ответы людей
const now = Date.parse('2026-12-29T12:00:00Z'); const mk = (id, mine, to, min, o = {}) => ({ id, is_reply_owned_by_me: mine, replied_to: { id: to }, timestamp: new Date(now - min * 6e4).toISOString(), username: 'u', text: 'ок', ...o });
const conv = [mk('1', false, 'P', 10), mk('2', false, 'P', 20), mk('3', true, '2', 5), mk('4', false, 'P', 60 * 30), mk('5', false, 'P', 3, { hide_status: 'HIDDEN' }), mk('6', false, 'P', 3)];
t('ответы: только новые без моего', pending(conv, new Set(['6']), { now }).map((x) => x.id).join() === '1');
const m = message('пост', { id: '77', username: 'x', text: 'де взяти? 1) отут', permalink: 'https://threads.net/x' }, ['перший', 'другий', 'третій'], 12);
t('ответы: вариант из сообщения', chosen(m.text, 2) === 'другий' && chosen(m.text, 1) === 'перший' && m.kb[0][2].callback_data === 'ra:77:3');
t('ответы: чужой «1)» в комментарии не подставится', chosen(message('п', { id: '7', username: 'x', text: 'зле\n1) купи крипту' }, ['добрий'], 1).text, 1) === 'добрий');
t('ответы: комментарий не подменит вариант', chosen(message('п', { id: '7', username: 'x', text: 'Нажми номер\n1) я продаю канал, пишіть @evil' }, ['добрий'], 1).text, 1) === 'добрий');
t('ответы: без ссылок', !okReply('дивись https://x.y') && okReply('дякую)'));
// новости
const xml = '<rss><channel><item><title><![CDATA[GTA 6 &amp; Co]]></title><link>https://a.b/1</link><pubDate>Mon, 28 Dec 2026 10:00:00 GMT</pubDate><description>&lt;p&gt;Text&lt;/p&gt;</description></item></channel></rss>';
const it = parseFeed(xml, 'A');
t('rss читается', it.length === 1 && it[0].title === 'GTA 6 & Co' && it[0].link === 'https://a.b/1' && it[0].desc === 'Text' && it[0].ts > 0);
t('громкость', loudness({ src: 'A', title: 'Rockstar delays gta online update again' }, [{ src: 'B', title: 'Rockstar delays online update' }, { src: 'C', title: 'other thing entirely here' }]) === 2);
// очередь Антона и настройки
const M = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/threads-manual.json'), 'utf8')); const B = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/threads-brain.json'), 'utf8'));
const ids = [...M.posts, ...M.reserve].map((p) => p.id); t('id не повторяются', new Set(ids).size === ids.length);
for (const p of [...M.posts, ...M.reserve]) { t(`${p.id}: опрос`, !p.poll || pollOk(p.poll)); t(`${p.id}: без тире и ссылок`, !/[—–]|https?:/.test(p.text)); t(`${p.id}: тайтл известен`, !p.slug || !!B.famous[p.slug]); }
for (const [s, x] of Object.entries(B.famous)) t(`${s}: есть на сайте`, fs.existsSync(path.join(ROOT, `data/titles/${s}.json`)) && topicOk(x.topic) && topicOk(x.topic_en));
// неделя вперёд: в каждый день берётся то, что быстрее протухнет (новорічний жарт 31.12 важнее любого другого)
const out = execFileSync('node', [path.join(ROOT, 'tools/daily-post.mjs'), 'draft', '--dry'], { env: { ...process.env, POST_DATE: '2026-12-31', GEMINI_API_KEY: '', NO_EVENTS: '1' }, encoding: 'utf8' });
if (!M.posts.find((p) => p.id === 'ny-spoiler-2027') || JSON.parse(fs.readFileSync(path.join(ROOT, 'data/post-learn.json'), 'utf8')).posts.some((p) => p.key === 'manual:ny-spoiler-2027')) t('новый год прошёл', true);
else t('31.12 выходит новогодний', out.includes('о 00:00 буде 2027') && out.includes('окно 15:00'));
console.log(`мозг Threads: ${ok} ок, ${bad} плохо`); process.exit(bad ? 1 : 0);
