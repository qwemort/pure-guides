// Живые заголовки для проверки списков слов (Антон 02.01.2027: «лучше сделаем всё до 9 числа»).
// Берёт выдачу YouTube через ОФИЦИАЛЬНЫЙ YouTube Data API: по одному поиску на тайтл (до 50 видео) + полные описания и теги.
// Плюс контроль: обычные популярные видео без нашей темы (сколько чужого спрячет фраза).
// Сами заголовки в репозиторий НЕ пишем: там бывают спойлеры, и правила YouTube не дают хранить их дольше 30 дней.
// Они уходят в архив запуска (живёт 3 дня). Если архив скачать нельзя, открытый ключ даётся при запуске (PUB_KEY), и выборка печатается
// в журнал зашифрованной, строками PSE: прочитать её может только владелец закрытой половины. Фразы выбирает tools/phrase-pick.mjs,
// в data/tested/ попадают только числа.
//   node tools/phrase-sample.mjs [--lang en] [--only slug,slug] [--max 92] [--days 240] [--q2]     (секрет YOUTUBE_API_KEY)
// Квота: поиск = 100 единиц, всё остальное по 1; бесплатно 10 000 в день (сброс в 09:00 по Варшаве).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
const A = process.argv.slice(2); const opt = (k, d) => { const i = A.indexOf(k); return i >= 0 ? A[i + 1] : d; };
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const KEY = process.env.YOUTUBE_API_KEY; if (!KEY) { console.error('нет YOUTUBE_API_KEY'); process.exit(2); }
const LANG = opt('--lang', 'en'); const ONLY = new Set(String(opt('--only', '') || '').split(',').map((x) => x.trim()).filter(Boolean));
const MAX = +opt('--max', 92); const DAYS = +opt('--days', 240); const SECOND = A.includes('--q2');
const GEO = { en: ['US', 'en'], ru: ['KZ', 'ru'], uk: ['UA', 'uk'], pl: ['PL', 'pl'], 'pt-BR': ['BR', 'pt'], es: ['MX', 'es'], fr: ['FR', 'fr'], de: ['DE', 'de'], it: ['IT', 'it'] }[LANG];
if (!GEO) { console.error(`нет страны для языка ${LANG}`); process.exit(2); }
const Q = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'phrase-queries.json'), 'utf8'));
const unent = (s) => String(s || '').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
let units = 0;
async function api(method, params, cost) {
  const u = `https://www.googleapis.com/youtube/v3/${method}?${new URLSearchParams({ ...params, key: KEY })}`;
  for (let i = 0; i < 3; i++) {
    let j; try { j = await (await fetch(u, { signal: AbortSignal.timeout(20000) })).json(); } catch (e) { if (i === 2) throw new Error(`сеть: ${e.message}`); continue; }
    units += cost;
    if (!j.error) return j;
    const why = `${j.error.code} ${String(j.error.errors?.[0]?.reason || j.error.message).slice(0, 80)}`;
    if (/quota|rateLimit/i.test(why)) throw Object.assign(new Error(why), { quota: true });
    if (j.error.code < 500) throw new Error(why);
  }
  throw new Error('YouTube не ответил');
}
const full = async (ids) => {
  const out = {}; for (let i = 0; i < ids.length; i += 50) { const j = await api('videos', { part: 'snippet,statistics', id: ids.slice(i, i + 50).join(','), maxResults: 50 }, 1); for (const v of j.items || []) out[v.id] = v; }
  return out;
};

const titles = fs.readdirSync(path.join(ROOT, 'data', 'titles')).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'titles', f), 'utf8')))
  .filter((t) => t.words?.[LANG] && (ONLY.size ? ONLY.has(t.slug) : !fs.existsSync(path.join(ROOT, 'data', 'deep', t.slug, `${LANG}.html`))));
const after = new Date(Date.now() - DAYS * 864e5).toISOString().slice(0, 19) + 'Z';
const out = { lang: LANG, checked: new Date().toISOString(), region: GEO[0], days: DAYS, titles: {}, control: [] }; let searches = 0;
for (const t of titles) {
  if (searches >= MAX) { console.log(`стоп: ${MAX} поисков, остальные тайтлы в другой раз`); break; }
  const o = Q[LANG]?.[t.slug] || {}; const name = String(t.names[LANG] || t.names.en).replace(/\s*\([^)]*\)\s*$/, '');
  const q = SECOND ? (o.q2 || `${o.q || name} spoilers`) : (o.q || name);
  const p = { part: 'snippet', type: 'video', maxResults: 50, regionCode: GEO[0], relevanceLanguage: GEO[1], q, publishedAfter: after };
  try {
    let j = await api('search', p, 100); searches++;
    let ids = (j.items || []).map((x) => x.id?.videoId).filter(Boolean); let wide = false;
    if (ids.length < 15 && searches < MAX) { const { publishedAfter, ...rest } = p; j = await api('search', rest, 100); searches++; ids = [...new Set([...ids, ...(j.items || []).map((x) => x.id?.videoId).filter(Boolean)])]; wide = true; }
    const v = await full(ids);
    out.titles[t.slug] = { q, wide, items: ids.filter((id) => v[id]).map((id) => ({ id, title: unent(v[id].snippet.title), channel: v[id].snippet.channelTitle, date: v[id].snippet.publishedAt.slice(0, 10),
      views: +(v[id].statistics?.viewCount || 0), desc: String(v[id].snippet.description || '').slice(0, 700), tags: (v[id].snippet.tags || []).join(', ').slice(0, 400) })) };
    console.log(`${t.slug}: «${q}» → ${out.titles[t.slug].items.length}${wide ? ' (без ограничения по дате)' : ''}`);
  } catch (e) { console.log(`${t.slug}: ${e.message}`); if (e.quota) { console.log('::warning::кончилась дневная квота YouTube, остальное в другой день'); break; } }
}
// Контроль: популярные видео по разделам (1 единица за страницу): здесь нашей темы почти нет
for (const cat of ['', '1', '2', '10', '15', '17', '20', '22', '23', '24', '25', '26', '28']) {
  let page = ''; for (let i = 0; i < 4; i++) {
    try {
      const j = await api('videos', { part: 'snippet', chart: 'mostPopular', regionCode: GEO[0], maxResults: 50, ...(cat ? { videoCategoryId: cat } : {}), ...(page ? { pageToken: page } : {}) }, 1);
      for (const v of j.items || []) out.control.push({ id: v.id, title: unent(v.snippet.title), desc: String(v.snippet.description || '').slice(0, 300) });
      page = j.nextPageToken; if (!page) break;
    } catch { break; }
  }
}
out.control = [...new Map(out.control.map((x) => [x.id, x])).values()];
out.units = units; fs.mkdirSync(path.join(ROOT, 'out'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'out', `phrase-sample-${LANG}${SECOND ? '-2' : ''}.json`), JSON.stringify(out));
console.log(`тайтлов ${Object.keys(out.titles).length} из ${titles.length}, поисков ${searches}, контрольных видео ${out.control.length}, квота ${units}`);
if (process.env.PUB_KEY) {
  const key = crypto.randomBytes(32), iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([c.update(zlib.brotliCompressSync(Buffer.from(JSON.stringify(out)))), c.final()]);
  const head = crypto.publicEncrypt({ key: Buffer.from(process.env.PUB_KEY, 'base64').toString(), padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, key);
  const line = [head, iv, c.getAuthTag(), body].map((x) => x.toString('base64')).join('.');
  for (let i = 0; i < line.length; i += 8000) console.log(`PSE ${line.slice(i, i + 8000)}`);
}
if (!Object.keys(out.titles).length) process.exit(2);
