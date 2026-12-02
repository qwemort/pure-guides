# pure-cron: будильник для роботов (Cloudflare Worker)

GitHub пропускает запуски по расписанию (01.12.2026: ~9 из ~60). Worker `pure-cron` в Cloudflare
срабатывает каждую минуту (cron `* * * * *`) и сам смотрит местное время (летнее время учтено):
- каждые 30 минут — `catch-up.yml` (догоняет пропуски GitHub);
- 09:00, 15:00, 20:00 по Киеву — `channel-post.yml` (канал @pureblocksp, Антон 02.12);
- 09:59 по Варшаве — `daily-post.yml` step=draft → сообщение Антону в 10:00 (Антон 02.12);
- 17:07 по Варшаве — `daily-post.yml` step=publish, auto=1 (в неделю одобрения без кнопки не публикует).
GitHub-расписание у channel-post убрано, у daily-post осталось только 17:07 как запасное.

- Код: в Cloudflare, Workers → `pure-cron` (выложен Claude через API 01.12.2026). Копия логики ниже.
- Секрет `GH_TOKEN` (fine-grained PAT: только `qwemort/pure-guides`, Actions: Read and write) добавляет Антон в Cloudflare: Workers → pure-cron → Settings → Variables and Secrets.
- Проверка: открыть адрес воркера в браузере, ответ «будильник: токен есть».

Логика: `POST /repos/qwemort/pure-guides/actions/workflows/catch-up.yml/dispatches {ref: main}`; без токена ничего не делает.
