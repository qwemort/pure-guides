// Discord-бот MuteSpoilers: раз в день и после каждой выкладки сайта (11.12.2026).
//   node tools/discord-sync.mjs titles.json            — синк всех серверов: новые слова от разведки, истёкшие защиты снимаются
//   node tools/discord-sync.mjs titles.json --setup    — плюс команды бота, адрес для Discord и описание приложения
// Нужен DISCORD_BOT_TOKEN. Итог — data/discord-stats.json (только числа: серверы и защиты, без названий серверов)
// и сообщение Антону в Telegram, когда число серверов изменилось.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_ID, COMMANDS, SITE, api, oursAll, stateOf, applyState, expired, ruleBody } from './lib/discord-rule.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOKEN = process.env.DISCORD_BOT_TOKEN;
const [file] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const SETUP = process.argv.includes('--setup');
if (!TOKEN) { console.log('нет DISCORD_BOT_TOKEN — пропуск'); process.exit(0); }
const titles = JSON.parse(fs.readFileSync(file, 'utf8'));
const today = new Date().toISOString().slice(0, 10);

if (SETUP) {
  const c = await api(TOKEN, `/applications/${APP_ID}/commands`, { method: 'PUT', body: JSON.stringify(COMMANDS) });
  console.log(`команды: ${c.ok ? 'ок' : c.status + ' ' + c.text.slice(0, 200)}`);
  const a = await api(TOKEN, '/applications/@me', { method: 'PATCH', body: JSON.stringify({
    interactions_endpoint_url: `${SITE}/discord/interactions`,
    // текст профиля (Антон 11.12: «только не нейрослоп»)
    description: "Stops spoilers in your server.\n/protect a game, show, film or anime, and Discord AutoMod blocks messages that spoil it. Talking about the title is still fine. Protection turns off by itself once it's safe.\nThe bot can't read messages and keeps no data.\nFree. mutespoilers.com/discord",
  }) });
  console.log(`адрес и описание: ${a.ok ? 'ок' : a.status + ' ' + a.text.slice(0, 300)}`);
  if (!c.ok || !a.ok) process.exitCode = 1;
}

// все серверы бота (по 200 за раз)
const guilds = [];
for (let after = '0'; ;) {
  const r = await api(TOKEN, `/users/@me/guilds?limit=200&after=${after}`);
  if (!r.ok) { console.log(`список серверов: ${r.status}`); process.exitCode = 1; break; }
  guilds.push(...r.json);
  if (r.json.length < 200) break;
  after = r.json[r.json.length - 1].id;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let protections = 0, changed = 0, removed = 0, failed = 0;
const per = {};
for (const g of guilds) {
  const rr = await api(TOKEN, `/guilds/${g.id}/auto-moderation/rules`);
  if (!rr.ok) { failed++; continue; }
  const mine = oursAll(rr.json);
  if (!mine.length) continue;
  // два /protect подряд на новом сервере могли создать два наших правила — сливаем в первое, лишние удаляем
  const rule = mine[0];
  const st = [...new Map(mine.flatMap(stateOf).map((x) => [`${x.slug}:${x.lang}`, x])).values()];
  if (!st.length) continue;                           // нет наших меток — правило не трогаем
  const by = new Map(titles.map((t) => [t.slug, t]));
  if (st.some((x) => !by.has(x.slug))) { console.log(`  ${g.id}: тайтла нет в данных — защиту не трогаю`); protections += st.length; continue; }
  const keep = st.filter((x) => !expired(by.get(x.slug), today) && by.get(x.slug).rx[x.lang]);
  removed += st.length - keep.length;
  const want = ruleBody(keep, titles, [...new Set(mine.flatMap((r) => r.exempt_channels || []))]).body;
  const now = { keyword_filter: rule.trigger_metadata?.keyword_filter || [], regex_patterns: rule.trigger_metadata?.regex_patterns || [], allow_list: rule.trigger_metadata?.allow_list || [] };
  let good = true;
  if (!want || !same(want.trigger_metadata, now)) {
    const r = await applyState(TOKEN, g.id, rule, keep, titles, [...new Set(mine.flatMap((r) => r.exempt_channels || []))]);
    if (r.ok) changed++; else { failed++; good = false; }
  }
  // лишние наши правила удаляем только после того, как основное записалось (ревью 11.12)
  if (good) for (const extra of mine.slice(1)) if (stateOf(extra).length) await api(TOKEN, `/guilds/${g.id}/auto-moderation/rules/${extra.id}`, { method: 'DELETE' });
  protections += keep.length;
  for (const x of keep) per[x.slug] = (per[x.slug] || 0) + 1;
  await new Promise((r) => setTimeout(r, 300));   // бережно к лимитам Discord
}

const top = Object.entries(per).sort((a, b) => b[1] - a[1]).slice(0, 5);
const stats = { date: today, servers: guilds.length, protections, top: Object.fromEntries(top) };
const sf = path.join(ROOT, 'data', 'discord-stats.json');
let prev = {}; try { prev = JSON.parse(fs.readFileSync(sf, 'utf8')); } catch { /* первый запуск */ }
fs.writeFileSync(sf, JSON.stringify(stats, null, 2) + '\n');
console.log(`серверов ${guilds.length}, защит ${protections}, обновлено правил ${changed}, снято истёкших ${removed}, ошибок ${failed}`);

if (prev.servers !== undefined && prev.servers !== guilds.length && process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
  const names = new Map(titles.map((t) => [t.slug, t.name]));
  const text = `🛡 Discord-бот MuteSpoilers: серверов ${prev.servers} → ${guilds.length}, защит ${protections}`
    + (top.length ? `\nчаще всего: ${top.map(([s, n]) => `${names.get(s) || s} (${n})`).join(', ')}` : '');
  await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT_ID, text, disable_web_page_preview: true }),
  }).catch(() => {});
}
