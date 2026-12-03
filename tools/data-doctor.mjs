#!/usr/bin/env node
// Доктор данных (03.12.2026, Антон: «чтобы не возвращались через неделю — ахуенно сделай»).
// Раз в неделю (и вручную) проходит по всем тайтлам. Что можно починить без человека — чинит сам и коммитит
// («Доктор данных (сам): …»). Что нельзя — одно сообщение Антону ПО-РУССКИ, у каждого пункта свои кнопки.
//
// Чинит сам:
//   1. «идёт / закончился / ещё не вышел» у сериалов и аниме — из расписания серий (data/episodes.json), AniList, TVmaze.
//      «Закончился» ставит только если нет свежих и будущих фактов (франшиза: новый фильм = не закончился).
//   2. Правдивость фактов (tools/lib/fact-sanity.mjs) по всему сайту + пересчёт прогноза (tools/lib/threat.mjs).
//   3. Новые места без перевода — названия на uk/ru/pl/pt-BR из Wikidata (data/places-auto.json), только страны/города/фестивали.
//   4. «Списки проверены человеком» у тайтлов, которые Антон одобрил кнопкой ✅ (память new-titles-memory.json).
// Спрашивает Антона (кнопки, ответ запоминается — второй раз не спросит):
//   • сомнительный факт («другая платформа» без платформы, фильм у сериала, год факта спорит с прогнозом) → ❌ убрать / ✅ оставить;
//   • статус тайтла, который не нашёлся ни в одном источнике → ▶️ идёт / ⏹ закончился / 🔜 ещё не вышел / 🤷 не знаю.
// Запуск: node tools/data-doctor.mjs [--write] [--send] [--offline]
//   без --write ничего не пишет (проба); --send шлёт сообщение; --offline без сети (тесты).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { tidy, tidyAll } from './lib/fact-sanity.mjs';
import { threat } from './lib/threat.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const TDIR = path.join(ROOT, 'data', 'titles');
const TODAY = new Date().toISOString().slice(0, 10);
const A = process.argv.slice(2);
const WRITE = A.includes('--write'), SEND = A.includes('--send'), OFFLINE = A.includes('--offline');
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const days = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
const readJson = (p, d) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return d; } };
const normName = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export const RU_T = { world_premiere: 'мировая премьера', review_embargo: 'выход рецензий', social_embargo: 'первые реакции', early_screening: 'ранний показ',
  release_country: 'выход', platform_later: 'выход на другой платформе', leak: 'утечка', merch_leak: 'утечка через мерч' };
const MON = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
export const ruDate = (iso) => (DAY.test(iso || '') ? `${+iso.slice(8)} ${MON[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}` : 'без даты');
export const factKey = (slug, f) => `${slug}|${f.type}|${f.date || ''}|${normName(f.place)}`;   // как в памяти разведки (intel-blocklist)
export const itemId = (sig) => crypto.createHash('sha1').update(sig).digest('hex').slice(0, 10);

