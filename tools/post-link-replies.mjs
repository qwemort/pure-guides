// Ссылки комментарием под своими постами в Threads, через 30 минут после поста (30.11.2026, Антон).
// Берёт задания из queue/pending-links/<id поста>.json, у которых наступило время, публикует ответ и удаляет задание.
//   THREADS_TOKEN=... node tools/post-link-replies.mjs     (печатает «готово N»; вызывающий коммитит queue/)
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIR = path.join(ROOT, 'queue', 'pending-links');
const T = process.env.THREADS_TOKEN;
const G = 'https://graph.threads.net/v1.0';
if (!T || !fs.existsSync(DIR)) { console.log('готово 0'); process.exit(0); }
const call = async (url, method = 'GET') => {
  const r = await fetch(url, { method, signal: AbortSignal.timeout(30000) }); const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(`${r.status} ${JSON.stringify(j.error || j).slice(0, 200)}`);
  return j;
};
let done = 0;
for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.json'))) {
  const job = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
  if (Date.parse(job.due) > Date.now()) continue;
  try {
    const me = await call(`${G}/me?fields=id&access_token=${encodeURIComponent(T)}`);
    const c = await call(`${G}/${me.id}/threads?${new URLSearchParams({ media_type: 'TEXT', text: job.text, reply_to_id: job.reply_to, access_token: T })}`, 'POST');
    await new Promise((s) => setTimeout(s, 20000));
    const p = await call(`${G}/${me.id}/threads_publish?${new URLSearchParams({ creation_id: c.id, access_token: T })}`, 'POST');
    console.log(`ссылка под ${job.reply_to}: ${p.id}`);
    fs.unlinkSync(path.join(DIR, f));
    done++;
  } catch (e) {
    job.tries = (job.tries || 0) + 1;
    console.log(`ссылка под ${job.reply_to}: ${e.message} (попытка ${job.tries})`);
    if (job.tries >= 6 || /does not exist|deleted|not found/i.test(e.message)) fs.unlinkSync(path.join(DIR, f));   // пост удалён или Threads упорно отказывает — бросаем
    else fs.writeFileSync(path.join(DIR, f), JSON.stringify(job) + '\n');
  }
}
console.log(`готово ${done}`);
