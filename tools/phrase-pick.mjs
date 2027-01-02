// Проверка списков слов на живых заголовках (02.01.2027). Берёт выборку tools/phrase-sample.mjs и списки tools/phrase-lists.json,
// считает, сколько настоящих заголовков про тайтл ловит каждая фраза, и пишет только числа в data/tested/<язык>.json.
//   node tools/phrase-pick.mjs --sample <выборка.json> [--sample2 <вторая>] --ext <папка расширения> [--lang en] [--only slug] [--v] [--apply]
// --apply переносит фразы в data/titles/<slug>.json (words.<язык>: basic = фразы проверки, wide = широкое слово, aka = другие написания).
// «Про тайтл» решает настоящий судья расширения (src/lib/words.js) или название в заголовке, описании, тегах;
// у названий из обычных слов нужен ещё признак ctx. Фраза засчитана, если стоит в заголовке слово в слово
// (регистр, вид апострофа, дефис и двоеточие внутри названия не важны; «frieren's» и «frieren» это разные фразы).
// Черта, скобки, кавычки, « - » делят заголовок на части: «INK | Official Trailer» это НЕ фраза «ink official».
import fs from 'node:fs';
import path from 'node:path';
const A = process.argv.slice(2); const opt = (k, d) => { const i = A.indexOf(k); return i >= 0 ? A[i + 1] : d; };
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const LANG = opt('--lang', 'en'), ONLY = opt('--only', ''), V = A.includes('--v');
await import(path.resolve(opt('--ext', path.join(ROOT, 'ext/shield')), 'src', 'lib', 'words.js')); const SS = globalThis.SS;
const load = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const S = load(opt('--sample')); const S2 = opt('--sample2') ? load(opt('--sample2')) : null;
const LISTS = load(path.join(ROOT, 'tools', 'phrase-lists.json'))[LANG]; const VOCAB = load(path.join(ROOT, 'data', 'vocab.json')).vocab[LANG];
const flat = (s) => String(s).toLowerCase().replace(/[’‘`´]/g, "'");
const CUT = /\s[-–/]+\s|[|•·()\[\]{}!?…;,"“”«»„—【】「」『』｜：～]+|\.(?=\s)(?!\s*\d)/gu;
export const norm = (s) => ' ' + flat(s).replace(CUT, ' ¦ ').replace(/[^\p{L}\p{M}\p{N}'¦]+/gu, ' ').replace(/(^| )'+|'+(?= |$)/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
// как люди пишут фразу на самом деле: «avengers: doomsday» 30, «avengers doomsday» 16
const spellings = (phrase, raw) => {
  const w = norm(phrase).trim().split(' '); if (w.length < 2) return [];
  const rx = new RegExp(`(?<![\\p{L}\\p{N}'])${w.join("(?:[:.]? |-)")}(?![\\p{L}\\p{N}'])`, 'iu'); const c = new Map();
  for (const t of raw) { const m = flat(t).replace(/\s+/g, ' ').match(rx); if (m) c.set(m[0], (c.get(m[0]) || 0) + 1); }
  return [...c].sort((a, b) => b[1] - a[1]);
};
const has = (phrase, t) => t.includes(norm(phrase)); const hits = (P, T) => T.filter((t) => P.some((p) => has(p, t))).length;
const control = S.control.map((x) => norm(x.title));
const F = path.join(ROOT, 'data', 'tested', `${LANG}.json`); const old = fs.existsSync(F) ? load(F) : { titles: {} };
const out = { _note: 'Числа проверки списков слов на живых заголовках YouTube. Пишет tools/phrase-pick.mjs, руками не править.', checked: S.checked.slice(0, 10), days: S.days, control: control.length, titles: { ...old.titles } };
let sum = { n: 0, caught: 0, old: 0, zero: 0, k: 0 };
for (const [slug, L] of Object.entries(LISTS)) {
  if (ONLY && slug !== ONLY) continue;
  const v = S.titles[slug]; if (!v) continue;
  const t = load(path.join(ROOT, 'data', 'titles', `${slug}.json`)); const preset = SS.preset(t.id); const name = String(t.names[LANG] || t.names.en).replace(/\s*\([^)]*\)\s*$/, '');
  const items = [...new Map([...v.items, ...(S2?.titles[slug]?.items || [])].map((x) => [x.id, x])).values()];
  const about = items.filter((x) => {
    const full = `${x.title} ${x.desc} ${x.tags} ${x.channel}`, f = norm(full);
    if (L.ctx && !L.ctx.some((c) => f.includes(norm(c).trim()))) return false;
    return has(name, f) || L.p.some((p) => has(p, f)) || (L.ctx && L.wide && has(L.wide, f)) || !!(preset && SS.isAbout(SS.normalize(full), preset));
  });
  const raw = [...new Map(about.map((x) => [norm(x.title), x.title])).entries()]; const T = raw.map((x) => x[0]);      // одинаковые заголовки считаем один раз
  const rows = L.p.map((p) => [p, hits([p], T)]).sort((a, b) => b[1] - a[1]); const P = rows.filter((r) => r[1]).map((r) => r[0]);
  const forms = [name, ...L.p.filter((p) => !/'s$/.test(p)).slice(0, 2)]; const combos = [...new Set(forms.map((f) => norm(f).trim()))].flatMap((f) => VOCAB.map((w) => `${f} ${w}`));
  const caught = hits(P, T); const miss = raw.filter(([n]) => !P.some((p) => has(p, n)));
  const foreign = miss.filter(([, x]) => LANG === 'ru' ? !/[а-яё]{3,}/i.test(x.replace(/#\S+/g, ' ')) : !/[a-z]{3,}/i.test(x.replace(/#\S+/g, ' ').replace(/\b(official|trailer|teaser|pv|op|ed|netflix|hbo|tv)\b/gi, ' '))).length; const withWide = L.wide ? miss.filter(([n]) => has(L.wide, n)).length : 0;
  const r = { q: v.q, n: T.length, caught, phrases: rows.filter((x) => x[1]), combos: { n: combos.length, hit: hits(combos, T) }, foreign: L.wide ? 0 : foreign };
  const say = (rx) => raw.filter(([, x]) => rx.test(x)).length;      // что это за ролики и предупреждают ли они (сами заголовки не храним)
  r.says = LANG === 'ru' ? { spoiler: say(/спойлер|spoiler/i), tell: say(/концовк|финал|объясн|разбор|обзор|пересказ|теори|итоги|смысл|ending|explained|recap|review|theory/i), num: say(/\d+\s*(?:-?(?:я|ая|й|ый))?\s*(?:сери|эпизод|глав)|(?:сери[яию]|эпизод|глав[аеу])\s*№?\s*\d+|\bs\d{1,2}\s?e\d{1,3}\b/i), trailer: say(/трейлер|тизер|trailer|teaser/i) } : { spoiler: say(/spoiler/i), tell: say(/\b(ending|endings|explained|recaps?|breakdown|summary|review|reviewed|theory|theories)\b/i), num: say(/\b(?:episodes?|eps?|chapters?|ch)\.?\s?#?\d+|\bs\d{1,2}\s?[:.]?\s?e\d{1,3}\b/i), trailer: say(/\b(trailer|teaser|pv)\b/i) };
  if (S2?.titles[slug]) r.q2 = S2.titles[slug].q;
  const zero = rows.filter((x) => !x[1]).map((x) => x[0]); if (zero.length) r.also = zero;       // формы, которых в выборке не было: только в копию строкой
  if (L.wide) r.wide = { p: L.wide, n: hits([L.wide], T), all: hits([...P, L.wide], T), why: L.why };
  const ctl = hits(P, control); if (ctl) r.ctl = ctl;
  const sp = P.map((p) => spellings(p, raw.map((x) => x[1]))).filter((x) => x.length > 1 && x[1][1] >= 3).sort((a, b) => b[1][1] - a[1][1])[0]; if (sp) r.spell = sp.slice(0, 2);
  if (A.includes('--apply')) {
    const f = path.join(ROOT, 'data', 'titles', `${slug}.json`), src = fs.readFileSync(f, 'utf8'), ind = /^\{\n( +)/.exec(src)?.[1].length || 2, w = t.words[LANG], key = (x) => norm(x).trim();
    const main = r.phrases.map((x) => x[0]), wide = r.wide ? [r.wide.p] : [], had = new Set([...main, ...wide].map(key)), aka = [];
    for (const x of [...(r.also || []), ...(w.basic || []), ...(w.aka || [])]) if (!had.has(key(x)) && !VOCAB.some((v) => x.toLowerCase().endsWith(` ${v}`))) { aka.push(x); had.add(key(x)); }
    const { basic, wide: _w, aka: _a, balanced = [], ...rest } = w;
    const next = { basic: main, ...(wide.length ? { wide } : {}), ...(aka.length ? { aka } : {}), balanced: balanced.filter((x) => !had.has(key(x))), ...rest };
    if (JSON.stringify(next) !== JSON.stringify(w)) { t.words[LANG] = next; t.modified = new Date().toISOString().slice(0, 10); fs.writeFileSync(f, JSON.stringify(t, null, ind) + (src.endsWith('\n') ? '\n' : '')); }
  }
  out.titles[slug] = { checked: S.checked.slice(0, 10), ...r };
  sum.n += r.n; sum.caught += L.wide ? r.wide.all : caught; sum.old += r.combos.hit; sum.k++; if (!r.combos.hit) sum.zero++;
  if (V) console.log(`${slug.slice(0, 34).padEnd(34)} ${String(caught).padStart(2)}/${String(r.n).padStart(2)}${r.wide ? ` (с «${L.wide}» ${r.wide.all})` : ''} старых ${r.combos.hit} | ${rows.map((x) => `${x[0]} ${x[1]}`).join(', ')}${ctl ? ` | чужих ${ctl}` : ''}\n${' '.repeat(36)}мимо: ${miss.slice(0, 4).map((x) => x[1].slice(0, 64)).join(' ‖ ')}`);
}
fs.mkdirSync(path.dirname(F), { recursive: true });
const body = Object.entries(out.titles).sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n'); const { titles, ...head } = out;
fs.writeFileSync(F, JSON.stringify(head, null, 1).replace(/\n\}$/, `,\n "titles": {\n${body}\n }\n}\n`)); load(F);
console.log(`тайтлов ${sum.k}; заголовков ${sum.n}; новые списки ловят ${sum.caught} (${Math.round(sum.caught / sum.n * 100)}%), старые «название + ending» ${sum.old}; с нулём у старых ${sum.zero}`);
