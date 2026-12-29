// Разовая проверка (29.12.2026): какие модели пишут посты лучше. Ничего не публикует.
const K = process.env.GEMINI_API_KEY;
const j = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=300', { headers: { 'x-goog-api-key': K } }).then((r) => r.json());
const names = (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m) => m.name.replace('models/', ''));
console.log('МОДЕЛИ', names.join(', '));
const sys = `Ти пишеш короткі пости в Threads від імені Антона, українця, 20 з чимось років. Він сам зробив безкоштовне розширення від спойлерів. Гумор сухий, розмовний, все з маленької літери, 1-3 короткі строки, до 90 знаків.
Його пости, які злетіли:
[10003] поставив розширення, яке прибирає спойлери. норм гта 6?
[3163] вітаю з передзавантаженнями ГТА 6 / сукі((
[1941] найбільший спойлер серіалу «гаррі поттер» вийшов у 1997 році / і все одно 25 грудня хтось напише в коментах «БЕЗ СПОЙЛЕРІВ!!!»
[558] а я в гта 6 зіграю років через 5, мені вже можна спойлерити / ви коли?
[485] 18 грудня в один день месники і дюна 3 / хто що перше дивиться?
[301] друг, який вже подивився месників / я нічого не скажу / просто готуйся / ну ти побачиш / ДУЖЕ побачиш / / все, ясно, хтось помер
Не злетіли: [71] від якого спойлера в інтернеті досі болить найбільше | [39] ютуб знає що ти чекаєш серіал тому старанно ставить на прев'ю головний сюрприз з найбільшими літерами
Без тире, хештегів, посилань, без подробиць сюжету. Не кажи, що ти дивився. Поверни JSON {"variants":["...", ... 6 штук]}`;
const user = 'Привід: «Месники: Судний день» і «Дюна 3» вийшли 18 грудня (11 днів тому), серіал «Гаррі Поттер» іде з 25 грудня. Напиши 6 різних постів, кожен іншого типу: діалог, парадокс, питання «або-або», зізнання, реакція, порівняння.';
const cand = ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-4-argon', 'gemini-4-carbon', 'gemini-4-hydrogen', 'gemini-4-neon', 'gemini-helium'].filter((m) => names.includes(m));
console.log(names.slice(-14).join(', '));
for (const m of cand) {
  const t0 = Date.now();
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: 'POST', signal: AbortSignal.timeout(120000), headers: { 'x-goog-api-key': K, 'content-type': 'application/json' }, body: JSON.stringify({ systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { temperature: 1, responseMimeType: 'application/json' } }) }).then((x) => x.json());
    const o = (r.candidates?.[0]?.content?.parts || []).filter((x) => !x.thought).map((x) => x.text || '').join('');
    console.log(`\n### ${m} ${((Date.now() - t0) / 1000).toFixed(0)}с`, r.error ? String(r.error.message).slice(0, 160) : `ответ модели: ${r.modelVersion}, лимит/токены ${JSON.stringify(r.usageMetadata || {}).slice(0, 200)}`);
    try { for (const v of JSON.parse(o).variants) console.log('•', v.replace(/\n/g, ' / ')); } catch { console.log(o.slice(0, 700)); }
  } catch (e) { console.log(`\n### ${m}`, e.message); }
  await new Promise((r) => setTimeout(r, 4000));
}

import fs from 'node:fs';
const P = JSON.parse(fs.readFileSync('data/_lab-posts.json', 'utf8'));
const rank = (a) => { const s = a.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]); const r = []; for (let i = 0; i < s.length;) { let j = i; while (j < s.length && s[j][0] === s[i][0]) j++; for (let k = i; k < j; k++) r[s[k][1]] = (i + j - 1) / 2; i = j; } return r; };
const corr = (a, b) => { const x = rank(a), y = rank(b), n = x.length, mx = x.reduce((p, c) => p + c, 0) / n, my = y.reduce((p, c) => p + c, 0) / n; let u = 0, v = 0, w = 0; for (let i = 0; i < n; i++) { u += (x[i] - mx) * (y[i] - my); v += (x[i] - mx) ** 2; w += (y[i] - my) ** 2; } return u / Math.sqrt(v * w); };
const NEW = `Ти прогнозуєш, скільки переглядів набере пост у Threads маленького українського акаунта (55 підписників, усі перегляди дають рекомендації незнайомим людям). Що показали 166 постів цього акаунта: короткі (до 60 знаків) набирають удвічі більше за довгі; про конкретний відомий фільм/гру, на яку всі чекають, краще, ніж «про спойлери взагалі»; жива реакція на подію, парадокс чи жарт краще за корисну пораду; згадка «на моїй сторінці», «в тг каналі» не злітала жодного разу; одне й те саме питання щоразу слабше; пости, на які хочеться відповісти одним рядком, краще.\nПоверни JSON {"scores":[{"i":0,"views":число}]} для кожного поста.`;
for (const m of ['gemini-3.8-flash', 'gemini-3-flash-preview'].filter((m) => names.includes(m))) {
  let seed = 11; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const sh = [...P].sort(() => rnd() - .5); const KF = 6; const pred = new Map();
  for (let k = 0; k < KF; k++) {
    const test = sh.filter((_, i) => i % KF === k), train = sh.filter((_, i) => i % KF !== k).sort((a, b) => b.v - a.v);
    const ex = `\nРеальні пости і їхні перегляди:\n${[...train.slice(0, 12), ...train.filter((_, i) => i % 6 === 3).slice(0, 8), ...train.slice(-8)].map((x) => `[${x.v}] ${x.text.replace(/\n/g, ' / ').slice(0, 200)}`).join('\n')}`;
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: 'POST', signal: AbortSignal.timeout(150000), headers: { 'x-goog-api-key': K, 'content-type': 'application/json' }, body: JSON.stringify({ systemInstruction: { parts: [{ text: NEW + ex }] }, contents: [{ role: 'user', parts: [{ text: 'Пости:\n' + test.map((x, i) => `${i}. ${x.text.replace(/\n/g, ' / ').slice(0, 260)}`).join('\n') }] }], generationConfig: { responseMimeType: 'application/json' } }) }).then((x) => x.json());
      if (r.error) { console.log(m, k, r.error.message.slice(0, 200)); continue; }
      const o = (r.candidates?.[0]?.content?.parts || []).filter((x) => !x.thought).map((x) => x.text || '').join('');
      for (const s of JSON.parse(o).scores || []) if (test[s.i]) pred.set(test[s.i].id, Math.log10(1 + (+s.views || 0)));
    } catch (e) { console.log(m, k, e.message.slice(0, 100)); }
    await new Promise((r) => setTimeout(r, 9000));
  }
  const A = P.filter((x) => pred.has(x.id)); if (!A.length) continue;
  const s = [...A].sort((a, b) => pred.get(b.id) - pred.get(a.id)); const md = (l) => { const z = l.map((x) => x.v).sort((a, b) => a - b); return z[z.length >> 1]; }; const q = Math.ceil(s.length / 4);
  console.log(`ПРОГНОЗ ${m}: n=${A.length} связь ${corr(A.map((x) => pred.get(x.id)), A.map((x) => x.v)).toFixed(2)} | лучшая четверть ${md(s.slice(0, q))}, худшая ${md(s.slice(-q))}`);
}
