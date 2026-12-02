#!/usr/bin/env node
// Разовая чистка фактов разведки по правилам правдивости (03.12.2026). Те же правила, что робот теперь применяет каждый день:
// tools/lib/fact-sanity.mjs (чужой продукт → убрать, выдуманная из года дата → стереть, место «другой платформы» → платформа из заметки),
// прогноз пересчитывается tools/lib/threat.mjs. Пишет отчёт по-русски в out/fact-clean.md.
//   node tools/fact-clean.mjs          показать, что изменится (ничего не пишет)
//   node tools/fact-clean.mjs --write  записать
import fs from 'node:fs';
import path from 'node:path';
import { tidyAll } from './lib/fact-sanity.mjs';
import { threat } from './lib/threat.mjs';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const TDIR = path.join(ROOT, 'data', 'titles');
const WRITE = process.argv.includes('--write');
const md = [`# Чистка фактов разведки (${new Date().toISOString().slice(0, 10)})`, ''];
let nT = 0, nF = 0;
for (const f of fs.readdirSync(TDIR).filter((x) => x.endsWith('.json')).sort()) {
  const p = path.join(TDIR, f); const t = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (!t.intel?.facts?.length) continue;
  const r = tidyAll(t, t.intel.facts);
  if (!r.log.length) continue;
  nT++; nF += r.log.length;
  md.push(`## ${t.names?.en || t.slug}`);
  for (const x of r.log) md.push(`- ${x.what}: ${x.f.date || 'без даты'} ${x.f.type}${x.f.place ? ` (${x.f.place})` : ''} «${String(x.f.note || '').slice(0, 90)}» — ${x.why}`);
  const old = t.intel.threat;
  const th = old ? threat(t, r.facts, old) : null;
  if (old && JSON.stringify(th) !== JSON.stringify(old)) md.push(`- прогноз пересчитан: ${old ? `«всё чисто» ${old.all_clear}` : 'не было'} → ${th ? `«всё чисто» ${th.all_clear}` : 'нет прогноза (нет точной даты)'}`);
  md.push('');
  if (WRITE) { t.intel = { ...t.intel, facts: r.facts, threat: old ? th : t.intel.threat }; fs.writeFileSync(p, JSON.stringify(t, null, 2) + '\n'); }
}
md.splice(1, 0, `Тайтлов: ${nT}, правок фактов: ${nF}${WRITE ? '' : ' (проба, ничего не записано)'}`, '');
fs.mkdirSync(path.join(ROOT, 'out'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'out', 'fact-clean.md'), md.join('\n') + '\n');
console.log(md.join('\n'));
