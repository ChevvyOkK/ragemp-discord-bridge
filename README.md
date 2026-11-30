# RAGE MP Discord Bridge

[![CI](https://github.com/ChevvyOkK/ragemp-discord-bridge/actions/workflows/ci.yml/badge.svg)](https://github.com/ChevvyOkK/ragemp-discord-bridge/actions/workflows/ci.yml)

Discord-бот для RP-сервера [ragemp-rp-server](https://github.com/ChevvyOkK/ragemp-rp-server): репорты игроков с ответами из Discord обратно в игру, статистика тикетов, ленты античита и действий админов, привязка Discord к игровому аккаунту. Связь с игровым сервером через RabbitMQ.

> Черновик: системы появляются по фазам. Полное описание и схемы — в конце работы.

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
