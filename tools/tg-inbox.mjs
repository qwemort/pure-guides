// Кнопки Антона в Telegram (28.11.2026). Читает нажатия у личного бота и делает дело:
//   rv:<коммит>  ↩️ Откатить   — отменить то, что робот разведки выложил сам; эти факты робот больше не предложит;
//   mg:<номер>   ✅ Замержить  — слить Pull Request (разведка, которую ворота придержали, или новые тайтлы недели);
//   rj:<номер>   ❌ Отклонить  — закрыть Pull Request; робот запоминает и больше это не предлагает.
//   pp/pr/px:<дата> — пост дня в Threads: выложить / другой вариант / не публиковать; pd:<id> — удалить вышедший пост.
//   ra:<id ответа>:<номер> — отправить человеку в Threads выбранный вариант ответа (сам робот людям не отвечает).
//   dx/dk:<id> — доктор данных: убрать сомнительный факт / оставить; ds:<id>:o|e|u|q — статус тайтла: идёт / закончился / не вышел / не знаю.
//   mb:<ветка> / rb:<ветка> — то же без Pull Request (если GitHub не разрешает роботу открывать PR): слить ветку / удалить ветку.
// Слушает только хозяина бота (TELEGRAM_CHAT_ID). Чужие нажатия игнорируются.
//   node tools/tg-inbox.mjs [минут слушать, по умолчанию 1]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { updates, answer, edit, owner, ready, send } from './tg.mjs';
import { checkReplies, sendReply, chosen, okReply } from './lib/replies.mjs';   // 29.12: ответы людей в Threads
import { threat } from './lib/threat.mjs';   // 03.12: доктор данных пересчитывает прогноз после «убрать»
import { factKey } from './data-doctor.mjs';   // тот же ключ факта, что у доктора (один источник правды)

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const REPO = process.env.GITHUB_REPOSITORY || 'qwemort/pure-guides';
const MINUTES = Math.min(Math.max(Number(process.argv[2] || 1), 0.5), 60);
const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts }).trim();
const trySh = (cmd, args, opts) => { try { return sh(cmd, args, opts); } catch (e) { return null; } };
const nowRu = () => new Date().toLocaleTimeString('ru-RU', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit' });
const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}+]+/gu, ' ').trim();

if (!ready()) { console.log('tg-inbox: нет секретов Telegram'); process.exit(0); }
sh('git', ['config', 'user.name', 'mutespoilers-bot']); sh('git', ['config', 'user.email', 'bot@mutespoilers.com']);

// ---------- память в ветке intel-memory (не сайт)
function memUpdate(file, mutate) {
  for (let i = 1; i <= 4; i++) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mem-'));
    try {
      const hasBranch = trySh('git', ['fetch', '-q', 'origin', 'intel-memory']) !== null;
      if (hasBranch) sh('git', ['worktree', 'add', '-q', '--detach', dir, 'FETCH_HEAD']);
      else { sh('git', ['worktree', 'add', '-q', '--detach', dir]); sh('git', ['checkout', '-q', '--orphan', 'intel-memory'], { cwd: dir }); trySh('git', ['rm', '-rqf', '.'], { cwd: dir }); }
      const f = path.join(dir, file);
      let data = {}; try { data = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { /* пусто */ }
      mutate(data);
      fs.writeFileSync(f, JSON.stringify(data, null, 1) + '\n');
      sh('git', ['add', file], { cwd: dir });
      if (trySh('git', ['diff', '--cached', '--quiet'], { cwd: dir }) === null) sh('git', ['commit', '-qm', `Память: ${file} (кнопка Антона)`], { cwd: dir });
      sh('git', ['push', '-q', 'origin', 'HEAD:intel-memory'], { cwd: dir });
      return true;
    } catch (e) { console.log(`память ${file}: попытка ${i}: ${String(e.stderr || e.message).slice(0, 200)}`); }
    finally { trySh('git', ['worktree', 'remove', '--force', dir]); }
  }
  return false;
}
const blockFacts = (keys, weekly, why) => (keys.length || Object.keys(weekly || {}).length) && memUpdate('intel-blocklist.json', (d) => {
  d.facts ||= {}; d.weekly ||= {};
  for (const k of keys) d.facts[k] = `${new Date().toISOString().slice(0, 10)} ${why}`;
  Object.assign(d.weekly, weekly || {});
});

