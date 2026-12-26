// Ворота автомержа разведки (Антон 28.11.2026: «робот сам выкладывает, мне сводка в Telegram»).
// Сравнивает то, что робот title-intel записал в data/titles/*.json, с тем, что сейчас на сайте (git HEAD),
// и делит тайтлы на две кучи:
//   pass — все проверки пройдены, можно выкладывать без Антона;
//   hold — хоть одно сомнение: файл возвращается как был, новая версия уходит в Pull Request с кнопкой «замержить».
// Проверяется только НОВОЕ (новые и изменённые факты): то, что Антон уже одобрил раньше, не держит тайтл вечно.
//   node tools/intel-gate.mjs            разделить (пишет out/gate.json, out/held/, out/gate-summary.txt)
//   node tools/intel-gate.mjs --audit    проверить всё, что уже на сайте, ничего не меняя (отчёт в out/gate-audit.md)
//   node tools/intel-gate.mjs --no-ai    без ИИ-судьи (для проверки; тогда заметки об утечках всегда идут к Антону)
//   node tools/intel-gate.mjs --hold-all "причина"   всё к Антону (автомерж выключен переменной INTEL_AUTOMERGE=off)
//   node tools/intel-gate.mjs --demote "причина"     уже разделённое: то, что прошло, тоже к Антону (например, сайт не собрался)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { checkText, aiJudge, allowFor, hasDictionary, norm } from './lib/spoiler-guard.mjs';
import { sameFact, threatSig } from './lib/intel-same.mjs';
import { tidy, fakePrecision, judgeType } from './lib/fact-sanity.mjs';   // 03.12: правдивость фактов
import { gemini } from './lib/spoiler-guard.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const TDIR = path.join(ROOT, 'data', 'titles');
const OUT = path.join(ROOT, 'out');
const AUDIT = process.argv.includes('--audit');
const NO_AI = process.argv.includes('--no-ai') || !process.env.GEMINI_API_KEY;
const argOf = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] || 'без причины' : null; };
const HOLD_ALL = argOf('--hold-all');
const DEMOTE = argOf('--demote');
const MAX_TITLES = 20;   // больше — похоже на сбой робота, ничего не выкладываем сами
fs.mkdirSync(path.join(OUT, 'held'), { recursive: true });
const TODAY = new Date().toISOString().slice(0, 10);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const realDay = (x) => DAY.test(x || '') && !Number.isNaN(Date.parse(x + 'T00:00:00Z')) && new Date(x + 'T00:00:00Z').toISOString().slice(0, 10) === x;   // 2026-00-00 не дата
const days = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
const TYPES = ['world_premiere', 'review_embargo', 'social_embargo', 'early_screening', 'release_country', 'leak', 'merch_leak', 'platform_later'];
const VISIBLE_NOTE = new Set(['leak', 'merch_leak', 'platform_later']);         // эти заметки сайт показывает словами
const VISIBLE_PLACE = new Set(['world_premiere', 'early_screening', 'release_country', 'platform_later']);
const WD = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const RU_T = { world_premiere: 'мировая премьера', review_embargo: 'рецензии', social_embargo: 'первые реакции', early_screening: 'ранние показы',
  release_country: 'выход', leak: 'утечка', merch_leak: 'утечка через мерч/игрушки', platform_later: 'другая платформа' };
const RU_L = { quiet: 'Тихо', whispers: 'Шёпот', leaking: 'Утекает', everyone_knows: 'Все знают', archive: 'Архив' };
const MON = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const ru = (iso) => (realDay(iso) ? `${+iso.slice(8)} ${MON[+iso.slice(5, 7) - 1]}` : 'без даты');
const fid = (f) => `${f.type}|${f.date || ''}|${norm(f.place || '')}|${norm(f.note || '')}`;   // факт дословно
const fk = (f) => `${f.type}|${f.date || ''}|${norm(f.place || '')}`;

const git = (...a) => { try { return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; } };
const headJson = (rel) => { const s = git('show', `HEAD:${rel}`); try { return s ? JSON.parse(s) : null; } catch { return null; } };

