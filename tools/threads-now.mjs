// Выложить пост Антона из очереди (data/threads-manual.json) прямо сейчас, вне поста дня (03.12.2026, Антон: «выложи щас первый пост»).
// Ссылка на тг-канал — первым комментарием через 30 минут (как у поста дня). Пост помечается вышедшим (data/post-learn.json → key manual:<id>),
// чтобы очередь поста дня его больше не предлагала.
//   node tools/threads-now.mjs [id]      без id — первый невышедший и не просроченный
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { send } from './tg.mjs';
import { hidden } from './lib/brain.mjs';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const TODAY = new Date().toISOString().slice(0, 10);
const rd = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch { return d; } };
const M = rd('data/threads-manual.json', { posts: [] });
const L = rd('data/post-learn.json', {}); L.posts ||= [];
const used = new Set(L.posts.map((p) => p.key));
const want = process.argv[2] || '';
const m = (M.posts || []).find((x) => (want ? x.id === want : !used.has(`manual:${x.id}`) && !(x.until && TODAY > x.until) && !(x.from && TODAY < x.from)));
if (!m) { console.log('в очереди нечего выкладывать'); process.exit(0); }
if (used.has(`manual:${m.id}`)) { console.log(`уже выходил: ${m.id}`); process.exit(0); }
fs.mkdirSync(path.join(ROOT, 'out'), { recursive: true });
const pf = path.join(ROOT, 'out', 'manual-post.json');
const B = rd('data/threads-brain.json', { famous: {}, topics: {} }); const hd = hidden(m.text);   // 29.12: тема, опрос и скрытый текст, как у поста дня
const topic = m.topic || B.famous?.[m.slug]?.topic || B.topics?.any?.uk || '';
fs.writeFileSync(pf, JSON.stringify({ threads: hd.text, ...(hd.entities.length ? { marked: m.text } : {}), topic, poll: m.poll, image: m.image }) + '\n');
try { fs.unlinkSync(path.join(ROOT, 'out', 'threads-result.txt')); } catch { /* нет */ }
execFileSync('node', ['tools/post-threads.mjs', '--post', pf, '--publish'], { cwd: ROOT, stdio: 'inherit',
  env: { ...process.env, NO_LINKS: '0', LINK_TO_CHANNEL: '1', CHANNEL_TEXT: m.comment || M.comment || '' } });
const res = fs.existsSync(path.join(ROOT, 'out', 'threads-result.txt')) ? fs.readFileSync(path.join(ROOT, 'out', 'threads-result.txt'), 'utf8') : '';
const id = (res.match(/id (\d+)/) || [])[1];
const link = (res.match(/https:\/\/\S+/) || [''])[0];
if (!res.startsWith('опубликовано') || !id) { await send(`⚠️ Пост из очереди не вышел: ${res || 'Threads не ответил'}`); process.exit(1); }
L.posts.push({ date: TODAY, threads_id: id, text: hd.text.replace(/\s+/g, ' ').slice(0, 300), kind: 'manual', key: `manual:${m.id}`, mention: true, slug: m.slug, topic, fmt: hd.entities.length ? 'hidden' : m.poll ? 'poll' : m.image ? 'image' : 'text', ...(m.poll ? { poll: m.poll } : {}), ...(hd.entities.length ? { marked: m.text } : {}) });
L.posts = L.posts.slice(-200);
fs.writeFileSync(path.join(ROOT, 'data', 'post-learn.json'), JSON.stringify(L, null, 1) + '\n');
await send(`🧵 Вышло в Threads (из твоей очереди):\n\n${hd.text}${link ? `\n\n${link}` : ''}\n\nСсылка на канал уйдёт комментарием через 30 минут.`,
  [[{ text: '🗑 Удалить', callback_data: `pd:${id}` }, ...(link ? [{ text: '👀 Открыть', url: link }] : [])]]);
console.log(`вышло: ${m.id} ${link}`);
