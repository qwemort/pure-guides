// Проверка tools/ai-check.mjs без сети: node tools/ai-check-test.mjs
import { read, stale, report } from './ai-check.mjs';
let ok = 0, bad = 0; const t = (n, c) => { if (c) ok++; else { bad++; console.log('✗ ' + n); } };
t('нас назвали', read('Try **Pure Spoiler Blocker** for Chrome. Also Spoiler Slayer.').us && read('Pure Spoiler Blocker is free. X.').about === 'Pure Spoiler Blocker is free.');
t('магазинное имя', read('Spoiler Blocker — Pure Mute for Games').us && read('see mutespoilers.com').us);
t('не мы', !read('A pure joy: use any spoiler blocker you like').us && !read('GTA 6 Spoiler Blocker works').us);
t('конкуренты', read('SpoilerProtection 2.0 and Spoilerproof').rivals.join() === 'Spoiler Protection,Spoilerproof');
t('источник', read('x', ['mutespoilers.com', 'reddit.com']).cited);
const cmp = { checked: '2026-12-29', tools: [{ name: 'Pure', ours: true, stores: [{ store: 'chrome', id: 'a' }] }, { name: 'B', stores: [{ store: 'chrome', id: 'b' }] }] };
const s = stale(cmp, [{ store: 'chrome', id: 'a', updated: 'January 20, 2027' }, { store: 'chrome', id: 'b', updated: 'January 20, 2027' }], { results: [{ q: 'spoiler blocker', top: [{ id: 'a', name: 'A' }, { id: 'n', name: 'Новый' }] }] }, { targets: [] }, '2027-02-02');
t('устарело: чужой обновился, свой не считается', s.items.length === 2 && s.items[0].startsWith('B:') && s.items[1].startsWith('Новый') && s.age === 35);
t('отчёт', /назвал нас в 1 \(в прошлый раз 0\)/.test(report([{ us: true, rivals: [], about: 'x' }], { items: [], age: 3 }, { answers: [{ us: false }] })) && /не ответил/.test(report([{ error: 'x' }], { items: [], age: 3 })));
t('отчёт: честно, что без поиска', /по памяти/.test(report([{ us: false, rivals: [], search: false }], { items: [], age: 3 })) && !/по памяти/.test(report([{ us: false, rivals: [], search: true }], { items: [], age: 3 })));
console.log(`ИИ о нас: ${ok} ок, ${bad} плохо`); process.exit(bad ? 1 : 0);
