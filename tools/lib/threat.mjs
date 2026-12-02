// Прогноз угрозы по фактам (вынесено из tools/title-intel.mjs 03.12.2026, чтобы разовая чистка tools/fact-clean.mjs считала так же).
// Окно 14 до / 21 после (Антон 28.11) + поправки по реальным событиям.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export function threat(t, facts, old, TODAY = new Date().toISOString().slice(0, 10)) {
  let rel = t.release?.date;
  if (!DAY.test(rel || '')) {   // даты в карточке нет — подтверждённая роботом дата выхода (2+ источника), если есть
    const c = facts.filter((f) => ['release_country', 'world_premiere'].includes(f.type) && f.status === 'confirmed' && DAY.test(f.date || '') && f.date >= TODAY).map((f) => f.date).sort()[0];
    if (!c) return null;
    rel = c;
  }
  const add = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);
  const dated = facts.filter((f) => f.date);
  const near = (d) => Math.abs(Date.parse(d) - Date.parse(rel)) / 864e5 <= 30;
  // ранний показ (IMAX-превью, фан-показ) — только если не раньше чем за 10 дней: дальше это узкий зал, а не волна (Dune, 28.11)
  const counts = (f) => f.type === 'early_screening' ? (Date.parse(rel) - Date.parse(f.date)) / 864e5 <= 10 : near(f.date);
  const firstOut = [...dated.filter((f) => ['world_premiere', 'early_screening', 'release_country', 'social_embargo', 'review_embargo'].includes(f.type) && counts(f)).map((f) => f.date), rel].sort()[0];
  const leaking = [add(rel, -3), firstOut].sort()[0];
  const whispers = add(rel, -14);
  const clear = add(rel, 21);
  const hasLeak = facts.some((f) => f.type === 'leak' || f.type === 'merch_leak');
  let level = 'quiet';
  if (TODAY >= clear) level = 'archive';
  else if (TODAY >= add(rel, 8)) level = 'everyone_knows';
  else if (TODAY >= leaking) level = 'leaking';
  else if (TODAY >= whispers || hasLeak) level = 'whispers';
  return { level, whispers_from: hasLeak && TODAY < whispers ? (DAY.test(old?.whispers_from || '') && old.whispers_from <= TODAY ? old.whispers_from : TODAY) : whispers, leaking_from: leaking, everyone_knows_from: add(rel, 8), all_clear: clear, first_out: firstOut };
}

