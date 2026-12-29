// Разовая разведка для бота Threads (29.12.2026): что умеет токен, до какого числа жив, какие данные доступны. Ничего не публикует.
// В журнал пишутся только числа и тексты СВОИХ постов; чужие ответы — только длина и время.
const G = 'https://graph.threads.net/v1.0';
const get = async (T, p, q = {}) => { const r = await fetch(`${G}/${p}?${new URLSearchParams({ ...q, access_token: T })}`, { signal: AbortSignal.timeout(30000) }); const j = await r.json().catch(() => ({})); if (!r.ok || j.error) throw new Error(`${r.status} ${(j.error || {}).message || ''}`.slice(0, 160)); return j; };
const post = async (T, p, q) => { const r = await fetch(`${G}/${p}`, { method: 'POST', body: new URLSearchParams({ ...q, access_token: T }), signal: AbortSignal.timeout(30000) }); const j = await r.json().catch(() => ({})); return j.error ? `ОШИБКА ${r.status} ${j.error.message} ${j.error.error_user_msg || ''}`.slice(0, 220) : `ок (${j.id ? 'заготовка создана, не опубликована' : JSON.stringify(j).slice(0, 80)})`; };
const tryy = async (n, f) => { try { console.log(`${n}: ${await f()}`); } catch (e) { console.log(`${n}: НЕТ (${e.message})`); } };
for (const [lang, T] of [['uk', process.env.THREADS_TOKEN], ['en', process.env.THREADS_TOKEN_EN]]) {
  console.log(`\n===== ${lang}`); if (!T) { console.log('токена нет'); continue; }
  await tryy('токен', async () => { const d = (await get(T, 'debug_token', { input_token: T })).data || {}; return `выдан ${d.issued_at ? new Date(d.issued_at * 1000).toISOString().slice(0, 10) : '?'}, истекает ${d.expires_at ? new Date(d.expires_at * 1000).toISOString().slice(0, 16) : '?'}, права: ${(d.scopes || []).join(' ')}`; });
  await tryy('новый ли токен даёт продление', async () => { const j = await (await fetch(`https://graph.threads.net/refresh_access_token?grant_type=th_refresh_token&access_token=${encodeURIComponent(T)}`)).json(); if (j.error) return `ошибка ${j.error.message}`; let e = ''; try { const d = (await get(j.access_token, 'debug_token', { input_token: j.access_token })).data || {}; e = new Date(d.expires_at * 1000).toISOString().slice(0, 16); } catch (x) { e = x.message; } return `${j.access_token === T ? 'та же строка' : 'ДРУГАЯ строка'}, дней ${Math.round(j.expires_in / 86400)}, истекает ${e}`; });
  const me = await get(T, 'me', { fields: 'id,username,threads_biography' }).catch((e) => (console.log(e.message), null)); if (!me) continue;
  console.log('аккаунт', me.username, '| био:', (me.threads_biography || '').replace(/\n/g, ' / '));
  await tryy('подписчики', async () => { const u = await get(T, `${me.id}/threads_insights`, { metric: 'followers_count' }); return u.data?.[0]?.total_value?.value; });
  const since = Math.floor(Date.parse('2026-10-01') / 1000), until = Math.floor(Date.now() / 1000);
  await tryy('просмотры профиля по дням', async () => { const o = []; for (let a = since; a < until; a += 80 * 86400) { const u = await get(T, `${me.id}/threads_insights`, { metric: 'views', since: a, until: Math.min(until, a + 80 * 86400) }); for (const v of u.data?.[0]?.values || []) o.push(`${String(v.end_time).slice(5, 10)}:${v.value}`); } return o.join(' '); });
  await tryy('клики по ссылкам', async () => { const u = await get(T, `${me.id}/threads_insights`, { metric: 'clicks', since, until }); return JSON.stringify(u.data?.[0]?.link_total_values || u.data).slice(0, 700); });
  await tryy('поиск по словам', async () => `${(await get(T, 'keyword_search', { q: 'спойлери', search_type: 'TOP', fields: 'id' })).data?.length} постов`);
  await tryy('упоминания', async () => `${(await get(T, `${me.id}/mentions`, { fields: 'id' })).data?.length}`);
  await tryy('свои ответы', async () => { let n = 0, u = await get(T, 'me/replies', { fields: 'id,timestamp,root_post,replied_to,is_reply_owned_by_me,text', limit: 100 }); const by = {}; for (const x of u.data || []) { n++; const k = x.timestamp.slice(0, 7); by[k] = (by[k] || 0) + 1; } return `${n} последних: ${JSON.stringify(by)}`; });
  for (const [n, q] of [['тема (topic_tag)', { media_type: 'TEXT', text: 'проба', topic_tag: 'Кіно і серіали' }], ['спойлер в тексте', { media_type: 'TEXT', text: 'проба спойлер', text_entities: JSON.stringify([{ entity_type: 'SPOILER', offset: 6, length: 7 }]) }], ['опрос', { media_type: 'TEXT', text: 'проба', poll_attachment: JSON.stringify({ option_a: 'так', option_b: 'ні' }) }], ['картинка-спойлер', { media_type: 'IMAGE', image_url: 'https://qwemort.github.io/pure-guides/media/og.png', text: 'проба', is_spoiler_media: 'true' }]]) await tryy(`заготовка: ${n}`, () => post(T, `${me.id}/threads`, q));
  // свои посты целиком
  let url = { fields: 'id,text,timestamp,media_type,topic_tag,is_quote_post,has_replies,poll_attachment', limit: 100 }, all = [], after = '';
  for (let i = 0; i < 5; i++) { const j = await get(T, `${me.id}/threads`, { ...url, ...(after ? { after } : {}) }).catch((e) => (console.log(e.message), {})); all.push(...(j.data || [])); after = j.paging?.cursors?.after; if (!after || !(j.data || []).length) break; }
  console.log(`постов ${all.length}`);
  for (const p of all) {
    const o = { id: p.id, t: p.timestamp, m: p.media_type, tag: p.topic_tag || '', q: p.is_quote_post || undefined, text: (p.text || '').slice(0, 500) };
    try { const s = await get(T, `${p.id}/insights`, { metric: 'views,likes,replies,reposts,quotes,shares' }); for (const x of s.data || []) o[x.name[0] === 'r' ? x.name.slice(0, 3) : x.name[0]] = x.values?.[0]?.value ?? x.total_value?.value ?? 0; } catch (e) { o.e = e.message.slice(0, 60); }
    if (p.has_replies) try { const c = await get(T, `${p.id}/conversation`, { fields: 'id,timestamp,is_reply_owned_by_me,text,replied_to', reverse: 'false', limit: 100 }); const d = (x) => Math.round((Date.parse(x.timestamp) - Date.parse(p.timestamp)) / 60000); o.c = (c.data || []).slice(0, 60).map((x) => `${x.is_reply_owned_by_me ? 'Я' : 'л'}${d(x)}${/https?:/.test(x.text || '') ? 'L' : ''}`).join(' '); } catch (e) { o.c = 'ERR ' + e.message.slice(0, 60); }
    console.log('POST ' + JSON.stringify(o));
  }
}