function marker(body) {
  const m = String(body || '').match(/<!--gate (\{[\s\S]*?\})-->/);
  try { return m ? JSON.parse(m[1]) : {}; } catch { return {}; }
}
const buildSite = () => trySh('gh', ['workflow', 'run', 'ms-build.yml', '--ref', 'main', '-R', REPO]) !== null;

// ---------- что поменял коммит разведки: добавленные факты и новое расписание недели (для запрета после отката)
const fk = (slug, f) => `${slug}|${f.type}|${f.date || ''}|${norm(f.place)}`;
function addedBy(sha) {
  const files = (trySh('git', ['diff', '--name-only', `${sha}^`, sha, '--', 'data/titles']) || '').split('\n').filter((x) => x.endsWith('.json'));
  const keys = [], weekly = {}, slugs = [];
  for (const f of files) {
    const read = (rev) => { try { return JSON.parse(sh('git', ['show', `${rev}:${f}`])); } catch { return null; } };
    const a = read(`${sha}^`), b = read(sha);
    if (!b) continue;
    slugs.push(b.slug);
    const had = new Set(((a?.intel?.facts) || []).map((x) => fk(b.slug, x)));
    for (const x of (b.intel?.facts || [])) if (!had.has(fk(b.slug, x))) keys.push(fk(b.slug, x));
    const wa = a?.intel?.weekly, wb = b.intel?.weekly;
    if (wb && (!wa || wa.official_day !== wb.official_day || wa.platform !== wb.platform)) weekly[b.slug] = `${wb.official_day}|${wb.platform}`;
  }
  return { keys, weekly, files, slugs };
}

function pushMain() {
  for (let i = 1; i <= 4; i++) {
    if (trySh('git', ['push', '-q', 'origin', 'HEAD:main']) !== null) return true;
    if (trySh('git', ['pull', '-q', '--rebase', 'origin', 'main']) === null) { trySh('git', ['rebase', '--abort']); return false; }
  }
  return false;
}

// ---------- действия
async function revert(sha) {
  sh('git', ['fetch', '-q', '--depth=200', 'origin', 'main']);
  const full = trySh('git', ['rev-parse', '--verify', `${sha}^{commit}`]);
  if (!full) return `не нашёл коммит ${sha}`;
  if (trySh('git', ['merge-base', '--is-ancestor', full, 'FETCH_HEAD']) === null) return 'этого коммита нет на сайте';
  const msg = sh('git', ['log', '-1', '--format=%s', full]);
  if (!msg.startsWith('Разведка (сам)')) return 'это не автомерж разведки — откатывать кнопкой нельзя';
  const done = trySh('git', ['log', 'FETCH_HEAD', '-n', '200', '--format=%s', '--grep', `Откат разведки ${full.slice(0, 12)}`]);
  if (done) return 'уже откатано';
  const info = addedBy(full);
  sh('git', ['checkout', '-q', '-B', 'tg-revert', 'FETCH_HEAD']);
  let how = 'revert';
  if (trySh('git', ['revert', '--no-edit', '--no-commit', full]) === null) {
    // после робота эти файлы уже менялись — возвращаем только прогноз (поле intel) к состоянию до коммита
    trySh('git', ['revert', '--abort']); trySh('git', ['reset', '-q', '--hard', 'FETCH_HEAD']);
    for (const f of info.files) {
      try {
        const before = JSON.parse(sh('git', ['show', `${full}^:${f}`]));
        const cur = JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
        if (before.intel) cur.intel = before.intel; else delete cur.intel;
        fs.writeFileSync(path.join(ROOT, f), JSON.stringify(cur, null, 2) + '\n');
      } catch { /* файла нет — пропуск */ }
    }
    how = 'intel';
  }
  sh('git', ['add', '-A', 'data/titles']);
  if (trySh('git', ['diff', '--cached', '--quiet']) !== null) return 'менять уже нечего (видимо, откатили руками)';
  sh('git', ['commit', '-qm', `Откат разведки ${full.slice(0, 12)} (кнопка в Telegram)`, '-m', `Тайтлы: ${info.slugs.join(', ')}. Способ: ${how}.`]);
  if (!pushMain()) return 'не смог записать откат (конфликт) — открой GitHub';
  blockFacts(info.keys, info.weekly, 'откат Антона');
  buildSite();
  return `↩️ Откатил (${nowRu()}). Сайт обновится через пару минут. Эти факты робот больше не предложит.`;
}