// ---------- проверка одного тайтла: old (как на сайте) → nu (что принёс робот)
async function judgeTitle(old, nu) {
  const reasons = [];   // причины держать
  // 10.12 (Антон не понимает сводки «к Антону», кнопки без PR не работают): причина, которая касается одного нового
  // факта, помечает этот факт; если других причин нет, ворота выбрасывают такие факты и выкладывают остальное
  const bad = new Set();
  const factMsgs = new Set();
  const why = (f, msg) => { reasons.push(msg); bad.add(f); factMsgs.add(msg); };
  const notes = [];     // замечания, которые выкладку не держат
  const tokens = new Set();   // незнакомые имена (если Антон замержит — запомним как разрешённые)
  const t = nu;
  const allow = allowFor(t.slug);
  const rel = t.release?.date;

  // G0: робот меняет только поле intel
  if (old) {
    const strip = (x) => { const { intel, run, ...r } = x; return JSON.stringify(r); };   // run (завершён или нет) тоже пишет робот
    if (strip(old) !== strip(nu)) reasons.push('робот поменял не только прогноз (другие поля файла)');
  } else if (!AUDIT) reasons.push('новый файл тайтла — это не работа разведки');
  const intel = nu.intel || {};
  const facts = Array.isArray(intel.facts) ? intel.facts : [];
  const oldFacts = new Map(((old?.intel?.facts) || []).map((f) => [fk(f), f]));

  // что новое: факт с новым ключом, изменённой видимой заметкой или новыми источниками
  // 01.12: сравнение ПО СМЫСЛУ (tools/lib/intel-same.mjs): тот же факт другими словами — не новое
  const oldList = [...oldFacts.values()];
  const allOld = (old?.intel?.facts) || [];   // 26.12: у двух утечек без даты ключ одинаковый — сначала ищем дословно тот же факт, иначе старое каждый день выглядело новым
  const twin = (f) => allOld.find((o) => fk(o) === fk(f) && norm(o.note) === norm(f.note)) || oldFacts.get(fk(f)) || oldList.find((o) => sameFact(o, f));
  const hostsOf = (x) => new Set((x.sources || []).map((s) => s.host));
  const fresh = AUDIT ? facts : facts.filter((f) => {
    const o = twin(f);
    if (!o) return true;
    if (VISIBLE_NOTE.has(f.type) && norm(o.note) !== norm(f.note)) return true;   // заметку увидит посетитель — новая формулировка проверяется
    const oh = hostsOf(o);
    return oh.size < 2 && [...hostsOf(f)].some((h) => !oh.has(h));   // новый сайт важен, только пока факт не подтверждён двумя
  });

  // G1: устройство (только новое: старое Антон уже видел)
  for (const f of fresh) {
    if (!TYPES.includes(f.type)) why(f, `неизвестный тип факта «${f.type}»`);
    if (f.date && !realDay(f.date)) why(f, `не дата: «${f.date}» (${RU_T[f.type] || f.type})`);
    else if (f.date && days(f.date, TODAY) < -365) notes.push(`старая дата ${ru(f.date)} ${f.date.slice(0, 4)} (${RU_T[f.type]}) — на сайте не видна`);
    const hosts = new Set((f.sources || []).map((s) => s.host));
    if (!(f.sources || []).length) why(f, `факт без источника: ${RU_T[f.type] || f.type} ${ru(f.date)}`);
    for (const s of (f.sources || [])) {
      try { const h = new URL(s.url).hostname.replace(/^www\./, ''); if (h !== s.host) why(f, `источник не совпадает с адресом: ${s.host}`); } catch { why(f, 'адрес источника не читается'); }
    }
    { const ys = [...String(f.note || "").matchAll(/\b(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|spring|summer|fall|autumn|winter|q[1-4]|h[12]|early|late|mid|in|by|until|of)\.?,?\s+(20\d{2})\b/gi)].map((m) => m[1]); if (realDay(f.date) && ys.length && !ys.includes(f.date.slice(0, 4))) why(f, `дата ${ru(f.date)} ${f.date.slice(0, 4)} спорит с заметкой («${f.note}»)`); }
    if (f.status === 'confirmed' && hosts.size < 2) why(f, `«подтверждено», но источник один (${[...hosts].join(', ')}): ${RU_T[f.type]} ${ru(f.date)}`);
  }

  // G1б: правдивость (03.12, tools/lib/fact-sanity.mjs) — чужой продукт, выдуманная точность, место не того вида.
  // Робот это уже чинит сам; здесь страховка, если в файл попало мимо робота.
  for (const f of fresh) {
    const r = tidy(t, f);
    if (r.drop) why(f, `${RU_T[f.type] || f.type} ${ru(f.date)}: ${r.drop} («${String(f.note || '').slice(0, 80)}»)`);
    if (fakePrecision(f)) why(f, `${RU_T[f.type] || f.type} ${ru(f.date)}: ${fakePrecision(f)} («${String(f.note || '').slice(0, 80)}»)`);
    for (const h of r.hold) why(f, `${RU_T[f.type] || f.type} ${ru(f.date)}: ${h} («${String(f.note || '').slice(0, 80)}»)`);
  }

  // G2: тексты, которые увидит посетитель (только новое)
  const forAi = [];
  const aiFact = [];   // какому факту принадлежит строка forAi (у расписания недели — нет)
  for (const f of fresh) {
    const kind = (f.type === 'leak' || f.type === 'merch_leak') ? 'leak' : VISIBLE_NOTE.has(f.type) ? 'note' : 'hidden';
    const probs = [...checkText(f.note, t, kind, allow), ...(VISIBLE_PLACE.has(f.type) ? checkText(f.place, t, 'place', allow) : checkText(f.place, t, 'hidden', allow)),
      ...(f.sources || []).flatMap((s) => checkText(s.url, t, 'url', allow))];
    for (const p of probs) { why(f, `${RU_T[f.type] || f.type} ${ru(f.date)}: ${p.why}`); for (const x of (p.tokens || [])) tokens.add(x); }
    if (VISIBLE_NOTE.has(f.type) && f.note) { forAi.push(f.note); aiFact.push(f); }
    if (VISIBLE_PLACE.has(f.type) && f.place) { forAi.push(`(place) ${f.place}`); aiFact.push(f); }
  }
  const w = intel.weekly, ow = old?.intel?.weekly;
  if (w) {
    if (!WD.includes(w.official_day)) reasons.push('расписание недели: странный день выхода');
    for (const k of ['leak_day', 'scan_day']) if (w[k] && !WD.includes(w[k])) reasons.push(`расписание недели: странный ${k}`);
    if (w.break_until && (!DAY.test(w.break_until) || days(w.break_until, TODAY) < 0 || days(w.break_until, TODAY) > 400)) reasons.push(`перерыв до ${w.break_until} — странная дата`);
    if (!(w.sources || []).length) reasons.push('расписание недели без источника');
    if (ow?.official_day && ow.official_day !== w.official_day) reasons.push(`день выхода сменился: ${ow.official_day} → ${w.official_day} (проверь глазами)`);
    if (AUDIT || !ow || ow.platform !== w.platform) {
      for (const p of checkText(w.platform, t, 'platform', allow)) { reasons.push(`расписание недели: ${p.why}`); for (const x of (p.tokens || [])) tokens.add(x); }
      if (w.platform) { forAi.push(`(weekly platform) ${w.platform}`); aiFact.push(null); }
    }
    for (const s of (w.sources || [])) for (const p of checkText(s.url, t, 'url', allow)) reasons.push(`источник недели: ${p.why}`);
  }

  // G2б: сцена после титров — только числа; новое значение всегда видно Антону, первое — проходит
  const c = intel.credits, oc = old?.intel?.credits;
  if (c) {
    const okN = (x) => x === null || (Number.isInteger(x) && x >= 0 && x <= 4);
    if (!okN(c.mid) || !okN(c.post) || (c.mid === null && c.post === null)) reasons.push('сцена после титров: странные числа');
    if (!(c.sources || []).length) reasons.push('сцена после титров без источника');
    for (const s of (c.sources || [])) { try { if (new URL(s.url).hostname.replace(/^www\./, '') !== s.host) reasons.push('сцена после титров: источник не совпадает с адресом'); } catch { reasons.push('сцена после титров: адрес не читается'); } }
    const extra = Object.keys(c).filter((k) => !['mid', 'post', 'sources', 'status', 'checked'].includes(k));
    if (extra.length) reasons.push(`сцена после титров: лишние поля ${extra.join(', ')} (там бывает только число)`);
    if (oc && (oc.mid !== c.mid || oc.post !== c.post)) reasons.push(`сцена после титров изменилась: было ${oc.mid ?? '?'}/${oc.post ?? '?'}, стало ${c.mid ?? '?'}/${c.post ?? '?'}`);
  }

  // G3: здравый смысл
  if (realDay(rel)) for (const f of fresh) {
    if (!realDay(f.date)) continue;
    const d = days(f.date, rel);
    const lim = f.type === 'platform_later' ? 900 : 400;
    // 26.12: фильм или игра уже вышли — старый слух об утечке до выхода никому не нужен (и дату ИИ каждый раз пишет новую)
    if (old && (t.media === 'movies' || t.media === 'games') && days(TODAY, rel) > 0 && (f.type === 'leak' || f.type === 'merch_leak') && d < 0 && !twin(f)) why(f, `${RU_T[f.type]} ${ru(f.date)}: слух до выхода, а тайтл уже вышел`);
    if (d < -180 || d > lim) why(f, `${RU_T[f.type]} ${ru(f.date)} слишком далеко от релиза ${ru(rel)}`);
  }
  const oldN = (old?.intel?.facts || []).length;
  if (!AUDIT && oldN >= 3 && facts.length < Math.ceil(oldN / 2)) reasons.push(`фактов стало сильно меньше: было ${oldN}, стало ${facts.length}`);
  const th = intel.threat;
  if (th && (AUDIT || threatSig(th) !== threatSig(old?.intel?.threat))) {
    for (const k of ['whispers_from', 'leaking_from', 'everyone_knows_from', 'all_clear']) if (!DAY.test(th[k] || '')) reasons.push(`прогноз: нет даты ${k}`);
    if (DAY.test(rel || '') && DAY.test(th.leaking_from || '') && days(th.leaking_from, rel) < -45) reasons.push(`прогноз: «утекает» с ${ru(th.leaking_from)}, за ${-days(th.leaking_from, rel)} дн. до релиза — подозрительно рано`);
    if (!Object.keys(RU_L).includes(th.level)) reasons.push(`прогноз: странный уровень ${th.level}`);
  }

  // G4: ИИ-судья — только запрещает
  let ai = 'не нужен';
  const needAi = forAi.length > 0;
  const risky = fresh.some((f) => VISIBLE_NOTE.has(f.type) && f.note) || (w && (!ow || ow.platform !== w.platform));
  if (needAi && !reasons.length) {
    const r = NO_AI ? null : await aiJudge(t, forAi);
    if (!r) {
      ai = 'недоступен';
      if (risky) reasons.push('ИИ-судья недоступен, а на странице появится новый текст — пусть посмотрит человек');
    } else {
      ai = 'проверил';
      for (const x of r.items) if (x.spoiler) { const msg = `ИИ-судья: «${forAi[x.i]}» — ${x.why || 'похоже на спойлер'}`; if (aiFact[x.i]) why(aiFact[x.i], msg); else reasons.push(msg); }
    }
  }

  // G4б: ИИ-судья типа события (03.12): тот ли это продукт и то ли событие. Только запрещает; недоступен — решили правила G1б.
  let aiType = 'не нужен';
  const typed = fresh.filter((f) => f.type !== 'leak' && f.type !== 'merch_leak');
  if (typed.length && !reasons.length && !NO_AI) {
    const r = await judgeType(gemini, t, typed);
    if (!r) aiType = 'недоступен';
    else {
      aiType = 'проверил';
      for (const x of r.items) {
        const f = typed[x.i]; if (!f) continue;
        if (x.same_work === false) why(f, `ИИ-судья: ${RU_T[f.type] || f.type} ${ru(f.date)} — это не сам тайтл (${x.why || 'другой продукт'}): «${String(f.note || '').slice(0, 80)}»`);
        else if (x.type_ok === false) why(f, `ИИ-судья: ${RU_T[f.type] || f.type} ${ru(f.date)} — это не «${RU_T[f.type] || f.type}» (${x.why || 'другое событие'}): «${String(f.note || '').slice(0, 80)}»`);
      }
    }
  }

  // сводка для Telegram по-человечески
  const lines = [];
  const nu2 = new Map(facts.map((f) => [fk(f), f]));
  const added = facts.filter((f) => !twin(f));
  const gone = [...oldFacts.values()].filter((f) => !nu2.has(fk(f)) && !facts.some((x) => sameFact(f, x)) && (!f.date || f.date >= TODAY));
  if ((old?.intel?.threat?.level || '') !== (th?.level || '') && th) lines.push(`угроза: ${RU_L[old?.intel?.threat?.level] || 'нет'} → ${RU_L[th.level] || th.level}`);
  if (th && old?.intel?.threat && old.intel.threat.leaking_from !== th.leaking_from) lines.push(`«утекает» теперь с ${ru(th.leaking_from)} (было ${ru(old.intel.threat.leaking_from)})`);
  for (const f of added.slice(0, 6)) lines.push(`+ ${ru(f.date)} · ${RU_T[f.type]}${f.place ? ` (${f.place})` : ''}${VISIBLE_NOTE.has(f.type) ? `: ${f.note}` : ''} [${(f.sources || []).length} ист.]`);
  if (added.length > 6) lines.push(`+ ещё ${added.length - 6}`);
  for (const f of fresh.filter((x) => twin(x) && VISIBLE_NOTE.has(x.type) && norm(twin(x).note) !== norm(x.note)).slice(0, 3)) lines.push(`~ ${ru(f.date)} · ${RU_T[f.type]}: новая заметка «${f.note}» (было «${twin(f).note}»)`);
  for (const f of gone.slice(0, 3)) lines.push(`− ${ru(f.date)} · ${RU_T[f.type]}${f.place ? ` (${f.place})` : ''}`);
  if (w && (!ow || ow.official_day !== w.official_day || ow.leak_day !== w.leak_day)) lines.push(`неделя: выход ${w.official_day}${w.leak_day ? `, утечки с ${w.leak_day}` : ''} (${w.platform})`);
  if (c && (!oc || oc.mid !== c.mid || oc.post !== c.post)) lines.push(`сцена после титров: в середине ${c.mid ?? '?'}, после ${c.post ?? '?'} [${(c.sources || []).map((x) => x.host).join(', ')}]`);
  if (!lines.length) lines.push('уточнены источники');
  // 01.12: есть ли изменение по смыслу? Нет — это шум: файл возвращается как был и в счёт «сколько тайтлов» не идёт
  const wk = (x) => (x ? JSON.stringify([x.official_day, x.leak_day || '', x.scan_day || '', x.break_until || '', x.platform || '']) : '');
  const runChanged = JSON.stringify(old?.run || null) !== JSON.stringify(nu.run || null);   // завершён или нет: тоже по смыслу
  // 03.12: стёртая выдуманная дата («в 2027» → 1 января) — изменение по смыслу, иначе ворота вернули бы ложную дату как «шум»
  const stripped = facts.filter((f) => !f.date).map((f) => twin(f)).filter((o) => o && o.date && fakePrecision(o));
  for (const o of stripped.slice(0, 3)) lines.push(`✎ ${ru(o.date)} · ${RU_T[o.type]}: дата стёрта — выдумана из года/квартала («${String(o.note || '').slice(0, 60)}»)`);
  const meaningful = AUDIT || !old || runChanged || fresh.length > 0 || gone.length > 0 || stripped.length > 0 || threatSig(th) !== threatSig(old?.intel?.threat) || wk(w) !== wk(ow)
    || (c ? `${c.mid}/${c.post}` : '') !== (oc ? `${oc.mid}/${oc.post}` : '');
  const weeklySig = w && (!ow || ow.official_day !== w.official_day || ow.platform !== w.platform) ? `${w.official_day}|${w.platform}` : '';
  return { meaningful, slug: t.slug, name: t.names?.en || t.slug, reasons: [...new Set(reasons)], badKeys: [...bad].map(fk), badFacts: [...bad].map(fid), onlyFacts: bad.size > 0 && reasons.every((x) => factMsgs.has(x)), notes: [...new Set(notes)], tokens: [...tokens], keys: added.map((f) => `${t.slug}|${fk(f)}`), weeklySig, lines, ai: aiType === 'не нужен' ? ai : `${ai}; тип: ${aiType}` };
}

