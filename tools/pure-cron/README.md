# pure-cron: будильник для роботов (Cloudflare Worker)

GitHub пропускает запуски по расписанию (01.12.2026: ~9 из ~60). Worker `pure-cron` в Cloudflare
каждые 30 минут (cron `*/30 * * * *`) запускает `catch-up.yml`; догонялка сама решает, что пропущено.

- Код: в Cloudflare, Workers → `pure-cron` (выложен Claude через API 01.12.2026). Копия логики ниже.
- Секрет `GH_TOKEN` (fine-grained PAT: только `qwemort/pure-guides`, Actions: Read and write) добавляет Антон в Cloudflare: Workers → pure-cron → Settings → Variables and Secrets.
- Проверка: открыть адрес воркера в браузере, ответ «будильник: токен есть».

Логика: `POST /repos/qwemort/pure-guides/actions/workflows/catch-up.yml/dispatches {ref: main}`; без токена ничего не делает.
