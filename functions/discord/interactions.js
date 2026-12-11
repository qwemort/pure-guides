// Cloudflare Pages Function: Discord-бот MuteSpoilers (11.12.2026). Адрес для Discord: https://mutespoilers.com/discord/interactions
// Секрет в настройках Pages: DISCORD_BOT_TOKEN (кладётся из секретов репо в ms-build.yml). Логика правила — tools/lib/discord-rule.mjs.
// Бот не читает сообщения и ничего не хранит: всё состояние лежит в правиле AutoMod самого сервера.
import { PUBLIC_KEY, APP_ID, SITE, INVITE, LANGS, localeLang, ours, stateOf, applyState, api, expired, fmtDate } from '../../tools/lib/discord-rule.mjs';

const hex = (s) => new Uint8Array(s.match(/../g).map((b) => parseInt(b, 16)));
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
const EPHEMERAL = 64;

async function verify(request, body) {
  const sig = request.headers.get('X-Signature-Ed25519');
  const ts = request.headers.get('X-Signature-Timestamp');
  if (!sig || !ts || !/^[0-9a-f]{128}$/i.test(sig)) return false;
  const data = new TextEncoder().encode(ts + body);
  for (const alg of [{ name: 'Ed25519' }, { name: 'NODE-ED25519', namedCurve: 'NODE-ED25519' }]) {
    try {
      const key = await crypto.subtle.importKey('raw', hex(PUBLIC_KEY), alg, false, ['verify']);
      return await crypto.subtle.verify(alg.name === 'Ed25519' ? 'Ed25519' : alg, key, hex(sig), data);
    } catch { /* этот вариант имени алгоритма не поддерживается — пробуем следующий */ }
  }
  return false;
}

let cache = null, cacheAt = 0;
async function titles(env, request) {
  if (cache && Date.now() - cacheAt < 10 * 60 * 1000) return cache;
  const r = await env.ASSETS.fetch(new URL('/discord/titles.json', request.url));
  cache = r.ok ? await r.json() : (cache || []);
  cacheAt = Date.now();
  return cache;
}
const today = () => new Date().toISOString().slice(0, 10);
const opt = (data, name) => (data.options || []).find((o) => o.name === name)?.value;

// ответ на исходное «бот думает…» (если не успели ответить сразу)
const reply = (token, content) => fetch(`https://discord.com/api/v10/webhooks/${APP_ID}/${token}/messages/@original`, {
  method: 'PATCH', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
});

async function protect(env, i, list) {
  const g = i.guild_id, d = i.data;
  const slug = opt(d, 'title'), mode = opt(d, 'mode') === 'e' ? 'e' : 's', ch = opt(d, 'spoilers_channel');
  const typed = String(slug || '').toLowerCase().trim();
  const t = list.find((x) => x.slug === slug) || list.find((x) => x.name.toLowerCase() === typed || (x.alt || []).includes(typed));
  if (!t) return (`I don't know this title yet. Pick one from the list, or ask for it: ${SITE}/request/`);
  if (expired(t, today())) return (`**${t.name}** is already safe to talk about (spoiler window ended ${fmtDate(t.until)}).`);
  const rules = await api(env.DISCORD_BOT_TOKEN, `/guilds/${g}/auto-moderation/rules`);
  if (rules.status === 403) return (`I need the **Manage Server** permission to set up AutoMod. Re-invite me: ${INVITE}`);
  if (!rules.ok) return (`Discord didn't answer (${rules.status}). Please try again in a minute.`);
  const rule = ours(rules.json);
  // языки: английский + язык сервера + выбранный (только те, что есть у тайтла)
  const langs = [...new Set(['en', localeLang(i.guild_locale), opt(d, 'language')].filter((l) => l && t.rx[l]))];
  const state = stateOf(rule).filter((x) => x.slug !== t.slug).concat(langs.map((lang) => ({ slug: t.slug, mode, lang })));
  const channels = (rule?.exempt_channels || []).concat(ch ? [ch] : []);
  const r = await applyState(env.DISCORD_BOT_TOKEN, g, rule, state, list, channels);
  if (!r.ok) return (r.error);
  const until = t.until ? ` until **${fmtDate(t.until)}**` : '';
  const where = ch ? ` Spoilers go in <#${ch}>.` : '';
  const what = mode === 'e' ? 'every mention of it is hidden' : 'people can still talk about it, spoilers get blocked';
  const ln = langs.map((l) => LANGS[l]).join(', ');
  return (`🛡 This server is now protected from **${t.name}** spoilers${until} (${what}; ${ln}).${where}\nDiscord AutoMod does the blocking, the bot can't read messages. Protect your server too: <${SITE}/discord/>`);
}

async function unprotect(env, i, list) {
  const g = i.guild_id, slug = opt(i.data, 'title');
  const rules = await api(env.DISCORD_BOT_TOKEN, `/guilds/${g}/auto-moderation/rules`);
  if (!rules.ok) return (rules.status === 403 ? `I need the **Manage Server** permission. Re-invite me: ${INVITE}` : `Discord didn't answer (${rules.status}). Please try again.`);
  const rule = ours(rules.json);
  const st = stateOf(rule);
  if (!st.some((x) => x.slug === slug)) return ('This title is not protected here. See /status.');
  const r = await applyState(env.DISCORD_BOT_TOKEN, g, rule, st.filter((x) => x.slug !== slug), list, rule?.exempt_channels);
  const name = list.find((x) => x.slug === slug)?.name || slug;
  return (r.ok ? `Done: **${name}** spoilers are no longer blocked.` : r.error);
}