// ---------- 1. статус «идёт / закончился»
export function stateFromEpisodes(e) {
  if (!e?.status) return null;
  const s = String(e.status).toUpperCase();
  return { RELEASING: 'ongoing', HIATUS: 'ongoing', NOT_YET_RELEASED: 'upcoming', FINISHED: 'ended', CANCELLED: 'ended',
    RUNNING: 'ongoing', 'TO BE DETERMINED': 'ongoing', 'IN DEVELOPMENT': 'upcoming', ENDED: 'ended' }[s] || null;
}
// «закончился» — только если у тайтла нет свежих (90 дней) и будущих фактов: у франшизы новый фильм/сезон = не закончился
export function guardEnded(t, state) {
  if (state !== 'ended') return state;
  const f = t.intel?.facts || [];
  const recent = f.some((x) => DAY.test(x.date || '') && x.date >= new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10));
  return recent || (t.release?.date && t.release.date >= TODAY) ? 'ongoing' : 'ended';
}
const searchName = (t) => String(t.names?.en || t.slug).replace(/\s*\([^)]*\)\s*/g, ' ').trim();   // «Harry Potter (HBO series)» → «Harry Potter»
async function getJson(url, opt = {}) {
  const r = await fetch(url, { ...opt, signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'mutespoilers-doctor/1.0 (+https://mutespoilers.com)', ...(opt.headers || {}) } });
  if (!r.ok) throw new Error(`${r.status}`);
  return r.json();
}
// AniList: среди совпадений по названию берём «самое живое»: идёт > выйдет > закончился (франшиза — по свежей части)
// совпадение по словам: все значимые слова нашего названия есть в названии на AniList («JoJo: Steel Ball Run» ⊂ «JoJo's Bizarre Adventure: Steel Ball Run»)
export const sameTitle = (ours, theirs) => {
  const w = normName(ours).split(' ').filter((x) => x.length >= 3 && !['the', 'and', 'season', 'part'].includes(x));
  const T = new Set(normName(theirs).split(' '));
  return w.length > 0 && w.every((x) => T.has(x));
};
async function stateFromAniList(t) {
  const q = 'query($s:String){Page(perPage:15){media(search:$s,type:ANIME,sort:SEARCH_MATCH){status title{romaji english}}}}';
  const j = await getJson('https://graphql.anilist.co', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: q, variables: { s: searchName(t) } }) });
  const hits = (j.data?.Page?.media || []).filter((m) => [m.title?.english, m.title?.romaji].some((x) => sameTitle(searchName(t), x)));
  if (!hits.length) return { state: 'upcoming', franchise: false, none: true };   // аниме с таким названием ещё нет на AniList — значит не вышло (Boruto: Two Blue Vortex — пока только манга)
  const st = hits.map((m) => stateFromEpisodes(m));
  const state = st.includes('ongoing') ? 'ongoing' : st.includes('upcoming') ? 'upcoming' : st.every((x) => x === 'ended') ? 'ended' : null;
  return state ? { state, franchise: st.includes('ended') && state !== 'ended' } : null;
}
async function stateFromTvmaze(t) {
  const j = await getJson(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(searchName(t))}`);
  const want = normName(searchName(t)).replace(/\b(the|series|tv|hbo|netflix)\b/g, '').trim();
  const hit = (j || []).map((x) => x.show).find((s) => { const n = normName(s?.name).replace(/\b(the)\b/g, '').trim(); return n && (want.startsWith(n) || n.startsWith(want)); });
  return hit ? stateFromEpisodes({ status: hit.status }) : null;
}

// ---------- 3. перевод новых мест из Wikidata
const PLACE_KIND = /\b(country|sovereign state|city|capital|state of|province|region|island|territory|metropolis|borough|town|festival|prefecture|county)\b/i;
async function placeLabels(name) {
  const s = await getJson(`https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(name)}&language=en&type=item&limit=3&format=json`);
  const hit = (s.search || []).find((x) => normName(x.label) === normName(name) && PLACE_KIND.test(x.description || ''));
  if (!hit) return null;
  const e = await getJson(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${hit.id}&props=labels&languages=uk|ru|pl|pt-br|pt&format=json`);
  const L = e.entities?.[hit.id]?.labels || {};
  const out = { uk: L.uk?.value, ru: L.ru?.value, pl: L.pl?.value, 'pt-BR': (L['pt-br'] || L.pt)?.value, wd: hit.id };
  return out.uk && out.ru && out.pl && out['pt-BR'] ? out : null;
}

