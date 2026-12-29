// Разовая проверка (29.12.2026): новый бот пишет посты вхолостую. Ничего не публикует и не записывает.
import { execFileSync } from 'node:child_process';
for (const [d, extra] of [['2026-12-30', {}], ['2027-01-08', {}], ['2027-01-11', {}]]) {
  console.log(`\n================ ${d}`);
  try { console.log(execFileSync('node', ['tools/daily-post.mjs', 'draft', '--dry', '--regen'], { encoding: 'utf8', env: { ...process.env, POST_DATE: d, ...extra }, timeout: 420000 })); } catch (e) { console.log('СБОЙ', String(e.stdout || '').slice(-6000), String(e.stderr || e.message).slice(-1500)); }
}
// v4