function prInfo(n) {
  const j = trySh('gh', ['pr', 'view', String(n), '-R', REPO, '--json', 'state,title,body,headRefName,url']);
  return j ? JSON.parse(j) : null;
}
async function merge(n) {
  const pr = prInfo(n);
  if (!pr) return `не нашёл PR #${n}`;
  if (pr.state === 'MERGED') return 'уже замержено';
  if (pr.state === 'CLOSED') return 'этот PR уже закрыт';
  let ok = trySh('gh', ['pr', 'merge', String(n), '-R', REPO, '--squash', '--delete-branch']);
  if (ok === null) {
    // ветка отстала от сайта — подтягиваем и пробуем ещё раз
    trySh('gh', ['api', '-X', 'PUT', `repos/${REPO}/pulls/${n}/update-branch`]);
    await new Promise((s) => setTimeout(s, 8000));
    ok = trySh('gh', ['pr', 'merge', String(n), '-R', REPO, '--squash', '--delete-branch']);
  }
  if (ok === null) return `не получилось слить сам (конфликт?) — открой: ${pr.url}`;
  learnMerged(marker(pr.body));
  buildSite();
  return `✅ Замержено (${nowRu()}). Сайт обновится через пару минут.`;
}
// Без Pull Request (GitHub не даёт роботу их открывать): сливаем ветку напрямую, метка — в тексте коммита ветки
const BR_OK = /^(intel|nt)\/[\w.\-]{1,58}$/;
function branchMarker(br) {
  if (trySh('git', ['fetch', '-q', '--depth=1', 'origin', br]) === null) return null;
  return marker(sh('git', ['log', '-1', '--format=%B', 'FETCH_HEAD']));
}
async function mergeBranch(br) {
  if (!BR_OK.test(br)) return 'не понял ветку';
  const m = branchMarker(br);
  if (m === null) return 'этой ветки уже нет (слита или отклонена)';
  const r = trySh('gh', ['api', '-X', 'POST', `repos/${REPO}/merges`, '-f', 'base=main', '-f', `head=${br}`, '-f', `commit_message=Слито кнопкой в Telegram: ${br}`]);
  if (r === null) return `не получилось слить сам (конфликт?) — открой: https://github.com/${REPO}/compare/main...${br}`;
  trySh('gh', ['api', '-X', 'DELETE', `repos/${REPO}/git/refs/heads/${br}`]);
  learnMerged(m);
  buildSite();
  return `✅ Замержено (${nowRu()}). Сайт обновится через пару минут.`;
}
async function rejectBranch(br) {
  if (!BR_OK.test(br)) return 'не понял ветку';
  const m = branchMarker(br);
  if (m === null) return 'этой ветки уже нет (слита или отклонена)';
  trySh('gh', ['api', '-X', 'DELETE', `repos/${REPO}/git/refs/heads/${br}`]);
  learnRejected(m);
  return `❌ Отклонено (${nowRu()}). Робот это больше не предложит.`;
}
function learnMerged(m) {
  if (m.kind === 'intel' && m.allow && Object.keys(m.allow).length) memUpdate('intel-allow.json', (d) => {
    for (const [slug, words] of Object.entries(m.allow)) d[slug] = [...new Set([...(d[slug] || []), ...words])];
  });
  if (m.kind === 'newtitles') memUpdate('new-titles-memory.json', (d) => { d.accepted ||= {}; for (const k of (m.keys || [])) d.accepted[k] = new Date().toISOString().slice(0, 10); });
}
function learnRejected(m) {
  if (m.kind === 'intel') blockFacts(m.keys || [], m.weekly || {}, 'отклонено Антоном');
  if (m.kind === 'newtitles') memUpdate('new-titles-memory.json', (d) => { d.rejected ||= {}; for (const k of (m.keys || [])) d.rejected[k] = new Date().toISOString().slice(0, 10); });
}
async function reject(n) {
  const pr = prInfo(n);
  if (!pr) return `не нашёл PR #${n}`;
  if (pr.state === 'MERGED') return 'уже замержено — отклонять поздно (можно откатить на GitHub)';
  if (pr.state !== 'CLOSED' && trySh('gh', ['pr', 'close', String(n), '-R', REPO, '--delete-branch']) === null) return `не смог закрыть — открой: ${pr.url}`;
  learnRejected(marker(pr.body));
  return `❌ Отклонено (${nowRu()}). Робот это больше не предложит.`;
}

