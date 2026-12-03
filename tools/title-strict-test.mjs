#!/usr/bin/env node
// Самопроверка строгой проверки нового тайтла (tools/lib/title-strict.mjs), 03.12.2026. Каждая ошибка обязана ловиться, хороший тайтл — проходить.
// Выход 1 = проверка ослепла или придирается. Запускает site/check.py (R24) перед каждой выкладкой.
import { kindOf, runAtBirth, duplicates, languageProblems, wordsProblems, strictCheck } from './lib/title-strict.mjs';
let fail = 0;
const ok = (c, what, x) => { if (!c) { fail++; console.log(`✗ ${what}${x !== undefined ? ' → ' + JSON.stringify(x) : ''}`); } };
// A. вид
ok(kindOf({ media: 'movies' }, ['Q20650540']).media === 'anime', 'аниме-фильм из Wikidata → аниме');
ok(kindOf({ media: 'movies' }, ['Q202866'], ['Q17']).media === 'anime', 'японский анимационный фильм → аниме');
ok(kindOf({ media: 'movies' }, ['Q202866'], ['Q30']).media === 'movies', 'американский мультфильм остаётся фильмом');
ok(/короткометражка/.test(kindOf({ media: 'movies' }, ['Q11424', 'Q24862']).error || ''), 'короткометражка не берётся');
ok(/документальный/.test(kindOf({ media: 'movies' }, ['Q93204']).error || ''), 'документалка не берётся');
ok(/спецвыпуск/.test(kindOf({ media: 'tv' }, ['Q1261214']).error || ''), 'телеспецвыпуск не берётся');
ok(!kindOf({ media: 'movies' }, ['Q11424']).error, 'обычный фильм проходит');
// B. статус
ok(runAtBirth({ date: '2026-12-20', src: 'wikidata' }, '2026-12-03')?.state === 'upcoming', 'дата впереди — «ещё не вышел»');
ok(runAtBirth({ date: '', src: 'anilist' }, '2026-12-03')?.state === 'ongoing', 'AniList «выходит» — «идёт»');
ok(runAtBirth({ date: '2026-11-01', src: 'wikidata' }, '2026-12-03') === null, 'прошедшая дата — статус не выдумываем');
// C. дубли
const cat = [{ slug: 'dune-part-three', media: 'movies', names: { en: 'Dune: Part Three' }, wikidata: 'Q1' }, { slug: 'attack-on-titan', media: 'anime', names: { en: 'Attack on Titan' } }];
ok(duplicates({ anilist: 5 }, { slug: 'x', names: { en: 'X' } }, cat, new Set([5])).errors.length === 1, 'AniList-тайтл уже на сайте — дубль');
ok(duplicates({ qid: 'Q1' }, { slug: 'x', names: { en: 'X' } }, cat).errors.length === 1, 'Wikidata уже на сайте — дубль');
ok(duplicates({}, { slug: 'aot-game', names: { en: 'Attack on Titan 3' } }, cat).warns.length === 1, 'похожее название другого вида — предупреждение Антону');
ok(duplicates({}, { slug: 'x', names: { en: 'Blue Lock' } }, cat).warns.length === 0, 'чужое название — без предупреждения');
// E. языки
const UK = 'Фільм «Чорна куля» виходить у грудні. Що заглушити, щоб не побачити спойлерів у стрічці, і чого не ловить жоден фільтр.';
const RU = 'Фильм «Чёрный шар» выходит в декабре. Что заглушить, чтобы не увидеть спойлеры в ленте, и чего не ловит ни один фильтр.';
ok(languageProblems('uk', UK, 'Чорна куля', 'La bola negra').length === 0, 'нормальный украинский проходит');
ok(languageProblems('uk', RU, 'Чорна куля', 'La bola negra').length > 0, 'русский текст вместо украинского ловится');
ok(languageProblems('uk', UK.replace('стрічці', 'стрічці ы'), 'Чорна куля').some((x) => /русские буквы/.test(x)), 'русская «ы» в украинском ловится');
ok(languageProblems('ru', RU, 'Чёрный шар').length === 0, 'нормальный русский проходит');
ok(languageProblems('ru', RU + ' Їжак', 'Чёрный шар').some((x) => /украинские буквы/.test(x)), 'украинская буква в русском ловится');
ok(languageProblems('pl', 'Film «La bola negra» wychodzi w grudniu. Co wyciszyć, żeby nie zobaczyć spoilerów.', 'La bola negra').length === 0, 'нормальный польский проходит');
ok(languageProblems('pl', 'Фильм выходит', 'X').length > 0, 'кириллица в польском ловится');
ok(languageProblems('ru', 'Фильм выходит в декабре, and the reviews will go live before the release of this film to you and your friends.', 'X').some((x) => /английские куски/.test(x)), 'непереведённый английский кусок ловится');
// D. слова
const names = { en: 'La bola negra', ru: 'Чёрный шар', uk: 'Чорна куля' };
ok(wordsProblems('uk', ['чорна куля', 'чорна куля спойлер', 'чорна куля фінал'], names).length === 0, 'нормальные слова проходят');
ok(wordsProblems('uk', ['чорна куля'], names).some((x) => /меньше трёх/.test(x)), 'меньше трёх слов ловится');
ok(wordsProblems('en', ['la bola negra', 'la bola negra ending', 'ending'], names).some((x) => /без названия/.test(x)), 'слово без названия ловится');
ok(wordsProblems('en', ['la bola negra', 'la bola negra spoilers', 'la bola negra who dies'], names).some((x) => /про сюжет/.test(x)), 'сюжетное слово ловится');
ok(wordsProblems('uk', ['чорна куля', 'чорна куля спойлеры', 'чорна куля фінал'], names).some((x) => /чужой азбуке/.test(x)), 'русское слово в украинском списке ловится');
// целиком: хороший тайтл проходит
const T = { slug: 'la-bola-negra', media: 'movies', legacy: { kind: 'film' }, names: { en: 'La bola negra', ru: 'Чёрный шар (фильм, 2026)', uk: 'Чорна куля', pl: 'La bola negra', 'pt-BR': 'La bola negra' },
  texts: { en: { desc: 'La bola negra comes out in December.', lead: 'La bola negra is based on a play, so the story is already online. What to mute and what no filter catches.', why_h: 'Why', why: '<p>a</p><p>b</p>' },
    ru: { desc: 'Чёрный шар выходит в декабре.', lead: 'Фильм «Чёрный шар» снят по пьесе, поэтому сюжет уже в сети. Что заглушить и чего не ловит ни один фильтр.', why_h: 'Почему', why: '<p>а</p><p>б</p>' },
    uk: { desc: 'Чорна куля виходить у грудні.', lead: UK, why_h: 'Чому', why: '<p>а</p><p>б</p>' },
    pl: { desc: 'La bola negra wychodzi w grudniu.', lead: 'Film powstał na podstawie sztuki, więc fabuła jest już w sieci. Co wyciszyć i czego nie złapie żaden filtr.', why_h: 'Dlaczego', why: '<p>a</p><p>b</p>' },
    'pt-BR': { desc: 'La bola negra estreia em dezembro.', lead: 'O filme é baseado numa peça, então a história já está na internet. O que silenciar e o que nenhum filtro pega.', why_h: 'Por quê', why: '<p>a</p><p>b</p>' } },
  words: { en: { basic: ['la bola negra', 'la bola negra spoilers', 'la bola negra ending'] }, ru: { basic: ['чёрный шар', 'чёрный шар спойлеры', 'чёрный шар концовка'] },
    uk: { basic: ['чорна куля', 'чорна куля спойлер', 'чорна куля фінал'] }, pl: { basic: ['la bola negra', 'la bola negra spoilery', 'la bola negra zakończenie'] },
    'pt-BR': { basic: ['la bola negra', 'la bola negra spoilers', 'la bola negra final'] } } };
