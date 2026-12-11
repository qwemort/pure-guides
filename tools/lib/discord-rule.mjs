// Discord-бот MuteSpoilers (11.12.2026, Антон: «строим, самая сильная штука наша»). План: pure-extensions docs/DISCORD-BOT.md.
// Общая логика для functions/discord/interactions.js (команды) и tools/discord-sync.mjs (раз в день).
//
// Бот НЕ читает сообщения: он держит на сервере ОДНО правило Discord AutoMod «MuteSpoilers», блокирует сам Discord.
// Своих данных у бота нет: что защищено, записано в самом правиле, в allow_list — строки вида «mutespoilers:<slug>:s»
// (s = только спойлеры, e = всё). Их никто не напишет в чате, так что как исключения они ничего не пропускают.
// Канал для спойлеров — exempt_channels правила.
// Лимиты Discord (docs.discord.com, 11.12): ≤6 keyword-правил на сервер, regex ≤10 по ≤260, слов ≤1000 по ≤60,
// allow_list ≤100 по ≤60, custom_message ≤150, каналов-исключений ≤50.

export const APP_ID = '1581049047458906235';
export const PUBLIC_KEY = '0904f90d712440143b30866da46d5762f1ab6da6eda083e1d3c2c4df7ab61d49';
export const RULE_NAME = 'MuteSpoilers';
export const SITE = 'https://mutespoilers.com';
export const INVITE = `https://discord.com/oauth2/authorize?client_id=${APP_ID}&scope=bot+applications.commands&permissions=32`;
export const MESSAGE = '🛡 Hidden by MuteSpoilers: this looks like a spoiler. Post it in a spoiler channel. Protect your server: mutespoilers.com/discord';
const TAG = 'mutespoilers:';
export const MAX_RX = 10, MAX_KW = 1000;

// 11.12: языки (Антон: «на все, которые мы используем»). По умолчанию английский + язык сервера (guild_locale).
export const LANGS = { en: 'English', ru: 'Русский', uk: 'Українська', pl: 'Polski', 'pt-BR': 'Português (BR)', de: 'Deutsch', fr: 'Français',
  es: 'Español', it: 'Italiano', tr: 'Türkçe', ja: '日本語', ko: '한국어', 'zh-CN': '中文' };
export function localeLang(loc) {
  if (!loc) return null;
  if (LANGS[loc]) return loc;
  const base = String(loc).split('-')[0];
  if (base === 'zh') return 'zh-CN';
  if (base === 'pt') return 'pt-BR';
  return LANGS[base] ? base : null;
}

// что защищено сейчас: [{slug, mode, lang}] из правила (или пусто); старые метки без языка — английский
export function stateOf(rule) {
  const out = [];
  for (const a of rule?.trigger_metadata?.allow_list || []) {
    const m = /^mutespoilers:([a-z0-9-]+):([se])(?::([a-zA-Z-]{2,5}))?$/.exec(a);
    if (m) out.push({ slug: m[1], mode: m[2], lang: m[3] || 'en' });
  }
  return out;
}
// 11.12 (ревью): своё правило = создал наш бот (creator_id) — правило модератора с тем же именем не трогаем
export const oursAll = (rules) => (rules || []).filter((r) => r.trigger_type === 1 && r.creator_id === APP_ID && r.name === RULE_NAME);
export const ours = (rules) => oursAll(rules)[0] || null;

// today — 'YYYY-MM-DD'; тайтл без даты «безопасно» (архив) защищается, пока его не снимут
export const expired = (t, today) => !!(t && t.until && t.until < today);

// тело правила из списка защит; ошибка — строка для модератора
export function ruleBody(state, titles, channels) {
  const by = new Map(titles.map((t) => [t.slug, t]));
  const missing = state.filter((x) => !by.has(x.slug));
  if (missing.length) return { error: 'The title list is updating. Please try again in a few minutes.', missing };
  const rx = [], kw = [], allow = [];
  const seen = new Set();
  for (const { slug, mode, lang = 'en' } of state) {
    const t = by.get(slug);
    const tag = `${TAG}${slug}:${mode}:${lang}`;
    if (!t || !t.rx[lang] || seen.has(tag)) continue;
    seen.add(tag);
    allow.push(tag);
    if (mode === 'e') kw.push(...t.kw[lang]); else rx.push(t.rx[lang]);
  }
  const words = [...new Set(kw)];
  if (!allow.length) return { empty: true };
  if (words.length > MAX_KW) return { error: 'Too many "every mention" titles for one Discord filter. Switch one to "spoilers only" or /unprotect it.' };
  if (allow.length > 100) return { error: 'Too many protected titles. /unprotect one first.' };
  if (rx.length > MAX_RX) return { error: `Discord allows ${MAX_RX} "spoilers only" filters per server (one per title and language). Remove a title with /unprotect first.` };
  return {
    body: {
      name: RULE_NAME, event_type: 1, trigger_type: 1, enabled: true,
      trigger_metadata: { keyword_filter: words, regex_patterns: rx, allow_list: allow },
      actions: [{ type: 1, metadata: { custom_message: MESSAGE } }],
      exempt_channels: [...new Set(channels || [])].slice(0, 50),
    },
  };
}

