// Ссылки из постов — в первый комментарий (Антон 24.11.2026: «если в обычном посте ссылка, пиздец как режет»).
// splitLink(text) → { body: текст без ссылок, links: [найденные ссылки] }.
// Ссылкой считается http(s)://… и «голый» адрес вида domain.tld/путь (так release-posts пишет qwemort.github.io/...).
const RE = /(?:https?:\/\/|\b(?:[a-z0-9-]+\.)+(?:io|com|dev|app|net|org)\/)[^\s]*/gi;
// 29.12: указатель («👇», «:») в конце строки убираем, только если рядом была ссылка. Раньше двоеточие пропадало у всех строк
// («друг, який вже подивився месників:» вышло без него), и сбивалось место скрытого текста.
export function splitLink(text) {
  const links = []; const TAIL = /[ \t]*(👇|⬇️|->|→|:)\s*$/u;
  const rows = String(text || '').split('\n').map((line) => { let n = 0; const s = line.replace(RE, (m) => { n++; links.push(m.replace(/[),.!?]+$/, '')); return ''; }); return { s, had: n > 0, only: n > 0 && !s.trim() }; });
  const body = rows.map((r, i) => { const next = rows.slice(i + 1).find((x) => x.had || x.s.trim()); return (r.had || next?.only ? r.s.replace(TAIL, '') : r.s).trimEnd(); })
    .join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { body, links: [...new Set(links)].map((l) => (/^https?:\/\//i.test(l) ? l : 'https://' + l)) };
}