async function status(env, i, list) {
  const rules = await api(env.DISCORD_BOT_TOKEN, `/guilds/${i.guild_id}/auto-moderation/rules`);
  if (!rules.ok) return (rules.status === 403 ? `I need the **Manage Server** permission. Re-invite me: ${INVITE}` : `Discord didn't answer (${rules.status}).`);
  const st = stateOf(ours(rules.json));
  if (!st.length) return ('Nothing is protected yet. Try `/protect`.');
  const by = new Map();
  for (const x of st) { const g = by.get(x.slug) || { ...x, langs: [] }; g.langs.push(LANGS[x.lang] || x.lang); by.set(x.slug, g); }
  const lines = [...by.values()].map(({ slug, mode, langs }) => {
    const t = list.find((x) => x.slug === slug);
    return `• **${t?.name || slug}** — ${mode === 'e' ? 'every mention' : 'spoilers only'} (${langs.join(', ')})${t?.until ? `, until ${fmtDate(t.until)}` : ''}`;
  });
  return (`🛡 Protected on this server:\n${lines.join('\n')}`);
}

function suggest(i, list) {
  const q = String((i.data.options || []).find((o) => o.focused)?.value || '').toLowerCase().trim();
  const day = today();
  const live = list.filter((t) => !expired(t, day));
  const hit = (t) => !q || t.name.toLowerCase().includes(q) || t.slug.includes(q.replace(/\s+/g, '-')) || (t.alt || []).some((a) => a.includes(q));
  // сначала то, что выходит скоро (по дате выхода), потом остальное по алфавиту
  const soon = live.filter((t) => t.release && t.release >= day).sort((a, b) => a.release.localeCompare(b.release));
  const rest = live.filter((t) => !soon.includes(t));
  const choices = [...soon, ...rest].filter(hit).slice(0, 25).map((t) => ({ name: (t.release ? `${t.name} (${t.release.slice(0, 4)})` : t.name).slice(0, 100), value: t.slug }));
  return json({ type: 8, data: { choices } });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (Number(request.headers.get('Content-Length') || 0) > 50000) return new Response('too big', { status: 413 });
  const body = await request.text();
  if (!(await verify(request, body))) return new Response('bad signature', { status: 401 });
  let i; try { i = JSON.parse(body); } catch { return new Response('bad json', { status: 400 }); }
  if (i.type === 1) return json({ type: 1 });                                     // PING от Discord
  const list = await titles(env, request);
  if (i.type === 4) return suggest(i, list);
  if (i.type === 2 && !list.length) return json({ type: 4, data: { content: 'The title list is updating. Please try again in a few minutes.', flags: EPHEMERAL } });                                      // подсказки названий
  if (i.type !== 2) return json({ type: 4, data: { content: 'Unknown action.', flags: EPHEMERAL } });
  if (!i.guild_id) return json({ type: 4, data: { content: 'Add me to a server first: ' + INVITE, flags: EPHEMERAL } });
  if (!env.DISCORD_BOT_TOKEN) return json({ type: 4, data: { content: 'The bot is being set up. Try again later.', flags: EPHEMERAL } });
  const name = i.data?.name;
  const run = { protect, unprotect, status }[name];
  if (!run) return json({ type: 4, data: { content: 'Unknown command.', flags: EPHEMERAL } });
  const flags = name === 'status' ? EPHEMERAL : 0;
  // 11.12: сначала пробуем сделать всё и ответить в этом же запросе (у Discord 3 секунды) — без отдельного запроса
  // с ответом, который из Cloudflare иногда зависает. Не успели — «думаю…», ответ отдельным запросом позже.
  const work = run(env, i, list).catch((e) => `Something went wrong (${String(e?.message || e).slice(0, 80)}). Please try again.`);
  const quick = await Promise.race([work, new Promise((r) => setTimeout(() => r(null), 2300))]);
  if (quick !== null) return json({ type: 4, data: { content: quick, flags, allowed_mentions: { parse: [] } } });
  context.waitUntil(work.then((content) => reply(i.token, content)));
  return json({ type: 5, data: flags ? { flags } : {} });
}

// GET ?check=1 — проверка, пускает ли Discord запросы с Cloudflare (статус и время, без токена и данных)
export async function onRequestGet({ request, env }) {
  if (new URL(request.url).searchParams.get('check') !== '1') return Response.redirect(SITE + '/discord/', 302);
  const t0 = Date.now();
  let out;
  try {
    const r = await fetch('https://discord.com/api/v10/users/@me', { headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`, 'User-Agent': 'MuteSpoilers (https://mutespoilers.com, 1.0)' }, signal: AbortSignal.timeout(8000) });
    const body = await r.text();
    out = { status: r.status, ms: Date.now() - t0, ok: r.ok, blocked: /1015|cloudflare/i.test(body) && !r.ok, retry_after: r.headers.get('retry-after') };
  } catch (e) { out = { error: String(e?.name || e), ms: Date.now() - t0 }; }
  return json({ token: !!env.DISCORD_BOT_TOKEN, discord: out });
}
