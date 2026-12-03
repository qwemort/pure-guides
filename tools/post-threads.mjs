// Публикация в Threads через официальный API (свой аккаунт, тестер своего приложения Meta).
//   THREADS_TOKEN=... node tools/post-threads.mjs
// Берёт out/post.json (текст + картинка). Потом продлевает токен (живёт 60 дней) и пишет новый
// в out/new-token.txt — workflow сам сохраняет его в Secrets, если задан GH_PAT.
import fs from 'node:fs'; import path from 'node:path';
import { splitLink } from './split-link.mjs';   // ссылку — в первый комментарий (24.11)
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const T = process.env.THREADS_TOKEN;
if (!T) { console.log('нет THREADS_TOKEN — пропуск'); process.exit(0); }
const G = 'https://graph.threads.net/v1.0';
const call = async (url, method = 'GET') => {
  const r = await fetch(url, { method }); const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(`${r.status} ${JSON.stringify(j.error || j).slice(0, 300)}`);
  return j;
};
const pi = process.argv.indexOf('--post');
const post = JSON.parse(fs.readFileSync(pi > 0 ? path.resolve(process.argv[pi + 1]) : path.join(ROOT, 'out', 'post.json'), 'utf8'));
const me = await call(`${G}/me?fields=id,username&access_token=${encodeURIComponent(T)}`);
if (process.argv.includes('--publish')) {
  // картинка должна уже открываться по публичной ссылке (GitHub Pages)
  if (post.image) for (let i = 0; i < 20; i++) { const r = await fetch(post.image, { method: 'HEAD' }); if (r.ok) break; await new Promise((s) => setTimeout(s, 15000)); }
  const { body, links } = splitLink(post.threads);    // в самом посте ссылок нет: Threads режет охват
  const q = post.image ? new URLSearchParams({ media_type: 'IMAGE', image_url: post.image, text: body, access_token: T })
    : new URLSearchParams({ media_type: 'TEXT', text: body, access_token: T });   // пост без картинки (автопосты перед релизами)
  const c = await call(`${G}/${me.id}/threads?${q}`, 'POST');
  await new Promise((s) => setTimeout(s, 35000));
  const p = await call(`${G}/${me.id}/threads_publish?${new URLSearchParams({ creation_id: c.id, access_token: T })}`, 'POST');
  console.log(`опубликовано в Threads @${me.username}: ${p.id}`);
  // 02.12.2026, Антон: «раз в 2-3 поста канал упоминать». Только пост дня (uk), env CHANNEL_EVERY=3:
  // каждый 3-й пост в комментарий добавляется ссылка на Telegram-канал (своя ссылка «threads» — считаем, сколько пришло).
  // 02.12.2026, Антон: «в третс чередуем пост без ссылки, пост с ссылкой» — цель подписки на Антона, а не клики.
  if (process.env.NO_LINKS === '1') { links.length = 0; console.log('сегодня пост без ссылки (чередование)'); }
  // 02.12.2026, Антон: «сначала учить, потом ссылкой гнать в тг» — в день со ссылкой ведём в Telegram-канал, а не на сайт
  if (process.env.LINK_TO_CHANNEL === '1') {
    let tg = ''; try { tg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'channel-links.json'), 'utf8')).threads || ''; } catch {}
    const ct = process.env.CHANNEL_TEXT || '';   // 03.12: свой текст комментария у постов Антона из очереди ({link} = ссылка)
    if (tg) { links.length = 0; links.push(ct.includes('{link}') ? ct.replace('{link}', tg) : `у тг каналі бот пише, коли починаються спойлери і як їх прибрати: ${tg}`); console.log('ссылка ведёт в канал'); }
  }
  const every = Number(process.env.CHANNEL_EVERY || 0);
  if (every > 0 && process.env.NO_LINKS !== '1' && process.env.LINK_TO_CHANNEL !== '1') {
    const cf = path.join(ROOT, 'queue', 'channel-mention.json');
    let n = 0; try { n = JSON.parse(fs.readFileSync(cf, 'utf8')).n || 0; } catch {}
    n++; fs.mkdirSync(path.dirname(cf), { recursive: true }); fs.writeFileSync(cf, JSON.stringify({ n }) + '\n');
    let tg = ''; try { tg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'channel-links.json'), 'utf8')).threads || ''; } catch {}
    if (tg && n % every === 0) { links.push(`а ще є тг канал, там бот пише, коли починаються спойлери: ${tg}`); console.log('в комментарий добавлен канал'); }
  }
  if (links.length) {
    // 30.11.2026, Антон: ссылка — НЕ сразу, а комментарием через 30 минут (алгоритм Threads режет охват постов со ссылкой).
    // Кладём задание в queue/pending-links/; комментарий публикует tools/post-link-replies.mjs (робот tg-inbox, раз в 10 минут).
    const dir = path.join(ROOT, 'queue', 'pending-links');
    fs.mkdirSync(dir, { recursive: true });
    const delay = Number(process.env.LINK_DELAY_MIN || 30);
    fs.writeFileSync(path.join(dir, `${p.id}.json`), JSON.stringify({ reply_to: p.id, text: links.join('\n'), due: new Date(Date.now() + delay * 60e3).toISOString() }) + '\n');
    console.log(`ссылка уйдёт комментарием через ${delay} мин.`);
  }
  let link = ''; try { link = (await call(`${G}/${p.id}?fields=permalink&access_token=${encodeURIComponent(T)}`)).permalink || ''; } catch {}
  fs.writeFileSync(path.join(ROOT, 'out', 'threads-result.txt'), `опубликовано @${me.username}, id ${p.id}${link ? ' ' + link : ''}`);
} else {
  console.log(`токен рабочий, аккаунт @${me.username}`);
  fs.writeFileSync(path.join(ROOT, 'out', 'threads-result.txt'), `токен рабочий (@${me.username}), автопостинг выключен — это черновик`);
}
const rf = await call(`https://graph.threads.net/refresh_access_token?grant_type=th_refresh_token&access_token=${encodeURIComponent(T)}`);
const daysLeft = Math.round((rf.expires_in || 0) / 86400);
console.log(`токен продлён, дней: ${daysLeft}`);
if (rf.access_token && rf.access_token !== T) fs.writeFileSync(path.join(ROOT, 'out', 'new-token.txt'), rf.access_token);
// проверено: 2026-11-05T0112
