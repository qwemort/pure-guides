// Разовая проверка (29.12.2026): умеет ли ИИ-критик угадывать, какой пост наберёт больше. Старая рубрика против «угадай по просмотрам».
import fs from 'node:fs';
import { gemini } from './lib/spoiler-guard.mjs';
const P = JSON.parse(fs.readFileSync('data/_lab-posts.json', 'utf8'));
const rank = (a) => { const s = a.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]); const r = []; for (let i = 0; i < s.length;) { let j = i; while (j < s.length && s[j][0] === s[i][0]) j++; for (let k = i; k < j; k++) r[s[k][1]] = (i + j - 1) / 2; i = j; } return r; };
const corr = (a, b) => { const x = rank(a), y = rank(b), n = x.length, mx = x.reduce((p, c) => p + c, 0) / n, my = y.reduce((p, c) => p + c, 0) / n; let u = 0, v = 0, w = 0; for (let i = 0; i < n; i++) { u += (x[i] - mx) * (y[i] - my); v += (x[i] - mx) ** 2; w += (y[i] - my) ** 2; } return u / Math.sqrt(v * w); };
let seed = 11; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const sh = [...P].sort(() => rnd() - .5); const K = 6; const folds = Array.from({ length: K }, (_, k) => sh.filter((_, i) => i % K === k));
const OLD = `Ти суворий редактор Threads-акаунта українця Антона. Оціни кожен пост від 1 до 10: human (звучить як живий Антон), funny (смішно або чіпляє), clear (зрозуміло без контексту), noad (не схоже на рекламу). Поверни JSON {"scores":[{"i":0,"human":n,"funny":n,"clear":n,"noad":n}]}`;
const FACTS = `Що показали 166 постів цього акаунта: короткі (до 60 знаків) набирають удвічі більше за довгі; про конкретний відомий фільм/гру, на яку всі чекають, краще, ніж «про спойлери взагалі»; жива реакція на подію, парадокс чи жарт краще за корисну пораду; згадка «на моїй сторінці», «в тг каналі» не злітала жодного разу; одне й те саме питання щоразу слабше; пости, на які хочеться відповісти одним рядком, краще.`;
async function run(name, sys, score, { temp = 0, shots = false, times = 1 } = {}) {
  const pred = new Map();
  for (let t = 0; t < times; t++) for (let k = 0; k < K; k++) {
    const test = folds[k]; const train = folds.filter((_, i) => i !== k).flat().sort((a, b) => b.v - a.v);
    const ex = shots ? `\nРеальні пости цього акаунта і скільки вони набрали переглядів:\n${[...train.slice(0, 12), ...train.filter((_, i) => i % 6 === 3).slice(0, 8), ...train.slice(-8)].map((x) => `[${x.v}] ${x.text.replace(/\n/g, ' / ').slice(0, 200)}`).join('\n')}` : '';
    const order = [...test].sort(() => rnd() - .5);
    try { const r = JSON.parse(await gemini(sys + ex, `Пости:\n${order.map((x, i) => `${i}. ${x.text.replace(/\n/g, ' / ').slice(0, 260)}`).join('\n')}`, { temperature: temp })); for (const s of r.scores || []) if (order[s.i]) pred.set(order[s.i].id, (pred.get(order[s.i].id) || 0) + score(s)); } catch (e) { console.log(name, 'ошибка', e.message.slice(0, 120)); }
    await new Promise((r) => setTimeout(r, 5000));
  }
  const A = P.filter((x) => pred.has(x.id)); const p = A.map((x) => pred.get(x.id)), v = A.map((x) => x.v); const s = [...A].sort((a, b) => pred.get(b.id) - pred.get(a.id)); const m = (l) => { const z = l.map((x) => x.v).sort((a, b) => a - b); return z[z.length >> 1]; }; const q = Math.ceil(s.length / 4);
  console.log(`${name}: n=${A.length} связь с просмотрами ${corr(p, v).toFixed(2)} | медиана: лучшая четверть ${m(s.slice(0, q))}, худшая ${m(s.slice(-q))}`);
}
console.log('постов', P.length);
await run('старый критик', OLD, (s) => s.human * 1.5 + s.funny + s.clear + s.noad);
await run('старый: только funny', OLD, (s) => s.funny);
const NEW = `Ти прогнозуєш, скільки переглядів набере пост у Threads маленького українського акаунта (55 підписників, усі перегляди дають рекомендації незнайомим людям). ${FACTS}\nПоверни JSON {"scores":[{"i":0,"views":число}]} для кожного поста.`;
await run('прогноз, без примеров', NEW, (s) => Math.log10(1 + (+s.views || 0)));
await run('прогноз + 28 реальных примеров', NEW, (s) => Math.log10(1 + (+s.views || 0)), { shots: true });
await run('прогноз + примеры, 3 прогона', NEW, (s) => Math.log10(1 + (+s.views || 0)), { shots: true, times: 3, temp: .7 });
// простые числа для сравнения
const L = (x) => x.text.length; console.log(`просто короче = лучше: ${corr(P.map((x) => -L(x)), P.map((x) => x.v)).toFixed(2)}`);