// ---------- запуск
const files = fs.readdirSync(TDIR).filter((f) => f.endsWith('.json'));
const results = [];
if (AUDIT) {
  for (const f of files) {
    const t = JSON.parse(fs.readFileSync(path.join(TDIR, f), 'utf8'));
    if (!t.intel) continue;
    const r = await judgeTitle(null, t);
    r.reasons = r.reasons.filter((x) => !x.startsWith('новый файл'));
    if (r.reasons.length) results.push(r);
  }
  const md = [`# Проверка того, что уже на сайте (${TODAY})`, `словарь: ${hasDictionary() ? 'есть' : 'НЕТ (строже)'}, ИИ-судья: ${NO_AI ? 'выключен' : 'включён'}`, '',
    ...results.map((r) => `## ${r.name}\n${r.reasons.map((x) => `- ${x}`).join('\n')}`)].join('\n');
  fs.writeFileSync(path.join(OUT, 'gate-audit.md'), md + '\n');
  console.log(md);
  process.exit(0);
}

function writeOut(pass, hold) {
  fs.writeFileSync(path.join(OUT, 'gate.json'), JSON.stringify({ date: TODAY, pass, hold }, null, 1) + '\n');
  const sum = (arr) => arr.map((r) => `• ${r.name}\n  ${r.lines.join('\n  ')}`).join('\n');
  fs.writeFileSync(path.join(OUT, 'gate-pass.txt'), sum(pass));
  fs.writeFileSync(path.join(OUT, 'gate-hold.txt'), hold.map((r) => `• ${r.name}\n  ${r.lines.join('\n  ')}\n  ⚠ ${r.reasons.slice(0, 4).join('\n  ⚠ ')}${r.reasons.length > 4 ? `\n  ⚠ и ещё ${r.reasons.length - 4}` : ''}`).join('\n'));
  fs.writeFileSync(path.join(OUT, 'gate-pass-names.txt'), pass.map((r) => r.name).join(', '));
  fs.writeFileSync(path.join(OUT, 'gate-hold-names.txt'), hold.map((r) => r.name).join(', '));
  // метка для PR: что запомнить при «замержить» (разрешённые имена) и при «отклонить» (запрет фактов и расписания)
  const marker = { kind: 'intel', allow: Object.fromEntries(hold.filter((r) => r.tokens.length).map((r) => [r.slug, r.tokens])), keys: hold.flatMap((r) => r.keys),
    weekly: Object.fromEntries(hold.filter((r) => r.weeklySig).map((r) => [r.slug, r.weeklySig])) };
  fs.writeFileSync(path.join(OUT, 'gate-marker.txt'), `<!--gate ${JSON.stringify(marker)}-->`);
  console.log(`ворота: выкладываю сам ${pass.length} (${pass.map((r) => r.slug).join(', ') || '—'}), к Антону ${hold.length} (${hold.map((r) => r.slug).join(', ') || '—'})`);
  for (const r of hold) console.log(`  ${r.slug}: ${r.reasons.join(' | ')}`);
}
function park(r) {   // новую версию — в out/held, на месте — как на сайте
  const abs = path.join(ROOT, r.file);
  if (fs.existsSync(abs)) fs.copyFileSync(abs, path.join(OUT, 'held', path.basename(r.file)));
  const before = git('show', `HEAD:${r.file}`);
  if (before !== null) fs.writeFileSync(abs, before); else if (fs.existsSync(abs)) fs.unlinkSync(abs);
}
if (DEMOTE) {
  const g = JSON.parse(fs.readFileSync(path.join(OUT, 'gate.json'), 'utf8'));
  for (const r of g.pass) { r.reasons.push(DEMOTE); park(r); }
  writeOut([], [...g.hold, ...g.pass]);
  process.exit(0);
}