// ---------- пост дня в Threads (30.11.2026): pp выложить, pr другой вариант, px не публиковать, pd удалить вышедший
function freshMain() { sh('git', ['fetch', '-q', '--depth=20', 'origin', 'main']); sh('git', ['checkout', '-q', '-B', 'tg-post', 'FETCH_HEAD']); }
const DATE_OK = /^\d{4}-\d{2}-\d{2}$/;
async function postPublish(date) {
  if (!DATE_OK.test(date)) return 'не понял дату';
  freshMain();
  if (fs.existsSync(path.join(ROOT, 'queue', `daily-posted-${date}.txt`))) return 'уже вышло';
  if (!fs.existsSync(path.join(ROOT, 'queue', `daily-${date}.json`))) return 'черновика нет (может, уже заменён)';
  trySh('node', ['tools/daily-publish.mjs', date]);
  if (!fs.existsSync(path.join(ROOT, 'queue', `daily-posted-${date}.txt`))) return 'не вышло — подробности отдельным сообщением';
  trySh('bash', ['tools/push-main.sh', `Пост дня ${date}: вышел (кнопка)`, 'queue', 'data/post-learn.json']);
  return `✅ Выложено (${nowRu()}).`;
}
async function postRegen(date) {
  if (!DATE_OK.test(date)) return 'не понял дату';
  if (trySh('gh', ['workflow', 'run', 'daily-post.yml', '-R', REPO, '-f', 'step=draft', '-f', 'regen=1']) === null) return 'не смог запустить робота — попробуй ещё раз';
  return `✅ Пишу другой вариант (${nowRu()}), пришлю через пару минут.`;
}
async function postSkip(date) {
  if (!DATE_OK.test(date)) return 'не понял дату';
  freshMain();
  if (fs.existsSync(path.join(ROOT, 'queue', `daily-posted-${date}.txt`))) return 'уже вышло — можно только удалить';
  fs.writeFileSync(path.join(ROOT, 'queue', `daily-skip-${date}.txt`), `отменил Антон ${new Date().toISOString()}\n`);
  trySh('node', ['tools/daily-post.mjs', 'reject']);
  const out = trySh('bash', ['tools/push-main.sh', `Пост дня ${date}: отменён`, 'queue', 'data/post-learn.json']) || '';
  if (!/записано|нечего записывать/.test(out)) return 'не смог записать отмену — нажми ещё раз';   // 29.12: иначе пост вышел бы, хотя тут написано «без поста»
  return `❌ Сегодня без поста (${nowRu()}). Этот текст робот запомнил как неудачный.`;
}
async function postDelete(id) {
  if (!/^\d{5,25}$/.test(id)) return 'не понял пост';
  const T = process.env.THREADS_TOKEN;
  if (!T) return 'нет токена Threads у бота';
  try {
    const r = await fetch(`https://graph.threads.net/v1.0/${id}?access_token=${encodeURIComponent(T)}`, { method: 'DELETE', signal: AbortSignal.timeout(20000) }).then((x) => x.json());
    if (r.success || r.id) return `🗑 Удалено (${nowRu()}).`;
    return `не дали удалить через бота (${String(r.error?.message || '').slice(0, 80)}) — удали в приложении Threads`;
  } catch (e) { return `не получилось: ${e.message} — удали в приложении Threads`; }
}

