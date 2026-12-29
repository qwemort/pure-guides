// Расписание серий для страниц тайтлов (Антон 01.12.2026): «серия 8 вышла сегодня, серия 9 через 5 дней».
// Берёт аниме из AniList и сериалы из TVmaze (оба без ключа), пишет data/episodes.json. Страницу из него собирает site/episodes.py.
// Только номера серий и время выхода. Названия серий, описания и актёры НЕ берём: они сами бывают спойлерами.
//   node tools/episodes.mjs [--dry] [--only slug,slug]
// Привязка тайтлов: data/episodes-map.json (руками можно править; робот её не переписывает).
// Правила честности: нет точного совпадения → тайтл пропущен и попал в out/episodes-report.txt; источник упал → старые данные
// остаются, но сайт скрывает клетку, если данным больше 3 дней.
import fs from 'node:fs'; import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, 'data', 'episodes.json');
const MAP = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'episodes-map.json'), 'utf8')).titles;
const args = process.argv.slice(2);
const DRY = args.includes('--dry');
const ONLY = (args.includes('--only') ? args[args.indexOf('--only') + 1] : '').split(',').filter(Boolean);
const NOW = Math.floor(Date.now() / 1000);
const UA = { 'User-Agent': 'pure-guides episodes (github.com/qwemort/pure-guides)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const report = [];

async function getJSON(url, init, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { ...init, headers: { ...UA, ...(init && init.headers) } });
      if (r.status === 404) return null;
      if (r.status === 429) { await sleep(8000 * (i + 1)); continue; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) { if (i === tries - 1) throw new Error(`${url.slice(0, 60)}: ${e.message}`); await sleep(1500 * (i + 1)); }
  }
}
const norm = (s) => String(s || '').toLowerCase().replace(/['’]/g, '').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const words = (s) => norm(s).split(' ').filter(Boolean);
// точное совпадение: все слова нашего названия есть в названии источника как отдельные слова, а лишних слов не больше 4
// (чтобы «Frieren» нашёл «Frieren Beyond Journey's End», но не «Frieren Fan Film Special 2 Remix Part»)
function matchScore(ours, theirs) {
  const a = norm(ours), b = norm(theirs);
  if (!a || !b) return 0;
  if (a === b) return 3;
  const wa = words(ours), wb = words(theirs);
  if (wa.every((w) => wb.includes(w)) && wb.length - wa.length <= 4) return 2;
  return 0;
}

// ---------- AniList
const AL = 'https://graphql.anilist.co';
const alq = async (query, variables) => {
  const j = await getJSON(AL, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query, variables }) });
  await sleep(750);   // лимит AniList 90 запросов в минуту
  if (!j || j.errors) throw new Error('AniList: ' + JSON.stringify((j && j.errors) || 'empty').slice(0, 120));
  return j.data;
};
const MEDIA = `id siteUrl status format episodes isAdult title{romaji english} synonyms startDate{year month day} nextAiringEpisode{episode airingAt}
  relations{edges{relationType node{id format status}}}`;
const FORMATS = ['TV', 'TV_SHORT', 'ONA', 'MOVIE'];

async function alMedia(id) { return (await alq(`query($id:Int){Media(id:$id,type:ANIME){${MEDIA}}}`, { id })).Media; }

// от первого сезона по связям «продолжение» до сезона, который идёт сейчас или скоро выйдет
async function alCurrent(baseId) {
  let m = await alMedia(baseId), seen = new Set([baseId]), cands = [m];
  for (let depth = 0; depth < 8; depth++) {
    const next = (m.relations.edges || []).filter((e) => e.relationType === 'SEQUEL' && FORMATS.includes(e.node.format) && !seen.has(e.node.id));
    if (!next.length) break;
    // если продолжений несколько, идём по тому, что ещё не вышло или идёт; иначе по первому
    const pick = next.find((e) => ['RELEASING', 'NOT_YET_RELEASED'].includes(e.node.status)) || next[0];
    seen.add(pick.node.id); m = await alMedia(pick.node.id); cands.push(m);
  }
  const rel = cands.find((x) => x.status === 'RELEASING');
  const nyr = cands.filter((x) => x.status === 'NOT_YET_RELEASED').sort((a, b) => dKey(a.startDate) - dKey(b.startDate))[0];
  return rel || nyr || null;
}
const dKey = (d) => (d && d.year ? d.year * 10000 + (d.month || 12) * 100 + (d.day || 28) : 99999999);

