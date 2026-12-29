// Выложить пост дня (queue/daily-<дата>.json) в Threads, записать результат и прислать Антону ссылку с «🗑 Удалить».
// Вызывают daily-post.yml (режим «сам», время поста лежит в publish_at) и tg-inbox (кнопка «✅ Выложить»).
//   node tools/daily-publish.mjs 2026-12-01
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { send } from './tg.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const date = process.argv[2] || new Date().toISOString().slice(0, 10);
const qf = path.join(ROOT, 'queue', `daily-${date}.json`);
const done = path.join(ROOT, 'queue', `daily-posted-${date}.txt`);
if (!fs.existsSync(qf)) { console.log('поста нет'); process.exit(0); }
if (fs.existsSync(done)) { console.log('уже вышло'); process.exit(0); }
fs.mkdirSync(path.join(ROOT, 'out'), { recursive: true });
try { fs.unlinkSync(path.join(ROOT, 'out', 'threads-result.txt')); } catch { /* нет */ }
try {
  // 02.12, Антон: «сначала учить, потом ссылкой гнать в тг» — пост без ссылки (учит), следующий со ссылкой на канал (счётчик queue/link-alt.json)
const altF = path.join(ROOT, 'queue', 'link-alt.json');
let alt = 0; try { alt = JSON.parse(fs.readFileSync(altF, 'utf8')).n || 0; } catch {}
fs.writeFileSync(altF, JSON.stringify({ n: alt + 1 }) + '\n');
const pq = JSON.parse(fs.readFileSync(qf, 'utf8'));   // 03.12: пост Антона из очереди — всегда со ссылкой на канал и его текстом комментария
const toCh = pq.channel || !(alt % 2);
execFileSync('node', ['tools/post-threads.mjs', '--post', qf, '--publish'], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, NO_LINKS: toCh ? '0' : '1', LINK_TO_CHANNEL: toCh ? '1' : '0', CHANNEL_TEXT: pq.channel_text || '' } });   // 02.12: день «учим» без ссылки → день со ссылкой в тг-канал
} catch (e) { console.log(`публикация упала: ${e.message}`); }
const res = fs.existsSync(path.join(ROOT, 'out', 'threads-result.txt')) ? fs.readFileSync(path.join(ROOT, 'out', 'threads-result.txt'), 'utf8') : '';
const id = (res.match(/id (\d+)/) || [])[1];
const link = (res.match(/https:\/\/\S+/) || [''])[0];
if (!res.startsWith('опубликовано') || !id) {
  await send(`⚠️ Пост дня ${date} не вышел. ${res || 'Threads не ответил'}. Можно нажать «✅ Выложить» ещё раз позже.`);
  process.exit(1);
}
fs.writeFileSync(done, res);
// таймер ссылки: отдельный робот ждёт 30 минут и публикует комментарий (раз в 10 минут GitHub не гарантирует)
try { execFileSync('bash', ['tools/push-main.sh', `Пост дня ${date}: вышел`, 'queue']); execFileSync('gh', ['workflow', 'run', 'post-links.yml', '-R', process.env.GITHUB_REPOSITORY || 'qwemort/pure-guides'], { stdio: 'inherit' }); } catch (e) { console.log(`таймер ссылки: ${e.message} (подстрахует запуск раз в час)`); }
execFileSync('node', ['tools/daily-post.mjs', 'record', date, id], { cwd: ROOT, stdio: 'inherit' });
const p = JSON.parse(fs.readFileSync(qf, 'utf8'));
await send(`🧵 Вышло в Threads:\n\n${p.threads.split('\n').filter((l) => !/https?:\/\//.test(l)).join('\n')}${link ? `\n\n${link}` : ''}\n\nЕсли кто-то ответит, пришлю сюда с готовыми вариантами. Чем быстрее ответишь, тем лучше для поста.`,
  [[{ text: '🗑 Удалить', callback_data: `pd:${id}` }, ...(link ? [{ text: '👀 Открыть', url: link }] : [])]]);
// токен Threads живёт 60 дней; post-threads его продлевает — предупреждаем заранее, если продлить не вышло
const tok = path.join(ROOT, 'out', 'new-token.txt');
if (fs.existsSync(tok)) await send('⚠️ Threads выдал новый токен, а сохранить его роботу некуда (нет GH_PAT). Скажи Claude: надо обновить секрет THREADS_TOKEN, иначе через ~60 дней постинг встанет.');
