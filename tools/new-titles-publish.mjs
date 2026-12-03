// Робот новых тайтлов, шаг 2: каждый новый тайтл — свой Pull Request и своё сообщение в Telegram с кнопками,
// чтобы Антон мог взять один и отклонить другой. Ничего не сливает сам.
//   node tools/new-titles-publish.mjs [адрес предпросмотра, например https://new-titles.mutespoilers.pages.dev]
// Нужно: out/new-titles.json (от new-titles.mjs), файлы тайтлов в out/new/, GH_TOKEN, секреты Telegram.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { send } from './tg.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, 'out');
const REPO = process.env.GITHUB_REPOSITORY || 'qwemort/pure-guides';
const PREVIEW = (process.argv[2] || '').replace(/\/$/, '');
const sh = (cmd, args) => execFileSync(cmd, args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const trySh = (cmd, args) => { try { return sh(cmd, args); } catch (e) { console.log(String(e.stderr || e.message).slice(0, 300)); return null; } };

const items = JSON.parse(fs.readFileSync(path.join(OUT, 'new-titles.json'), 'utf8'));
const report = fs.existsSync(path.join(OUT, 'new-titles.md')) ? fs.readFileSync(path.join(OUT, 'new-titles.md'), 'utf8') : '';
const skipped = fs.existsSync(path.join(OUT, 'new-titles-skipped.txt')) ? fs.readFileSync(path.join(OUT, 'new-titles-skipped.txt'), 'utf8').trim() : '';
sh('git', ['config', 'user.name', 'mutespoilers-bot']); sh('git', ['config', 'user.email', 'bot@mutespoilers.com']);
sh('git', ['fetch', '-q', 'origin', 'main']);

let sent = 0;
const lines = [], rows = [];   // 29.11, Антон: одно сообщение в неделю со всеми тайтлами, а не по сообщению на тайтл
for (const it of items) {
  const file = path.join(OUT, 'new', `${it.slug}.json`);
  if (!fs.existsSync(file)) { console.log(`${it.slug}: файла нет (снят проверкой сайта)`); continue; }
  const t = JSON.parse(fs.readFileSync(file, 'utf8'));
  const br = `nt/${it.slug.slice(0, 50)}`;
  sh('git', ['checkout', '-q', '-B', br, 'origin/main']);
  fs.copyFileSync(file, path.join(ROOT, 'data', 'titles', `${it.slug}.json`));
  sh('git', ['add', `data/titles/${it.slug}.json`]);
  sh('git', ['commit', '-qm', `Новый тайтл: ${it.name}`, '-m', 'Робот новых тайтлов (tools/new-titles.mjs). Слить — кнопка в Telegram.', '-m', `<!--gate ${JSON.stringify({ kind: 'newtitles', keys: [it.key], slugs: [it.slug] })}-->`]);
  if (trySh('git', ['push', '-q', '-f', 'origin', br]) === null) continue;
  const page = `${PREVIEW}/${t.media}/${t.slug}/`;
  const en = t.texts.en;
  const facts = Object.entries(it.facts || {}).filter(([k, v]) => (Array.isArray(v) ? v.length : v) && !['years', 'name', 'media'].includes(k)).map(([k, v]) => `- ${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join('\n');
  const body = [`**${it.name}** — ${it.tg}`, '',
    PREVIEW ? `Посмотреть страницу до слияния: ${page} (закрыта от Google)` : 'Предпросмотра нет (нет ключа Cloudflare) — текст ниже.', '',
    `Проверки: имена только из справки, никакого сюжета, ${it.judge}.`, '',
    ...((it.passed || []).length ? [`Строгая проверка: ${it.passed.join(' · ')}`, ''] : []), ...((it.warns || []).length ? [`Внимание: ${it.warns.join('; ')}`, ''] : []),
    '### Текст (английский)', `**${en.why_h}**`, '', en.desc, '', en.lead, '', en.why.replace(/<\/?p>/g, '\n').replace(/<\/?em>/g, '_').trim(), '',
    '### Справка, из которой писал ИИ (Wikidata / AniList)', facts, '',
    `Слова для мьюта (EN): ${t.words.en.basic.join(', ')}`, '',
    'Кнопки в Telegram: «✅ Замержить» — тайтл появится на сайте; «❌ Отклонить» — робот больше его не предложит.', '',
    '<details><summary>Отчёт робота за неделю</summary>', '', '```', report.slice(-20000), '```', '</details>', '',
    `<!--gate ${JSON.stringify({ kind: 'newtitles', keys: [it.key], slugs: [it.slug] })}-->`].join('\n');
  const url = trySh('gh', ['pr', 'create', '-R', REPO, '--base', 'main', '--head', br, '--title', `Новый тайтл: ${it.name}`, '--body', body]);
  const n = url ? url.split('/').pop() : '';
  const short = it.name.length > 22 ? it.name.slice(0, 21) + '…' : it.name;
  // 03.12: Антону — по-русски (заголовок из русского текста страницы) и что именно проверено
  lines.push(`${lines.length + 1}. ${it.tg}\n   «${(t.texts.ru || en).why_h}»${(it.passed || []).length ? `\n   проверено: ${it.passed.join(' · ')}` : ''}${(it.warns || []).length ? `\n   ⚠️ ${it.warns.join('; ')}` : ''}`);
  const row = n ? [{ text: `✅ ${short}`, callback_data: `mg:${n}` }, { text: '❌', callback_data: `rj:${n}` }] : [{ text: `✅ ${short}`, callback_data: `mb:${br}` }, { text: '❌', callback_data: `rb:${br}` }];
  row.push(PREVIEW ? { text: '👀', url: page } : { text: '🔎', url: url || `https://github.com/${REPO}/compare/main...${br}` });
  rows.push(row);
  sent++;
}
if (sent) await send(`🆕 Новые тайтлы недели (${sent}):\n\n${lines.join('\n\n')}\n\nТексты только из Wikidata/AniList, проверка на спойлеры пройдена. ✅ — на сайт, ❌ — больше не предлагать, 👀 — посмотреть страницу.${skipped ? `\n\nНе прошли проверку: ${skipped.split('\n').map((x) => x.split(':')[0]).join(', ')}` : ''}`, rows);
else if (items.length === 0) await send(`🆕 Новые тайтлы: на этой неделе ничего достойного не нашёл.${skipped ? `\nНе прошли проверку: ${skipped.split('\n').map((x) => x.split(':')[0]).join(', ')}` : ''}`);
trySh('git', ['checkout', '-q', '--detach']);
console.log(`отправлено: ${sent}`);
