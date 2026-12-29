// Cloudflare Pages Function: форма /request/ и страница /bye/ (после удаления расширения) -> Telegram Антону.
// Секреты в настройках Pages: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, TURNSTILE_SECRET.
// Проверка безопасности 29.12.2026: запрос без Origin раньше проходил (скрипт мог слать что угодно), размер верился заголовку,
// без секрета Turnstile проверка молча пропускалась, частоту никто не ограничивал.
const HOSTS = ['https://mutespoilers.com', 'https://mutespoilers.pages.dev'];
const MAX = 20000;
const KIND = { add: 'Добавить тайтл', date: 'Неверная дата', spoiler: 'Спойлер в списке' };
const BYE = { much: 'прятал лишнее', miss: 'пропускал спойлеры', slow: 'сайт тормозил или сломался', done: 'уже посмотрел', other: 'другое' };
const LANGS = ['en', 'ru', 'uk', 'pl', 'pt-BR', 'fr', 'es', 'de', 'it', 'tr', 'ja', 'ko', 'zh-CN'];

// Не чаще n раз за 10 минут с одного адреса. Адрес не храним: ключ — отпечаток, живёт 10 минут в кэше Cloudflare.
async function tooMany(ip, what, n) {
  if (typeof caches === 'undefined' || !caches.default) return false;
  try {
    const day = new Date().toISOString().slice(0, 10);
    const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${day}|${what}|${ip}`)))].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
    const key = new Request(`https://mutespoilers.com/__limit/${h}`);
    const used = Number(await (await caches.default.match(key))?.text() || 0);
    if (used >= n) return true;
    await caches.default.put(key, new Response(String(used + 1), { headers: { 'cache-control': 'max-age=600' } }));
  } catch { /* ограничитель не должен ломать форму */ }
  return false;
}

export async function onRequestPost({ request, env }) {
  const wantsJson = (request.headers.get('Accept') || '').includes('application/json');
  let page = '/request/';
  const back = (ok, status) => wantsJson ? new Response(JSON.stringify({ ok }), { status: status || (ok ? 200 : 400), headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } })
    : Response.redirect(new URL(`${page}?${ok ? 'ok' : 'err'}=1`, request.url).toString(), 303);
  // Только с нашего сайта. Браузер всегда ставит Origin на POST, поэтому нет заголовка = не браузер.
  if (!HOSTS.includes(request.headers.get('Origin') || '')) return back(false, 403);
  if (Number(request.headers.get('Content-Length') || 0) > MAX) return back(false, 413);
  let f;
  try {
    const raw = await request.arrayBuffer();   // настоящий размер, а не тот, что написан в заголовке
    if (raw.byteLength > MAX) return back(false, 413);
    f = await new Response(raw, { headers: { 'content-type': request.headers.get('Content-Type') || '' } }).formData();
  } catch { return back(false); }
  const get = (k, n) => { const v = f.get(k); return (typeof v === 'string' ? v : '').trim().slice(0, n); };
  if (get('website', 10)) return back(true);                       // ловушка для ботов
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return back(false, 503);
  const ip = request.headers.get('CF-Connecting-IP') || '';
  const kind = get('kind', 20), lang = LANGS.includes(get('lang', 8)) ? get('lang', 8) : '?';
  let text;
  if (kind === 'bye') {   // одно нажатие без Turnstile, поэтому свободного текста тут нет: только причина из списка
    page = '/bye/';
    const reason = BYE[get('reason', 20)];
    if (!Object.hasOwn(BYE, get('reason', 20)) || !reason) return back(false);
    if (await tooMany(ip, 'bye', 3)) return back(true);            // повтор с того же адреса: человеку «спасибо», Антону не шлём
    text = `👋 Удалили расширение: ${reason}\nязык: ${lang}`;
  } else {
    const title = get('title', 120);
    if (!title) return back(false);
    if (!env.TURNSTILE_SECRET) return back(false, 503);            // нет ключа = нет защиты от спама = не принимаем
    if (await tooMany(ip, 'request', 6)) return back(false, 429);
    const v = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: get('cf-turnstile-response', 4000), remoteip: ip }) }).then((r) => r.json()).catch(() => ({}));
    if (!v.success) return back(false);
    text = `mutespoilers · ${Object.hasOwn(KIND, kind) ? KIND[kind] : 'Заявка'}\n${title}\n${get('message', 1000)}\nязык: ${lang}`;
  }
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, disable_web_page_preview: true }),
  }).catch(() => null);
  return back(!!(r && r.ok), r && r.ok ? 200 : 502);
}