// ---------- доктор данных (03.12.2026): кнопки по сомнительным фактам и статусу тайтла
function memRead(file) {
  if (trySh('git', ['fetch', '-q', 'origin', 'intel-memory']) === null) return {};
  try { return JSON.parse(sh('git', ['show', `FETCH_HEAD:${file}`])); } catch { return {}; }
}
const ID_OK = /^[0-9a-f]{10}$/;
function docRemember(it, decision) {
  return memUpdate('doctor-memory.json', (d) => { d.keep ||= {}; d.items ||= {}; d.keep[it.sig] = { decision, date: new Date().toISOString().slice(0, 10) }; delete d.items[it.id]; });
}
function docItem(id) {
  if (!ID_OK.test(id)) return null;
  return (memRead('doctor-memory.json').items || {})[id] || null;
}
async function docDrop(id) {
  const it = docItem(id);
  if (!it) return 'уже решено (или пункт устарел)';
  if (it.kind !== 'fact') return 'не понял пункт';
  freshMain();
  const fp = path.join(ROOT, 'data', 'titles', `${it.slug}.json`);
  if (!fs.existsSync(fp)) { docRemember(it, 'drop'); return 'уже решено: тайтла больше нет'; }
  const t = JSON.parse(fs.readFileSync(fp, 'utf8'));
  const keyOf = (f) => factKey(it.slug, f);
  const gone = (t.intel?.facts || []).filter((f) => keyOf(f) === it.key);
  if (!gone.length) { docRemember(it, 'drop'); return 'уже решено: этого факта на сайте нет'; }
  const facts = t.intel.facts.filter((f) => keyOf(f) !== it.key);
  t.intel = { ...t.intel, facts, threat: t.intel.threat ? threat(t, facts, t.intel.threat) : t.intel.threat };
  fs.writeFileSync(fp, JSON.stringify(t, null, 2) + '\n');
  const out = trySh('bash', ['tools/push-main.sh', `Доктор данных: убран факт у ${it.name} (кнопка Антона)`, 'data/titles']) || '';
  if (!/записано/.test(out)) return 'не смог записать (конфликт) — нажми ещё раз через минуту';
  blockFacts(gone.map((f) => fk(it.slug, f)), {}, 'доктор данных: убрал Антон');
  docRemember(it, 'drop');
  buildSite();
  return `❌ Убрал (${nowRu()}). Сайт обновится через пару минут, робот этот факт больше не принесёт.`;
}
async function docKeep(id) {
  const it = docItem(id);
  if (!it) return 'уже решено (или пункт устарел)';
  if (!docRemember(it, 'keep')) return 'не смог запомнить — нажми ещё раз';
  return `✅ Оставил (${nowRu()}). Больше не спрошу.`;
}
const RUN_RU = { o: ['ongoing', 'идёт'], e: ['ended', 'закончился'], u: ['upcoming', 'ещё не вышел'] };
async function docState(arg) {
  const [id, x] = arg.split(':');
  const it = docItem(id);
  if (!it) return 'уже решено (или пункт устарел)';
  if (x === 'q') { docRemember(it, 'unknown'); return `✅ Понял, не знаешь (${nowRu()}). Поищу сам и спрошу через месяц.`; }
  if (!RUN_RU[x]) return 'не понял кнопку';
  freshMain();
  const fp = path.join(ROOT, 'data', 'titles', `${it.slug}.json`);
  if (!fs.existsSync(fp)) { docRemember(it, 'run'); return 'уже решено: тайтла больше нет'; }
  const t = JSON.parse(fs.readFileSync(fp, 'utf8'));
  t.run = { state: RUN_RU[x][0], ended: null, source: 'manual', checked: new Date().toISOString().slice(0, 10) };
  fs.writeFileSync(fp, JSON.stringify(t, null, 2) + '\n');
  const out = trySh('bash', ['tools/push-main.sh', `Доктор данных: ${it.name} — ${RUN_RU[x][1]} (кнопка Антона)`, 'data/titles']) || '';
  if (!/записано/.test(out)) return 'не смог записать (конфликт) — нажми ещё раз через минуту';
  docRemember(it, 'run');
  buildSite();
  return `✅ Записал: «${RUN_RU[x][1]}» (${nowRu()}).`;
}