const quiet = [];
const changed = (git('status', '--porcelain', '--', 'data/titles') || '').split('\n').filter(Boolean).map((l) => l.slice(3).trim()).filter((p) => p.endsWith('.json'));
for (const rel of changed) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) { results.push({ slug: path.basename(rel, '.json'), name: rel, reasons: ['робот удалил файл тайтла'], tokens: [], keys: [], lines: ['файл удалён'], file: rel, removed: true }); continue; }
  let nu; try { nu = JSON.parse(fs.readFileSync(abs, 'utf8')); } catch { results.push({ slug: path.basename(rel, '.json'), name: rel, reasons: ['файл не читается'], tokens: [], keys: [], lines: [], file: rel }); continue; }
  let r = await judgeTitle(headJson(rel), nu);
  const cut = [];
  // 10.12: сомнения только в отдельных новых фактах — выбрасываем эти факты, остальное проверяем заново и выкладываем сами.
  // Старые факты (уже на сайте) не трогаем: выбрасывается только новое. Не прошло и после этого — к Антону, как раньше.
  for (let round = 0; round < 3 && r.reasons.length && r.onlyFacts && !HOLD_ALL; round++) {   // ИИ-судья смотрит после правил — может найти ещё
    const old = headJson(rel);
    const olds = old?.intel?.facts || [];
    const oldIds = new Set(olds.map(fid));
    const drop = new Set(r.badFacts.filter((k) => !oldIds.has(k)));   // 26.12: сравнение дословно; раньше новая заметка с тем же ключом, что у старой, всегда шла к Антону
    if (drop.size && drop.size === new Set(r.badFacts).size) {
      const trimmed = JSON.parse(JSON.stringify(nu));
      const out = trimmed.intel.facts.filter((f) => drop.has(fid(f)));
      cut.push(...out);
      trimmed.intel.facts = trimmed.intel.facts.filter((f) => !drop.has(fid(f)));
      // выброшенная новая формулировка вытеснила старый факт — возвращаем старый как был
      for (const f of out) for (const o of olds) if (fk(o) === fk(f) && !trimmed.intel.facts.some((x) => fk(x) === fk(o))) trimmed.intel.facts.push(o);
      nu = trimmed;
      r = await judgeTitle(old, nu);
      if (!r.reasons.length) {
        fs.writeFileSync(abs, JSON.stringify(nu, null, 2) + '\n');
        r.lines.push(...cut.map((f) => `✂ не выложил (сомнение): ${ru(f.date)} · ${RU_T[f.type] || f.type}${f.place ? ` (${f.place})` : ''}`));
        console.log(`  ${r.slug}: выбросил сомнительные факты (${cut.length}), остальное выкладываю`);
      }
    } else break;
  }
  if (!r.meaningful) { const before = git('show', `HEAD:${rel}`); if (before !== null) fs.writeFileSync(abs, before); quiet.push(r.slug); continue; }
  results.push({ ...r, file: rel });
}
if (quiet.length) console.log(`без изменений по смыслу (шум, не выкладываю и не показываю): ${quiet.length} — ${quiet.join(', ')}`);
if (results.length > MAX_TITLES) for (const r of results) r.reasons.push(`изменено ${results.length} тайтлов за раз (> ${MAX_TITLES}) — похоже на сбой, держу всё`);
if (!hasDictionary()) console.log('внимание: нет словаря word-list — проверка имён строже обычного');

