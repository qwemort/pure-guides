// Разовая диагностика поиска (29.12.2026): переезд, индекс Google (URL Inspection API), показы, магазин. Только чтение.
// Результат шифруется открытым ключом сессии и пишется в out-doctor.enc: в публичный лог цифры не попадают.
import fs from 'node:fs'; import crypto from 'node:crypto'; import { execFileSync } from 'node:child_process'; import { googleToken, gget, gpost } from './google-api.mjs';
const PUB = `-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAs7QvAC6c2zOYle/MJjla
76o4kVK/x70ZmBaKweEcl6VVSm+rP+uFEK6wtETjWhtzlloNvLM2gSjfj2yhcyXQ
D8HGc9iO5zPgZVIktmpqdiSR3hiZXVNvgk7qIMDAUR1fSbV5BhZ+SYRzPJUK2i9n
heOGbgWmmcNMSL6qXgBq46TjDJ5vyYK9p76wFAnSbcseYE1TLGqUM8eFMK/Libt2
bOLDHhkoIEdlP+rrmBwurgtn/bDRofwosVMwLdtpKfOVjSOtIch2p08HhmW62/Cu
IOXhUFBiuC7NYn6bOvU4eIf2kUMKQMX1k+yAVfGxqJNRuhgHQJHs6ZC4RpESmW/u
ByCNXftgYUArtXflc1VpABtkgYmtSW31qv0VtlAB6aL6cRZ4jRMyF3AntxZ2hbBB
7aQ9qEOFOQXG1PaB0A9dwA0j/bogdDt45mbP48PFr1mfISiEYMFRbkAnu+fSWVeX
ngMgAcVGwOXPVVyIOMpTrIQkjLeEEHda8q/VoL/WPQflAgMBAAE=
-----END PUBLIC KEY-----`;
const R = { at: new Date().toISOString() }, NEW = 'sc-domain:mutespoilers.com', OLD = 'https://qwemort.github.io/pure-guides/';
const safe = async (k, f) => { try { R[k] = await f(); } catch (e) { R[k] = { error: String(e.message).slice(0, 300) }; } console.log(k, R[k]?.error ? 'ошибка' : 'ок'); };
const pool = async (a, n, f) => { const o = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < a.length) { const j = i++; try { o[j] = await f(a[j]); } catch (e) { o[j] = { u: a[j], error: String(e.message).slice(0, 200) }; } } })); return o; };
const keep = JSON.parse(fs.readFileSync('data/index-keep.json', 'utf8')).keep;
const B = 'https://mutespoilers.com';
// 1. цепочки переездов и ответ страниц
const chain = (u) => { const o = execFileSync('curl', ['-sS', '-m', '25', '-o', '/dev/null', '-D', '-', '-L', '--max-redirs', '6', u], { encoding: 'utf8' }); return { u, h: o.split(/\r?\n/).filter((l) => /^(HTTP|location|x-robots|link|cf-mitigated|cache-control|vary|content-language)/i.test(l)) }; };
const oldFiles = ['', 'avoid-avengers-doomsday-spoilers.html', 'avoid-harry-potter-hbo-series-spoilers.html', 'avoid-harry-potter-hbo-series-spoilers.fr.html', 'avoid-chainsaw-man-spoilers.fr.html', 'block-gta6-spoilers.html', 'block-gta6-spoilers.fr.html', 'block-gta6-spoilers.pt-br.html', 'block-gta6-spoilers.es.html', 'avoid-gta-6-spoilers.html', 'spoiler-blocker.html'];
await safe('chains', () => pool([...oldFiles.map((f) => OLD + f), ...oldFiles.map((f) => `${B}/${f}`), 'http://mutespoilers.com/', 'https://www.mutespoilers.com/', 'https://mutespoilers.pages.dev/', `${B}/robots.txt`, `${B}/sitemap.xml`, `${B}/movies/avengers-doomsday`, `${B}/games/gta-6/`, `${B}/fr/games/gta-6/`], 4, async (u) => chain(u)));
await safe('pages', () => pool(['/', '/ru/', '/movies/avengers-doomsday/', '/games/gta-6/', '/tv/harry-potter-hbo-series/', '/extension/', '/guides/youtube/'], 3, async (p) => { const r = await fetch(B + p); const t = await r.text(); return { p, s: r.status, len: t.length, title: (t.match(/<title>(.*?)</) || [])[1], robots: (t.match(/<meta name="robots"[^>]*>/) || [])[0], canon: (t.match(/<link rel="canonical"[^>]*>/) || [])[0], xr: r.headers.get('x-robots-tag'), hl: (t.match(/hreflang=/g) || []).length }; }));
await safe('robots', async () => (await (await fetch(B + '/robots.txt')).text()).slice(0, 3000));
const tk = await googleToken(['https://www.googleapis.com/auth/chromewebstore.readonly', 'https://www.googleapis.com/auth/webmasters.readonly']);
const W = 'https://www.googleapis.com/webmasters/v3/sites/';
for (const [n, s] of [['new', NEW], ['old', OLD]]) {
  await safe(`${n}_sitemaps`, () => gget(`${W}${encodeURIComponent(s)}/sitemaps`, tk));
  const q = (dimensions, extra = {}) => gpost(`${W}${encodeURIComponent(s)}/searchAnalytics/query`, tk, { startDate: '2026-11-01', endDate: '2026-12-29', dimensions, rowLimit: 25000, dataState: 'all', ...extra }).then((r) => (r.rows || []).map((x) => [...x.keys, x.clicks, x.impressions, +x.position.toFixed(1)]));
  for (const d of [['date'], ['date', 'page'], ['date', 'query'], ['page', 'query'], ['date', 'country'], ['date', 'device']]) await safe(`${n}_${d.join('_')}`, () => q(d));
  await safe(`${n}_discover`, () => q(['date'], { type: 'discover' })); await safe(`${n}_image`, () => q(['date'], { type: 'image' }));
}
// 2. что Google думает о каждой странице
const insp = (site) => async (u) => { const r = await gpost('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect', tk, { inspectionUrl: u, siteUrl: site, languageCode: 'en-US' }); const x = r.inspectionResult || {}; return { u, i: x.indexStatusResult, m: x.mobileUsabilityResult?.verdict, rich: x.richResultsResult?.verdict, issues: (x.richResultsResult?.detectedItems || []).map((d) => [d.richResultType, (d.items || []).flatMap((y) => (y.issues || []).map((z) => `${z.severity}:${z.issueMessage}`)).slice(0, 4)]) }; };
const urls = [...new Set([...['/', '/ru/', '/pl/', '/pt-br/', '/uk/', '/extension/', '/extension/compare/', '/extension/how-it-works/', '/guides/', '/guides/youtube/', '/guides/x/', '/guides/reddit/', '/guides/tiktok/', '/calendar/', '/upcoming/', '/movies/', '/tv/', '/games/', '/anime/', '/about/', '/methodology/'], ...keep])].map((p) => B + p);
await safe('inspect_new', () => pool(urls, 4, insp(NEW)));
await safe('inspect_old', () => pool(oldFiles.map((f) => OLD + f), 3, insp(OLD)));
await safe('inspect_moved', () => pool(oldFiles.map((f) => `${B}/${f}`), 3, insp(NEW)));
// 3. магазин
const it = `https://chromewebstore.googleapis.com/v2/publishers/${process.env.CWS_PUBLISHER_ID}/items/aloilpojkoblacapdlknacjiljgjibng`;
await safe('cws_status', () => gget(`${it}:fetchStatus`, tk));
const cm = async (dim, from) => { const q = new URLSearchParams(); for (const [k, v] of Object.entries(from)) q.append(`timeSpec.firstDate.${k}`, v); for (const m of ['users-7d', 'installs', 'uninstalls', 'impressions', 'page-views']) q.append('metrics', m); if (dim) q.append('dimensions', dim); q.append('pageSize', '1000'); const o = []; let pt = ''; do { if (pt) q.set('pageToken', pt); const r = await gget(`${it}:queryMetrics?${q}`, tk); for (const x of r.metricRows || []) o.push([`${x.date.year}-${String(x.date.month).padStart(2, '0')}-${String(x.date.day).padStart(2, '0')}`, ...(x.dimensionValues || []).map((d) => typeof d === 'string' ? d : JSON.stringify(d)), Object.fromEntries((x.metricValues || []).map((m) => [m.metric, +(m.value || 0)]))]); pt = r.nextPageToken || ''; } while (pt && o.length < 20000); return o; };
await safe('cws_days', () => cm('', { year: 2026, month: 11, day: 1 }));
for (const d of ['country', 'language', 'utm-source', 'utm-campaign', 'install-source', 'os', 'app-version']) await safe(`cws_${d}`, () => cm(d, { year: 2026, month: 11, day: 25 }));
const key = crypto.randomBytes(32), iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv); const z = await import('node:zlib'); const data = Buffer.concat([c.update(z.gzipSync(JSON.stringify(R))), c.final()]);
fs.writeFileSync('out-doctor.enc', JSON.stringify({ k: crypto.publicEncrypt({ key: PUB, oaepHash: 'sha256' }, key).toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), d: data.toString('base64') })); console.log('готово');