// ---------- цикл
// ссылки под постами через 30 минут: главный — post-links.yml (таймер); здесь подстраховка при старте и каждые 5 минут
let lastLinks = 0;
function flushLinks() {
  if (Date.now() - lastLinks < 5 * 60e3) return;
  lastLinks = Date.now();
  try {
    freshMain();
    if (!fs.existsSync(path.join(ROOT, 'queue', 'pending-links')) || !fs.readdirSync(path.join(ROOT, 'queue', 'pending-links')).length) return;
    const out = trySh('node', ['tools/post-link-replies.mjs']) || '';
    console.log(out);
    trySh('bash', ['tools/push-main.sh', 'Ссылки под постами Threads (через 30 мин)', 'queue']);
  } catch (e) { console.log(`ссылки: ${e.message}`); }
  finally { trySh('git', ['checkout', '-q', '--detach']); }
}

// ---------- ответы людей в Threads (29.12.2026): каждые 5 минут смотрим свежие посты, новое — Антону с вариантами.
// Память (только номера ответов, без текстов и ников) — в ветке intel-memory, сайт из-за неё не пересобирается.
let lastReplies = 0, seenReplies = null;
async function flushReplies() {
  if (!process.env.THREADS_TOKEN || Date.now() - lastReplies < 5 * 60e3) return;
  lastReplies = Date.now();
  try {
    if (!seenReplies) seenReplies = new Set(memRead('threads-replies.json').seen || []);
    const { sent, more } = await checkReplies({ token: process.env.THREADS_TOKEN, send, seen: seenReplies });
    if (more) lastReplies = 0;   // остальные — на следующих кругах, между ними обрабатываются кнопки
    if (sent.length) memUpdate('threads-replies.json', (d) => { d.seen = [...new Set([...(d.seen || []), ...sent])].slice(-600); });
    if (sent.length) console.log(`ответы людей: прислал ${sent.length}`);
  } catch (e) { console.log(`ответы людей: ${String(e.message).slice(0, 160)}`); }
}
async function replyAs(arg, text) {
  const [id, n] = arg.split(':');
  if (!/^\d{5,25}$/.test(id) || !/^[123]$/.test(n || '')) return 'не понял кнопку';
  if (!process.env.THREADS_TOKEN) return 'нет токена Threads у бота';
  const t = chosen(text, n);
  if (!okReply(t)) return 'не нашёл текст варианта — ответь сам кнопкой ниже';
  try { const r = await sendReply(process.env.THREADS_TOKEN, id, t); return r.already ? 'уже отвечено' : `✅ Ответил: «${t}» (${nowRu()})`; }
  catch (e) { return `не отправилось (${String(e.message).slice(0, 90)}) — ответь сам кнопкой ниже`; }
}

