# RAGE MP Discord Bridge

[![CI](https://github.com/ChevvyOkK/ragemp-discord-bridge/actions/workflows/ci.yml/badge.svg)](https://github.com/ChevvyOkK/ragemp-discord-bridge/actions/workflows/ci.yml)

Discord-бот для RP-сервера [ragemp-rp-server](https://github.com/ChevvyOkK/ragemp-rp-server): репорты игроков с ответами из Discord обратно в игру, статистика тикетов, ленты античита и действий админов, привязка Discord к игровому аккаунту. Связь с игровым сервером через RabbitMQ.

> Черновик: системы появляются по фазам. Полное описание и схемы — в конце работы.

## Системы

- **Репорты:** игрок пишет `/report` в игре, тикет появляется в Discord с кнопками «Взять», «Ответить», «Закрыть». Ответ админа приходит игроку в игру; если игрок не в сети, тикет показывает, что ответ не доставлен. Два админа не возьмут один тикет, повторная доставка сообщения не создаст второй.
- **Статистика:** `/stats [day|week|month]` для админов, ответ виден только вызвавшему. Создано, закрыто, открыто, медиана и среднее время первого ответа, топ-5 админов по закрытым тикетам, тикеты без ответа дольше часа. Всё считается агрегатами в SQL.
- **Ленты:** алерты античита (`alert.raised`) попадают в `DISCORD_ALERTS_CHANNEL_ID` эмбедом с цветом по важности (`details.severity`: `low`, `medium`, `high`), действия админов (`admin.action`) в `DISCORD_ADMIN_LOG_CHANNEL_ID`. Имена и детали экранируются, упоминания отключены, повторная доставка не даёт второго поста (`UNIQUE` по id сообщения).
- **Привязка аккаунта:** игрок получает в игре 6-значный код и вводит `/link <код>` в Discord, `/unlink` снимает привязку. Код одноразовый (условный `UPDATE`) и живёт не дольше 10 минут, на пользователя не больше 5 неверных попыток за 15 минут. Игра получает `link.confirmed`. Обе команды отвечают только вызвавшему.

## Стек

- **Node.js 22**, TypeScript, ESM
- **discord.js 14** — slash-команды, кнопки, модальные окна
- **RabbitMQ** (amqplib) — durable-очереди, подтверждения, dead-letter очередь; контракт в [docs/contract.md](docs/contract.md)
- **MariaDB + Kysely** — тикеты, статистика, привязки
- **zod** — проверка окружения и каждого входящего сообщения
- **pino** — структурированные логи
- **Docker** — MariaDB, RabbitMQ и сам бот (multi-stage образ, запуск не от root)
- **Vitest + GitHub Actions** — юнит-тесты и интеграционные на настоящих MariaDB и RabbitMQ

## Запуск

```bash
cp .env.example .env          # заполнить DISCORD_*: токен бота, id сервера, каналов и роли админов
docker compose up -d          # MariaDB, RabbitMQ (панель на http://localhost:15672)
npm i
npm run migrate
npm run dev
```

Или всё в контейнерах: `docker compose --profile bot up -d --build`.