// ---------- пункты для Антона
export function factItems(titles, keep) {
  const items = [];
  for (const t of titles) {
    for (const f of t.intel?.facts || []) {
      const reasons = [...tidy(t, f).hold];
      if (!reasons.length) continue;
      const key = factKey(t.slug, f), sig = `fact|${key}`;
      if (keep[sig]) continue;
      items.push({ id: itemId(sig), sig, kind: 'fact', slug: t.slug, name: t.names?.en || t.slug, key, fact: { type: f.type, date: f.date || '', place: f.place || '', note: f.note || '' }, reasons });
    }
  }
  return items;
}
export function runItem(t, keep) {
  const sig = `run|${t.slug}`;
  const k = keep[sig];
  if (k && (k.decision !== 'unknown' || days(TODAY, k.date) < 28)) return null;   // «не знаю» — спросим снова через 4 недели
  return { id: itemId(sig), sig, kind: 'run', slug: t.slug, name: t.names?.en || t.slug, media: t.media };
}
const MEDIA_RU = { anime: 'аниме', tv: 'сериал', movies: 'фильм', games: 'игра' };
export function render(items, ru = {}) {
  // 03.12, Антон: «либо запутанно, либо не ясно». Каждый вопрос: что стоит на сайте → почему сомневаюсь → что будет по кнопке.
  const n0 = items.length, plural = n0 % 10 >= 2 && n0 % 10 <= 4 && (n0 % 100 < 12 || n0 % 100 > 14) ? 'вопроса' : 'вопросов';
  const lines = [`🩺 Доктор данных: ${n0 === 1 ? 'один вопрос' : `${n0} ${plural}`} к тебе`, ''];
  const kb = [];
  items.forEach((it, i) => {
    const n = i + 1;
    if (it.kind === 'fact') {
      const f = it.fact;
      const place = f.place ? (ru.place?.[f.place] || f.place) : '';
      lines.push(`${n}) ${it.name}`);
      lines.push(`На сайте: «${RU_T[f.type] || f.type}${place ? ` — ${place}` : ''}${f.date ? `, ${ruDate(f.date)}` : ''}».`);
      lines.push(`Сомневаюсь: ${it.reasons.map((r) => (f.place && ru.place?.[f.place] ? r.split(f.place).join(ru.place[f.place]) : r)).join('; ')}.`);
      if (f.note) lines.push(`Откуда: новость «${String(ru.note?.[f.note] || f.note).replace(/[.!]+$/, '')}»${ru.note?.[f.note] ? '' : ' (не смог перевести)'}.`);
      lines.push('Убрать эту строку с сайта?');
      kb.push([{ text: `${n}) Убрать`, callback_data: `dx:${it.id}` }, { text: `${n}) Оставить`, callback_data: `dk:${it.id}` }]);
    } else {
      lines.push(`${n}) ${it.name} (${MEDIA_RU[it.media] || it.media})`);
      lines.push('Не нашёл ни в одном источнике, выходит он сейчас или нет. Если не знаешь — жми 🤷, поищу сам ещё раз через месяц.');
      kb.push([{ text: `${n}) Идёт`, callback_data: `ds:${it.id}:o` }, { text: 'Закончился', callback_data: `ds:${it.id}:e` },
        { text: 'Ещё не вышел', callback_data: `ds:${it.id}:u` }, { text: '🤷', callback_data: `ds:${it.id}:q` }]);
    }
    lines.push('');
  });
  lines.push('«Убрать» — строка уйдёт с сайта, робот её больше не принесёт. «Оставить» — больше не спрошу.');
  return { text: lines.join('\n').trim(), buttons: kb };
}

