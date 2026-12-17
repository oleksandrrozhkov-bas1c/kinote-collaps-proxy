# Kino'te Collaps Proxy (для Render)

Микро-прокси без сторонних зависимостей, который:
- убирает всю рекламу в плеере Collaps (pre-roll, mid-roll, post-roll и рекламу перед скачиванием);
- при нажатии на **⬇ Скачать** сразу открывает выбор качества и озвучки;
- автоматически откатывается на прямой плеер, если Collaps временно недоступен.

## Деплой на Render за 3 минуты

1. Загрузи содержимое папки `collaps-proxy` в новый репозиторий на **GitHub** (можно приватный).
2. Открой [dashboard.render.com](https://dashboard.render.com) → **New +** → **Web Service** → выбери свой репозиторий.
   - **Runtime**: `Node`
   - **Build Command**: оставить пустым
   - **Start Command**: `node server.js`
   - **Instance Type**: `Free`
   - (Опционально) В **Environment Variables** можно добавить `PROXY_TOKEN` (любой секрет) для защиты прокси.
3. Нажми **Create Web Service** и дождись деплоя. Открой `https://<твой-сервис>.onrender.com/test`:
   - Если `"ok": true` и `"adsRemoved": true` — Render-IP принят Collaps, всё работает!
4. В **Cloudflare Dashboard** → твой Worker → **Settings → Variables and Secrets** добавь переменную:
   - `COLLAPS_PROXY_URL` = `https://<твой-сервис>.onrender.com`
   - (Если задавал `PROXY_TOKEN`, добавь также `COLLAPS_PROXY_TOKEN` с тем же значением).

> **Совет для Render Free:** бесплатный инстанс засыпает после 15 минут простоя. Чтобы плеер открывался мгновенно, можно подключить бесплатный пинг на `https://<твой-сервис>.onrender.com/health` каждые 10 минут через [UptimeRobot](https://uptimerobot.com) или [cron-job.org](https://cron-job.org).