if (HOLD_ALL) for (const r of results) r.reasons.push(HOLD_ALL);
// 26.12 (Антон: «не слать одно и то же дважды в день»): те же сомнения по тому же тайтлу — не чаще раза в 7 дней.
// Память — intel-held.json в ветке intel-memory. На сайт при этом ничего не попадает: файл возвращается как был.
const HELD_F = path.join(ROOT, 'data', 'intel-held.json');
let HELD = {}; try { HELD = JSON.parse(fs.readFileSync(HELD_F, 'utf8')); } catch {}
for (const [k, v] of Object.entries(HELD)) if (days(TODAY, v) >= 7) delete HELD[k];
const pass = [], hold = [], muted = [];
for (const r of results) {
  if (!r.reasons.length) { pass.push(r); continue; }
  const ids = r.reasons.map((x) => `${r.slug}|${x}`);
  const crash = HOLD_ALL || results.length > MAX_TITLES;
  if (!crash && ids.every((k) => HELD[k])) { muted.push(r.slug); park(r); continue; }
  if (!crash) for (const k of ids) HELD[k] ||= TODAY;
  hold.push(r);
  park(r);
}
if (muted.length) console.log(`уже спрашивал Антона на этой неделе, молчу: ${muted.join(', ')}`);
fs.writeFileSync(HELD_F, JSON.stringify(HELD, null, 1) + '\n');
writeOut(pass, hold);