// ---------- запуск
async function main() {
  const files = fs.readdirSync(TDIR).filter((f) => f.endsWith('.json')).sort();
  const titles = files.map((f) => ({ f, t: readJson(path.join(TDIR, f), null) })).filter((x) => x.t);
  const EP = readJson(path.join(ROOT, 'data', 'episodes.json'), {}).titles || {};
  const MEM = readJson(path.join(ROOT, 'data', 'doctor-memory.json'), {});
  MEM.keep ||= {}; MEM.items ||= {};
  const ACC = readJson(path.join(ROOT, 'data', 'new-titles-memory.json'), {}).accepted || {};
  const log = [], ask = [];
  const touched = new Set();

  for (const x of titles) {
    const t = x.t;
    // 1. статус
    if (['anime', 'tv'].includes(t.media) && !t.run?.state) {
      let st = stateFromEpisodes(EP[t.slug]), src = st ? (EP[t.slug].src || 'episodes') : null, fr = false;
      if (!st && DAY.test(t.release?.date || '') && t.release.date > TODAY) { st = 'upcoming'; src = 'дата выхода на сайте'; }   // дата выхода в будущем — значит ещё не вышел
      if (!st && !OFFLINE) {
        try {
          if (t.media === 'anime') { const r = await stateFromAniList(t); st = r?.state || null; fr = Boolean(r?.franchise); src = st ? (r.none ? 'на AniList такого аниме ещё нет' : 'anilist') : null; }
          else { st = await stateFromTvmaze(t); src = st ? 'tvmaze' : null; }
        }
        catch (e) { log.push(`· ${t.names?.en}: ${t.media === 'anime' ? 'AniList' : 'TVmaze'} не ответил (${e.message}) — попробую в следующий раз`); }
      }
      if (st) {
        const g = guardEnded(t, st);
        t.run = { state: g, ended: null, source: src, checked: TODAY };
        touched.add(x.f);
        log.push(`✓ ${t.names?.en}: статус «${{ ongoing: 'идёт', ended: 'закончился', upcoming: fr ? 'новая часть ещё не вышла' : 'ещё не вышел' }[g]}» (${src}${g !== st ? ', «закончился» не ставлю: есть свежие факты' : ''})`);
      } else if (!OFFLINE) { const it = runItem(t, MEM.keep); if (it) ask.push(it); }
    }
    // 4. «списки проверены человеком» — Антон одобрил тайтл кнопкой
    if (!t.spoiler_safe_verified && (ACC[t.wikidata] || ACC[`anilist:${t.anilist}`])) {
      t.spoiler_safe_verified = true; t.spoiler_safe_verified_by = `Антон, кнопка ✅ (${ACC[t.wikidata] || ACC[`anilist:${t.anilist}`]})`;
      touched.add(x.f); log.push(`✓ ${t.names?.en}: списки отмечены проверенными (ты одобрил тайтл кнопкой)`);
    }
    // 2. правдивость фактов
    if (t.intel?.facts?.length) {
      const r = tidyAll(t, t.intel.facts);
      // год факта спорит с прогнозом больше чем на 300 дней — дате не верим, стираем (03.12: Антону такие вопросы непонятны, решаем сами)
      const fo = t.intel.threat?.first_out;
      if (fo) r.facts = r.facts.map((f) => {
        if (['world_premiere', 'release_country'].includes(f.type) && DAY.test(f.date || '') && Math.abs(days(f.date, fo)) > 300) {
          r.log.push({ f, what: 'дата стёрта', why: `год спорит с прогнозом (первый выход ${ruDate(fo)})` });
          return { ...f, date: '' };
        }
        return f;
      });
      if (r.log.length) {
        t.intel = { ...t.intel, facts: r.facts, threat: t.intel.threat ? threat(t, r.facts, t.intel.threat) : t.intel.threat };
        touched.add(x.f);
        for (const y of r.log) log.push(`✓ ${t.names?.en}: ${y.what} — ${RU_T[y.f.type] || y.f.type} ${ruDate(y.f.date)} (${y.why})`);
      }
    }
  }
  // 3. места
  const PL = readJson(path.join(ROOT, 'data', 'places.json'), { places: {}, brands: [], global: [] });
  const AUTO_F = path.join(ROOT, 'data', 'places-auto.json');
  const AUTO = readJson(AUTO_F, { _note: 'Переводы мест, найденные доктором данных в Wikidata (tools/data-doctor.mjs). site/places.py читает вместе с places.json.', places: {} });
  const known = (p) => PL.places[p] || AUTO.places[p] || PL.brands.includes(p) || PL.global.includes(p);
  const unknownPlaces = [...new Set(titles.flatMap((x) => (x.t.intel?.facts || []).map((f) => String(f.place || '').trim())).filter((p) => p && !/\.[a-z]{2,6}(\/|$)/i.test(p) && !known(p)))];
  let placesAdded = 0;
  for (const p of unknownPlaces) {
    if (OFFLINE) break;
    try { const l = await placeLabels(p); if (l) { AUTO.places[p] = l; placesAdded++; log.push(`✓ место «${p}»: ${l.uk} / ${l.ru} / ${l.pl} / ${l['pt-BR']} (Wikidata ${l.wd})`); } else log.push(`· место «${p}»: в Wikidata не нашёл страну/город с таким названием — на uk/ru/pl/pt-BR оно не показывается`); }
    catch (e) { log.push(`· место «${p}»: Wikidata не ответила (${e.message})`); }
  }
  // пункты по фактам — после правок
  ask.unshift(...factItems(titles.map((x) => x.t), MEM.keep));
  // уже спрошено за последние 6 дней и ещё без ответа — кнопки висят в прошлом сообщении, второй раз не шлём
  const pending = (it) => MEM.items[it.id]?.asked && days(TODAY, MEM.items[it.id].asked) < 6;
  const items = ask.filter((it) => !pending(it)).slice(0, 10);   // одно сообщение, не простыня (до 10 пунктов); остальное — на следующей неделе
  for (const it of items) MEM.items[it.id] = { ...it, asked: TODAY };

  if (WRITE) {
    for (const x of titles) if (touched.has(x.f)) fs.writeFileSync(path.join(TDIR, x.f), JSON.stringify(x.t, null, 2) + '\n');
    if (placesAdded) fs.writeFileSync(AUTO_F, JSON.stringify(AUTO, null, 1) + '\n');
    fs.writeFileSync(path.join(ROOT, 'data', 'doctor-memory.json'), JSON.stringify(MEM, null, 1) + '\n');
  }
  // перевод заметок для Антона (по-русски); без ИИ — оригинал с пометкой
  const ru = { note: {}, place: {} };
  for (const it of items) if (it.kind === 'fact' && it.fact.place) ru.place[it.fact.place] = PL.global.includes(it.fact.place) ? 'весь мир' : PL.places[it.fact.place]?.ru || AUTO.places[it.fact.place]?.ru || it.fact.place;
  const notes = [...new Set(items.filter((i) => i.kind === 'fact' && i.fact.note).map((i) => i.fact.note))];
  if (notes.length && !OFFLINE && process.env.GEMINI_API_KEY) {
    try {
      const { gemini } = await import('./lib/spoiler-guard.mjs');
      const r = JSON.parse(await gemini('Translate each English news note into natural Russian. Keep titles, names of platforms and countries recognisable. Return JSON {"items":[{"i":number,"ru":string}]}.',
        JSON.stringify(notes.map((n, i) => ({ i, text: n })))));
      for (const x of r.items || []) if (notes[x.i] && /[а-яё]/i.test(x.ru || '')) ru.note[notes[x.i]] = x.ru;
    } catch (e) { log.push(`· перевод заметок не удался (${e.message}) — пришлю как есть`); }
  }
  // одно сообщение Антону: что починил сам (коротко) + вопросы с кнопками; если нечего — не пишем
  const fixed = log.filter((l) => l.startsWith('✓'));
  let msg = items.length ? render(items, ru) : null;
  if (fixed.length) {
    const head = [`🩺 Доктор данных: починил сам ${fixed.length}`, ...fixed.slice(0, 10).map((l) => l.replace(/^✓ /, '• ')), ...(fixed.length > 10 ? [`• и ещё ${fixed.length - 10}`] : []), ''];
    msg = msg ? { text: head.join('\n') + '\n' + msg.text.replace(/^🩺 Доктор данных: /, 'И ещё '), buttons: msg.buttons } : { text: head.join('\n').trim(), buttons: [] };
  }
  const md = [`# Доктор данных ${TODAY}${WRITE ? '' : ' (проба)'}`, '', '## Починил сам', ...(log.length ? log : ['ничего']), '', '## Спрашиваю Антона', msg ? msg.text : 'ничего'].join('\n');
  fs.mkdirSync(path.join(ROOT, 'out'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'out', 'doctor.md'), md + '\n');
  fs.writeFileSync(path.join(ROOT, 'out', 'doctor-changed.txt'), [...touched].join('\n') + (placesAdded ? '\nplaces-auto.json' : ''));
  console.log(md);
  fs.writeFileSync(path.join(ROOT, 'out', 'doctor-msg.json'), JSON.stringify(msg || null) + '\n');   // workflow отправит после проверки сайта
  if (SEND && msg) {
    const { send } = await import('./tg.mjs');
    await send(msg.text, msg.buttons);
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname) await main();
