#!/usr/bin/env node
// Самопроверка правил правдивости (tools/lib/fact-sanity.mjs), 03.12.2026. Каждая ложь, найденная на сайте 03.12, обязана ловиться;
// честные факты — проходить нетронутыми. Выход 1 = правила ослепли или стали придираться. Запускает site/check.py (R24) перед выкладкой.
import { tidy, fakePrecision } from './lib/fact-sanity.mjs';
const T = (media, en) => ({ media, names: { en } });
const anime = T('anime', 'Boruto: Two Blue Vortex'), game = T('games', 'Grand Theft Auto VI'), film = T('movies', 'Dune: Part Three'),
  tv = T('tv', 'Severance'), sl = T('anime', 'Solo Leveling'), op = T('anime', 'One Piece');
const F = (type, date, place, note) => ({ type, date, place, note });
// [что, тайтл, факт, ожидание: 'drop' | 'date' | 'place:X' | 'hold' | 'ok']
const CASES = [
  ['саундтрек как выход игры', game, F('release_country', '2026-12-11', '', 'Original score physical editions and streaming release'), 'drop'],
  ['глава манги как выход аниме', anime, F('release_country', '2026-11-20', '', 'Boruto: Two Blue Vortex Chapter 39 release date'), 'drop'],
  ['игра в аниме', sl, F('release_country', '2026-12-31', 'Japan', 'Solo Leveling: Karma game releasing in Japan and South Korea in 2026'), 'drop'],
  ['live-action в аниме', sl, F('platform_later', '', 'South Korea', 'Live-action series reportedly targeting a 2028 release window'), 'drop'],
  ['продление как «другая платформа»', tv, F('platform_later', '2025-03-21', 'Apple TV', 'Apple TV announced a Severance Season 3 renewal'), 'drop'],
  ['начало съёмок', tv, F('platform_later', '2026-07-21', 'New Jersey', 'Severance Season 3 production reportedly kicked off in late July 2026'), 'drop'],
  ['панель на выставке как показ', anime, F('early_screening', '2026-12-20', '', 'Demon Slayer panel at Jump Festa 2027'), 'drop'],
  ['бокс-сет как выход', tv, F('release_country', '2026-12-01', 'United States', 'Season 3 complete box set US release date on physical media'), 'drop'],
  ['перевыпуск как выход', film, F('release_country', '2026-12-04', '', 'Re-release with new footage in theaters'), 'drop'],
  ['дополнение как выход игры', game, F('release_country', '2026-10-01', 'PlayStation 5', 'Complete Edition and expansion release date'), 'drop'],
  ['предзагрузка', game, F('platform_later', '', '', 'Preloads began on October 29'), 'drop'],
  ['«в 2027» записано как 1 января', sl, F('world_premiere', '2027-01-01', '', 'Movie scheduled for 2027 release'), 'date'],
  ['«первый квартал» записан как 31 марта', game, F('platform_later', '2027-03-31', 'PC', 'Reportedly a PC release in Q1 2027'), 'date'],
  ['«между 2027 и 2028» как 1 января 2028', sl, F('world_premiere', '2028-01-01', '', 'Season 3 targeted between 2027 and 2028'), 'date'],
  ['«в феврале» как 1 февраля', anime, F('world_premiere', '2027-02-01', '', 'Scheduled for theatrical release in February 2027'), 'date'],
  ['«другая платформа» со страной, платформа в заметке', op, F('platform_later', '2026-10-20', 'United States', 'English dub for the Elbaph arc premieres on Crunchyroll'), 'place:Crunchyroll'],
  ['адрес сайта вместо места', film, F('early_screening', '2026-12-15', 'naruto-official.com', 'IMAX previews on December 15'), 'place:'],
  ['порт из Wikidata через 2 года после выхода', { ...T('games', 'Metaphor: ReFantazio'), release: { date: '2024-10-11' } }, F('release_country', '2026-11-12', 'worldwide', 'release in worldwide'), 'drop'],
  ['выход без места, платформа в заметке', T('tv', 'Black Doves'), F('release_country', '2026-11-05', '', 'Black Doves season 2 premiered on Netflix'), 'place:Netflix'],
  ['«другая платформа» со страной без платформы — убрать', anime, F('platform_later', '2026-07-28', 'Japan', 'Infinity Castle streaming release in Japan.'), 'drop'],
  // честное — не трогать
  ['настоящая премьера с числом', film, F('world_premiere', '2026-12-14', 'Los Angeles', 'World premiere is reportedly scheduled for December 14'), 'ok'],
  ['выход 1-го числа с числом в заметке', film, F('review_embargo', '2026-10-01', '', 'Review embargo lifted on October 1'), 'ok'],
  ['дата из Wikidata через месяц после выхода (обычная страна)', { ...T('movies', 'Dune: Part Three'), release: { date: '2026-12-18' } }, F('release_country', '2027-01-15', 'Japan', 'release in Japan'), 'ok'],
  ['дата из Wikidata 1-го числа', film, F('release_country', '2026-11-01', 'Hungary', 'release in Hungary'), 'ok'],
  ['превью нового фильма при перевыпуске', film, F('early_screening', '2026-12-04', 'India', 'Re-release featuring exclusive preview of Dune: Part Three'), 'ok'],
  ['утечка саундтрека (это спойлер-источник)', game, F('leak', '2026-11-15', '', 'Soundtrack track list leaked online'), 'ok'],
  ['утечка главы манги (спойлер для аниме)', op, F('leak', '2026-11-18', '', 'Manga chapter 1198 plot details leaked online'), 'ok'],
  ['стриминг на платформе', T('tv', 'The Chosen'), F('platform_later', '2026-12-15', 'Hulu', 'Christmas special streams on Hulu after FOX broadcast'), 'ok'],
  ['Рождество без цифры (не 1-е и не конец месяца)', T('tv', 'Harry Potter'), F('world_premiere', '2026-12-25', 'Global', 'The series premieres with the first two episodes on Christmas Day.'), 'ok'],
  ['слово «game» в названии самого тайтла', T('anime', 'The Exiled Heavy Knight Knows How to Game the System'), F('release_country', '2026-10-01', 'Japan', 'The Exiled Heavy Knight Knows How to Game the System premieres October 1'), 'ok'],
];
let fail = 0;
for (const [what, t, f, want] of CASES) {
  const r = tidy(t, f);
  const got = r.drop ? 'drop' : ('date' in r.fix) ? 'date' : ('place' in r.fix) ? `place:${r.fix.place}` : r.hold.length ? 'hold' : 'ok';
  if (got !== want) { fail++; console.log(`✗ ${what}: ждали ${want}, вышло ${got} ${JSON.stringify(r)}`); }
}
if (fakePrecision(F('release_country', '2026-12-18', 'United States', 'Theatrical release date')) !== null) { fail++; console.log('✗ обычная дата 18-го посчитана выдуманной'); }
console.log(`правдивость фактов: ${CASES.length + 1 - fail}/${CASES.length + 1} случаев как надо`);
process.exit(fail ? 1 : 0);