const deadline = Date.now() + MINUTES * 60e3;
let offset;
let handled = 0;
flushLinks();
while (Date.now() < deadline) {
  flushLinks();
  await flushReplies();
  let ups;
  try { ups = await updates(offset, Math.max(1, Math.min(50, Math.round((deadline - Date.now()) / 1000) - 5))); }
  catch (e) { console.log(`tg-inbox: ${e.message}`); if (/conflict|webhook/i.test(e.message)) break; await new Promise((s) => setTimeout(s, 5000)); continue; }
  for (const u of ups) {
    offset = u.update_id + 1;
    const q = u.callback_query;
    if (!q) continue;
    if (String(q.from?.id) !== owner() && String(q.message?.chat?.id) !== owner()) { await answer(q.id, 'нет доступа'); continue; }
    const data = String(q.data || ''); const act = data.slice(0, 2); const arg = data.slice(3);
    await answer(q.id, { dx: 'Убираю…', dk: 'Запоминаю…', ds: 'Записываю…', rv: 'Откатываю…', mg: 'Сливаю…', rj: 'Закрываю…', mb: 'Сливаю…', rb: 'Удаляю…', pp: 'Выкладываю…', pr: 'Пишу другой…', px: 'Отменяю…', pd: 'Удаляю…', ra: 'Отвечаю…' }[act] || 'не понял кнопку');
    let res;
    try {
      if (act === 'rv' && /^[0-9a-f]{7,40}$/.test(arg)) res = await revert(arg);
      else if (act === 'mg' && /^\d+$/.test(arg)) res = await merge(+arg);
      else if (act === 'rj' && /^\d+$/.test(arg)) res = await reject(+arg);
      else if (act === 'mb') res = await mergeBranch(arg);
      else if (act === 'pp') res = await postPublish(arg);
      else if (act === 'pr') res = await postRegen(arg);
      else if (act === 'px') res = await postSkip(arg);
      else if (act === 'pd') res = await postDelete(arg);
      else if (act === 'ra') res = await replyAs(arg, q.message?.text);
      else if (act === 'rb') res = await rejectBranch(arg);
      else if (act === 'dx') res = await docDrop(arg);
      else if (act === 'dk') res = await docKeep(arg);
      else if (act === 'ds') res = await docState(arg);
      else res = 'не понял кнопку';
    } catch (e) { res = `сбой: ${String(e.message || e).slice(0, 200)}`; }
    finally { trySh('git', ['checkout', '-q', '--detach']); }
    console.log(`кнопка ${q.data}: ${act === 'ra' ? res.slice(0, 12) : res}`);   // журнал публичный: тексты ответов не печатаем
    handled++;
    const finalOk = /^(↩️|✅|❌|🗑)/.test(res) || /^уже/.test(res);
    const kb = q.message?.reply_markup?.inline_keyboard || [];
    // готово — убираем только кнопки этого тайтла/PR (в недельном сообщении остальные остаются); не вышло — оставляем всё
    const idOf = (cd) => (['dx', 'dk', 'ds'].includes(String(cd).slice(0, 2)) ? String(cd).slice(3).split(':')[0] : String(cd).slice(3));   // доктор: строка пункта = все кнопки с этим id
    const keep = finalOk && ['pp', 'pr', 'px', 'pd', 'ra'].includes(act) ? [] : finalOk ? kb.filter((row) => !row.some((b) => b.callback_data && idOf(b.callback_data) === idOf(data))).filter((row) => row.some((b) => b.callback_data)) : kb;
    await edit(q.message?.message_id, `${q.message?.text || ''}\n\n${res}${data.startsWith('mb') || data.startsWith('rb') ? ` (${arg.replace(/^(nt|intel)\//, '')})` : ''}`, keep);
  }
}
if (offset) { try { await updates(offset, 0); } catch { /* подтверждение не прошло — повторится в следующий раз, действия идемпотентны */ } }
console.log(`tg-inbox: обработано нажатий ${handled}`);