export const fmtDate = (iso) => {
  if (!iso) return '';
  const d = new Date(iso + 'T00:00:00Z');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
};

// Discord REST с токеном бота
export async function api(token, path, opt = {}) {
  const { _retried, ...o } = opt;
  const r = await fetch('https://discord.com/api/v10' + path, {
    ...o, signal: AbortSignal.timeout(9000),   // 11.12: зависший запрос не держит бота вечно
    headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'MuteSpoilers (https://mutespoilers.com, 1.0)', ...(o.headers || {}) },
  });
  if (r.status === 429 && !_retried) {
    const wait = Math.min(10, Number(r.headers.get('retry-after') || 1));
    await new Promise((s) => setTimeout(s, wait * 1000));
    return api(token, path, { ...opt, _retried: true });
  }
  const text = await r.text();
  let json = null; try { json = text ? JSON.parse(text) : null; } catch { /* не JSON */ }
  return { ok: r.ok, status: r.status, json, text };
}

// поставить/обновить/удалить правило по списку защит; вернёт {ok, error?, rule?}
export async function applyState(token, guild, rule, state, titles, channels) {
  const b = ruleBody(state, titles, channels);
  if (b.error) return { ok: false, error: b.error };
  if (b.empty) {
    if (rule) await api(token, `/guilds/${guild}/auto-moderation/rules/${rule.id}`, { method: 'DELETE' });
    return { ok: true, rule: null };
  }
  const r = rule
    ? await api(token, `/guilds/${guild}/auto-moderation/rules/${rule.id}`, { method: 'PATCH', body: JSON.stringify({ trigger_metadata: b.body.trigger_metadata, exempt_channels: b.body.exempt_channels }) })
    : await api(token, `/guilds/${guild}/auto-moderation/rules`, { method: 'POST', body: JSON.stringify(b.body) });
  if (r.ok) return { ok: true, rule: r.json };
  if (r.status === 403) return { ok: false, error: `I need the **Manage Server** permission to set up AutoMod. Re-invite me: ${INVITE}` };
  if (r.status === 400 && /maximum number|max(imum)? .*rules/i.test(r.text)) return { ok: false, error: 'This server already uses all 6 keyword AutoMod rules. Free one in Server Settings → AutoMod, then try again.' };
  return { ok: false, error: `Discord refused the filter (${r.status}). Please try again later.` };
}

// команды бота (регистрируются глобально)
export const COMMANDS = [
  {
    name: 'protect', description: 'Block spoilers for a game, show, film or anime on this server',
    default_member_permissions: '32', dm_permission: false,
    options: [
      { type: 3, name: 'title', description: 'What to protect', required: true, autocomplete: true },
      { type: 3, name: 'mode', description: 'What to block', required: false, choices: [
        { name: 'Spoilers only (people can still talk about it)', value: 's' },
        { name: 'Every mention (release week)', value: 'e' },
      ] },
      { type: 7, name: 'spoilers_channel', description: 'A channel where spoilers are allowed', required: false, channel_types: [0, 5, 15] },
      { type: 3, name: 'language', description: 'Extra language to block in (English and the server language are on by default)', required: false,
        choices: Object.entries(LANGS).map(([value, name]) => ({ name, value })) },
    ],
  },
  {
    name: 'unprotect', description: 'Stop blocking spoilers for a title',
    default_member_permissions: '32', dm_permission: false,
    options: [{ type: 3, name: 'title', description: 'Which title', required: true, autocomplete: true }],
  },
  { name: 'status', description: 'What this server is protected from, and until when', default_member_permissions: '32', dm_permission: false },
];