async function alSearch(name) {
  const d = await alq(`query($q:String){Page(perPage:15){media(search:$q,type:ANIME,sort:SEARCH_MATCH){${MEDIA}}}}`, { q: name });
  const list = d.Page.media.filter((x) => !x.isAdult && FORMATS.includes(x.format));
  const sc = (x) => Math.max(...[x.title.english, x.title.romaji, ...(x.synonyms || [])].filter(Boolean).map((t) => matchScore(name, t)));
  const ok = list.map((x) => ({ x, s: sc(x) })).filter((y) => y.s >= 2 && ['RELEASING', 'NOT_YET_RELEASED'].includes(y.x.status));
  if (!ok.length) return { none: true };
  ok.sort((a, b) => b.s - a.s || (a.x.status === 'RELEASING' ? -1 : 1) - (b.x.status === 'RELEASING' ? -1 : 1));
  // уверенно только если лучший один: если два разных сериала идут одновременно, не гадаем
  const best = ok[0];
  const rivals = ok.filter((y) => y.x.id !== best.x.id && y.s === best.s && y.x.status === best.x.status);
  return rivals.length ? { ambiguous: ok.map((y) => `${y.x.title.english || y.x.title.romaji} #${y.x.id}`) } : { media: best.x, score: best.s };
}

async function alEpisodes(m) {
  const sched = async (extra) => (await alq(`query($id:Int,$t:Int){Page(perPage:6){airingSchedules(mediaId:$id,${extra}){episode airingAt}}}`, { id: m.id, t: NOW })).Page.airingSchedules;
  const past = await sched('airingAt_lesser:$t,sort:TIME_DESC');
  const fut = await sched('airingAt_greater:$t,sort:TIME');
  const eps = new Map();
  for (const e of [...past, ...fut]) eps.set(e.episode, e.airingAt);
  if (m.nextAiringEpisode) eps.set(m.nextAiringEpisode.episode, m.nextAiringEpisode.airingAt);
  return { eps: [...eps.entries()].sort((a, b) => a[0] - b[0]).map(([n, at]) => [n, at]), total: m.episodes || null };
}

// ---------- TVmaze
async function tvSearch(name) {
  const j = await getJSON('https://api.tvmaze.com/search/shows?q=' + encodeURIComponent(name));
  await sleep(500);
  const ok = (j || []).map((x) => ({ s: x.show, sc: matchScore(name, x.show.name) })).filter((y) => y.sc === 3);
  if (ok.length !== 1) return ok.length ? { ambiguous: ok.map((y) => `${y.s.name} #${y.s.id}`) } : { none: true };
  return { id: ok[0].s.id };
}
async function tvEpisodes(id) {
  const show = await getJSON(`https://api.tvmaze.com/shows/${id}`); await sleep(500);
  const all = await getJSON(`https://api.tvmaze.com/shows/${id}/episodes`); await sleep(500);
  if (!show || !all) return null;
  const reg = all.filter((e) => e.type === 'regular' && e.airstamp && e.number != null);
  if (!reg.length) return { url: show.url, name: show.name, eps: [], total: null, status: show.status };
  // сезон: ближайший не оконченный, иначе последний вышедший
  const bySeason = new Map();
  for (const e of reg) { const a = bySeason.get(e.season) || []; a.push(e); bySeason.set(e.season, a); }
  const seasons = [...bySeason.keys()].sort((a, b) => a - b);
  const stamp = (e) => Math.floor(Date.parse(e.airstamp) / 1000);
  const open = seasons.find((s) => bySeason.get(s).some((e) => stamp(e) > NOW));
  const season = open != null ? open : seasons[seasons.length - 1];
  const list = bySeason.get(season).sort((a, b) => a.number - b.number);
  // если до первой серии нового сезона больше 120 дней, а предыдущий сезон закончился давно, серии не показываем
  return { url: show.url, name: show.name, season, eps: list.map((e) => [e.number, stamp(e)]), total: list.length, status: show.status };
}

