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
const tk = await googleToken(['https://www.googleapis.com/auth/chromewebstore.readonly', 'https://www.googleapis.com/auth/webmasters.readonly']);
let raw = process.env.GOOGLE_SA_JSON.trim(); R.sa = (raw.match(/"client_email"\s*:\s*"([^"]+)"/) || [])[1];
await safe('sites', () => gget('https://www.googleapis.com/webmasters/v3/sites', tk));
// 3. магазин
const it = `https://chromewebstore.googleapis.com/v2/publishers/${process.env.CWS_PUBLISHER_ID}/items/aloilpojkoblacapdlknacjiljgjibng`;
await safe('cws_status', () => gget(`${it}:fetchStatus`, tk));
const cm = async (dim, from, ms = ['users-7d', 'installs', 'uninstalls', 'impressions', 'page-views']) => { const q = new URLSearchParams(); for (const [k, v] of Object.entries(from)) q.append(`timeSpec.firstDate.${k}`, v); for (const m of ms) q.append('metrics', m); if (dim) q.append('dimensions', dim); q.append('pageSize', '1000'); const o = []; let pt = ''; do { if (pt) q.set('pageToken', pt); const r = await gget(`${it}:queryMetrics?${q}`, tk); for (const x of r.metricRows || []) o.push([`${x.date.year}-${String(x.date.month).padStart(2, '0')}-${String(x.date.day).padStart(2, '0')}`, ...(x.dimensionValues || []).map((d) => typeof d === 'string' ? d : JSON.stringify(d)), Object.fromEntries((x.metricValues || []).map((m) => [m.metric, +(m.value || 0)]))]); pt = r.nextPageToken || ''; } while (pt && o.length < 20000); return o; };
await safe('cws_days', () => cm('', { year: 2026, month: 11, day: 1 }));
const F = { year: 2026, month: 11, day: 10 };
for (const d of ['utm-source', 'utm-campaign', 'utm-medium']) await safe(`pv_${d}`, () => cm(d, F, ['impressions', 'page-views']));
for (const d of ['country', 'language', 'os', 'install-source', 'install-type', 'app-version']) { await safe(`in_${d}`, () => cm(d, F, ['installs', 'uninstalls'])); await safe(`us_${d}`, () => cm(d, { year: 2026, month: 12, day: 10 }, ['users-7d'])); }
const key = crypto.randomBytes(32), iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv); const z = await import('node:zlib'); const data = Buffer.concat([c.update(z.gzipSync(JSON.stringify(R))), c.final()]);
fs.writeFileSync('out-doctor.enc', JSON.stringify({ k: crypto.publicEncrypt({ key: PUB, oaepHash: 'sha256' }, key).toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), d: data.toString('base64') })); console.log('готово');