const r = strictCheck({ c: { media: 'movies', date: '2026-12-16', src: 'wikidata', qid: 'Q9' }, t: T, catalog: cat, anilistIds: new Set(), classes: ['Q11424'], countries: ['Q29'], today: '2026-12-03', langs: ['en', 'pt-BR', 'pl', 'ru', 'uk'] });
ok(r.errors.length === 0, 'хороший тайтл проходит строгую проверку', r.errors);
ok(r.run?.state === 'upcoming' && r.passed.includes('5 языков') && r.passed.includes('слова'), 'у хорошего тайтла статус и список пройденного', r);
const bad = strictCheck({ c: { media: 'movies', date: '2026-12-16', src: 'wikidata' }, t: { ...T, texts: { ...T.texts, uk: { ...T.texts.uk, lead: RU, desc: RU } } }, catalog: cat, classes: [], countries: [], today: '2026-12-03', langs: ['en', 'pt-BR', 'pl', 'ru', 'uk'] });
ok(bad.errors.some((x) => /^uk:/.test(x)), 'русский текст на украинской странице — тайтл не проходит', bad.errors);
console.log(`строгая проверка тайтла: ${fail ? 'ЕСТЬ ОШИБКИ' : 'все проверки прошли'}`);
process.exit(fail ? 1 : 0);