// ---------- основной цикл
const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { titles: {} };
const titles = {};
const errors = [];
const files = fs.readdirSync(path.join(ROOT, 'data', 'titles')).filter((f) => f.endsWith('.json'));
let okN = 0, srcFail = { anilist: 0, tvmaze: 0 }, srcTry = { anilist: 0, tvmaze: 0 };
for (const f of files) {
  const t = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'titles', f), 'utf8'));
  if (!['anime', 'tv'].includes(t.media)) continue;
  if (ONLY.length && !ONLY.includes(t.slug)) { if (prev.titles[t.slug]) titles[t.slug] = prev.titles[t.slug]; continue; }
  const pin = MAP[t.slug] || {};
  const name = t.names.en;
  if (pin.skip) { report.push(`- ${t.slug}: пропущен по решению (${pin.skip})`); continue; }
  const src = t.media === 'anime' ? 'anilist' : 'tvmaze';
  srcTry[src]++;
  try {
    let entry = null;
    if (src === 'anilist') {
      let m = null, how = '';
      if (pin.anilist) { m = await alCurrent(pin.anilist); how = `закреплён #${pin.anilist}`; if (!m) report.push(`- ${t.slug}: от #${pin.anilist} нет идущего или будущего сезона`); }
      else {
        const r = await alSearch(name);
        if (r.media && r.score === 3) { m = r.media; how = 'поиск по названию, точное совпадение'; }
        else if (r.media) report.push(`- ${t.slug}: найден «${r.media.title.english || r.media.title.romaji}» #${r.media.id}, но название не равно нашему; НЕ показываю. Проверить и закрепить в data/episodes-map.json`);
        else if (r.ambiguous) report.push(`- ${t.slug}: несколько подходящих (${r.ambiguous.join('; ')}); НЕ показываю`);
        else report.push(`- ${t.slug}: ничего не идёт и не анонсировано`);
      }
      if (m) { const e = await alEpisodes(m); entry = { src, id: m.id, url: m.siteUrl, name: m.title.english || m.title.romaji, how, status: m.status, ...e }; }
    } else {
      let id = pin.tvmaze, how = id ? `закреплён #${id}` : '';
      if (!id) { const r = await tvSearch(name); if (r.id) { id = r.id; how = 'поиск по названию, точное совпадение'; } else report.push(`- ${t.slug}: ${r.ambiguous ? 'несколько подходящих (' + r.ambiguous.join('; ') + ')' : 'не найден'}; НЕ показываю`); }
      if (id) { const e = await tvEpisodes(id); if (e && pin.shift_h) e.eps = e.eps.map(([n, at]) => [n, at + pin.shift_h * 3600]); if (e) entry = { src, id, how, ...e }; else report.push(`- ${t.slug}: TVmaze #${id} не вернул серий`); }
    }
    if (entry) { entry.fetched = new Date().toISOString(); titles[t.slug] = entry; okN++; }
  } catch (e) { srcFail[src]++; errors.push(`${t.slug}: ${e.message}`); if (prev.titles[t.slug]) titles[t.slug] = prev.titles[t.slug]; }
}
console.log(`сопоставлено ${okN}; ошибки: ${errors.length}`);
for (const e of errors) console.log('  ошибка', e);
// источник целиком лёг (больше половины запросов): не затираем файл
if ((srcTry.anilist && srcFail.anilist > srcTry.anilist / 2) || (srcTry.tvmaze && srcFail.tvmaze > srcTry.tvmaze / 2)) {
  console.error('источник не отвечает, файл не меняю'); fs.mkdirSync(path.join(ROOT, 'out'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'out', 'episodes-report.txt'), 'Источник расписания не отвечает; данные не обновлены.\n' + errors.join('\n')); process.exit(0);
}
const out = { generated: new Date().toISOString(), titles };
fs.mkdirSync(path.join(ROOT, 'out'), { recursive: true });
const lines = Object.entries(titles).map(([s, e]) => `+ ${s}: ${e.name} (${e.src} #${e.id}, ${e.how}) серии: ${e.eps.map(([n, at]) => n + '@' + new Date(at * 1000).toISOString().slice(0, 16)).join(' ')}${e.total ? ' из ' + e.total : ''}`);
fs.writeFileSync(path.join(ROOT, 'out', 'episodes-report.txt'), `Привязано ${okN}\n${lines.join('\n')}\n\nНе показываем:\n${report.join('\n')}\n${errors.length ? '\nОшибки:\n' + errors.join('\n') : ''}\n`);
if (!DRY) fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
console.log(DRY ? 'пробный прогон, файл не записан' : 'записано ' + OUT);
