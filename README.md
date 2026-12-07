# Шахматы

Отдельное браузерное шахматное веб-приложение с тремя режимами: игра против **Stockfish 19 (WASM)**, игра **вдвоём на одном устройстве** и **онлайн-игра с другом по ссылке** через лёгкий WebSocket-сервер.

## Возможности

- **Против бота (Stockfish 19 Lite WASM)** в Web Worker: 6 уровней сложности (от Новичка ~700 до Максимума) и выбор цвета.
- **Вдвоём на одном устройстве** (Hotseat).
- **Онлайн с другом (Вариант А — GitHub Pages + ваш VPS):**
  - создание комнаты с коротким кодом и ссылкой-приглашением (`?room=XXXXXX`);
  - серверная валидация ходов (`chess.js`) и серверные шахматные часы;
  - автопереподключение при обновлении страницы (F5) или смене сети;
  - взаимный запрос отмены хода, предложение ничьей, сдача и реванш со сменой цвета.
- **Интерактивная доска:** клик и drag-and-drop (мышь + сенсорные экраны), 3 темы доски (Дерево, Турнирный, Тёмный), подсказка лучшего хода со стрелкой, история ходов, счётчик взятых фигур и звуки (Web Audio API).

## Локальный запуск (все режимы, включая онлайн)

```bash
npm install
npm run build:server
npm run start:server   # WebSocket-сервер на http://127.0.0.1:8787
```

Во втором терминале:

```bash
npm run dev            # Фронтенд Vite (автоматически подключается к ws://127.0.0.1:8787/ws)
```

## Деплой: GitHub Pages (фронт) + VPS (WebSocket-сервер)

1. **Направьте домен/поддомен на IP вашего VPS** (например, `chess-ws.yourdomain.com` A-записью в Namecheap или бесплатный поддомен DuckDNS).
2. **Поднимите сервер на VPS:**
   ```bash
   npm run build:server
   # скопируйте package.json, package-lock.json и dist-server/ в /opt/chess-server на VPS
   npm ci --omit=dev
   ```
   Пример systemd-юнита лежит в [deploy/chess-ws.service](deploy/chess-ws.service).
3. **Включите HTTPS/WSS на VPS** (браузеры требуют `wss://` при открытии сайта с `https://` GitHub Pages):
   - Проще всего через **Caddy** ([deploy/Caddyfile.example](deploy/Caddyfile.example) — сам получит и продлит SSL) или **Nginx + Certbot** ([deploy/nginx.conf.example](deploy/nginx.conf.example)).
4. **Соберите и опубликуйте фронтенд на GitHub Pages:**
   Создайте `.env.local` (см. [.env.example](.env.example)):
   ```env
   VITE_WS_URL=wss://chess-ws.yourdomain.com/ws
   ```
   Затем:
   ```bash
   npm run build
   npm run deploy
   ```

## Команды

- `npm run dev` — локальный dev-сервер фронтенда
- `npm run test` — юнит-тесты (`vitest`)
- `npm run build` — сборка фронтенда в `dist/`
- `npm run build:server` — сборка WebSocket-сервера в `dist-server/index.mjs`
- `npm run start:server` — запуск WebSocket-сервера
- `npm run preview` — просмотр собранного `dist/` на `http://127.0.0.1:4174`
- `npm run deploy` — публикация `dist/` в ветку `gh-pages`
