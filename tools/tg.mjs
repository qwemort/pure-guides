// Telegram с кнопками (Антон 28.11.2026: «одной кнопкой замержи»). Секреты: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID.
// Как модуль: import { send, edit, answer, updates } from './tg.mjs'
// Как команда: node tools/tg.mjs send <файл-с-текстом> '<кнопки JSON>'
//   кнопки: [[{"text":"✅ Замержить","callback_data":"mg:12"},{"text":"🔎 Посмотреть","url":"https://..."}]]
// Без секретов тихо ничего не делает: уведомление не должно ломать работу роботов.
import fs from 'node:fs';

const { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT } = process.env;
export const ready = () => Boolean(TOKEN && CHAT);
export const owner = () => String(CHAT || '');

async function api(method, body, ms = 30000) {
  if (!TOKEN) return { ok: false, description: 'нет TELEGRAM_BOT_TOKEN' };
  for (let i = 1; i <= 4; i++) {
    try {
      const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(ms), body: JSON.stringify(body) }).then((x) => x.json());
      if (r.ok || !/too many|retry|timeout|gateway|internal|bad gateway/i.test(r.description || '')) return r;
      await new Promise((s) => setTimeout(s, (r.parameters?.retry_after || 5 * i) * 1000));
    } catch (e) {
      if (i === 4) return { ok: false, description: String(e.message || e) };
      await new Promise((s) => setTimeout(s, 3000 * i));
    }
  }
  return { ok: false, description: 'не дошло' };
}

const kb = (buttons) => (buttons && buttons.length ? { inline_keyboard: buttons } : { inline_keyboard: [] });
export async function send(text, buttons) {
  if (!ready()) { console.log('tg: нет секретов, пропуск'); return null; }
  const r = await api('sendMessage', { chat_id: CHAT, text: String(text).slice(0, 4000), disable_web_page_preview: true, reply_markup: kb(buttons) });
  if (!r.ok) console.log(`tg: ${r.description}`);
  return r.ok ? r.result.message_id : null;
}
export async function edit(messageId, text, buttons = []) {
  if (!ready() || !messageId) return null;
  return api('editMessageText', { chat_id: CHAT, message_id: messageId, text: String(text).slice(0, 4000), disable_web_page_preview: true, reply_markup: kb(buttons) });
}
export async function answer(callbackId, text) {
  if (!TOKEN || !callbackId) return null;
  return api('answerCallbackQuery', { callback_query_id: callbackId, text: String(text || '').slice(0, 190) }, 10000);
}
// Длинный опрос: ждёт нажатий до timeout секунд. offset подтверждает уже обработанные.
export async function updates(offset, timeout = 50) {
  const r = await api('getUpdates', { offset, timeout, allowed_updates: ['callback_query', 'chat_member'] }, (timeout + 15) * 1000);
  if (!r.ok) throw new Error(r.description || 'getUpdates не ответил');
  return r.result || [];
}

// 01.12.2026 Антон: «чтобы бот писал в Telegram по-русски, а не на английском». Английские фразы (заметки фактов, причины) переводит Gemini;
// не вышло или нет ключа: шлём как было, уведомление не должно ломаться.
async function ruText(text) {
  const eng = (text.match(/[A-Za-z][A-Za-z'’-]+/g) || []).length;
  if (eng < 6 || !process.env.GEMINI_API_KEY) return text;
  try {
    const { gemini } = await import('./lib/spoiler-guard.mjs');
    const out = await gemini('Переведи на русский все английские фразы и предложения в этом служебном сообщении. НЕ меняй: эмодзи, числа, даты, ссылки, адреса сайтов, имена файлов и slug, названия тайтлов (фильмов, игр, сериалов, аниме), названия площадок и брендов, типы фактов в виде кода (leak, release_country и т.п. оставь, но после них можно не добавлять пояснений), переносы строк и общую структуру. Верни только готовый текст, без пояснений и без обрамляющих кавычек.', text, { json: false });
    return out && out.length > text.length * 0.4 ? out : text;
  } catch (e) { console.log(`tg: перевод на русский не вышел (${e.message.slice(0, 80)}), шлю как есть`); return text; }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop()) && process.argv[2] === 'send') {
  const text = fs.readFileSync(process.argv[3], 'utf8').trim();
  let buttons = [];
  try { buttons = JSON.parse(process.argv[4] || '[]'); } catch { console.log('tg: кнопки не читаются, шлю без них'); }
  if (text) await send(await ruText(text), buttons);
}
