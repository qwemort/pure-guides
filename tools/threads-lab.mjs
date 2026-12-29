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
const cand = ['gemini-3.5-flash', 'gemini-3.5-pro', 'gemini-3-flash-preview', 'gemini-3.1-pro-preview', 'gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-flash-latest', 'gemini-pro-latest', 'gemini-3.5-flash-lite', 'gemma-4-31b-it'].filter((m) => names.includes(m));
for (const m of cand) {
  const t0 = Date.now();
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: 'POST', signal: AbortSignal.timeout(120000), headers: { 'x-goog-api-key': K, 'content-type': 'application/json' }, body: JSON.stringify({ systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { temperature: 1, responseMimeType: 'application/json' } }) }).then((x) => x.json());
    const o = (r.candidates?.[0]?.content?.parts || []).filter((x) => !x.thought).map((x) => x.text || '').join('');
    console.log(`\n### ${m} ${((Date.now() - t0) / 1000).toFixed(0)}с`, r.error ? String(r.error.message).slice(0, 160) : '');
    try { for (const v of JSON.parse(o).variants) console.log('•', v.replace(/\n/g, ' / ')); } catch { console.log(o.slice(0, 700)); }
  } catch (e) { console.log(`\n### ${m}`, e.message); }
  await new Promise((r) => setTimeout(r, 4000));
}
for (const model of ['openai/gpt-4.1', 'openai/gpt-5', 'openai/gpt-5-mini', 'openai/gpt-4o', 'deepseek/DeepSeek-V3-0324', 'xai/grok-3', 'mistral-ai/mistral-medium-2505']) {
  try {
    const r = await fetch('https://models.github.ai/inference/chat/completions', { method: 'POST', signal: AbortSignal.timeout(90000), headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify({ model, messages: [{ role: 'system', content: sys }, { role: 'user', content: user }] }) });
    const raw = await r.text(); let o = ''; try { o = JSON.parse(raw).choices[0].message.content; } catch { o = raw.slice(0, 160); }
    console.log(`\n### ${model} HTTP ${r.status}\n${o.replace(/\\n/g, ' / ').slice(0, 1100)}`);
  } catch (e) { console.log(`\n### ${model}`, e.message); }
}
// v2
