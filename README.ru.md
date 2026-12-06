[English](README.md) · Русский

<div align="center">

# RAGE MP Discord Bridge

**Discord-бот для RP-сервера: репорты с ответами в игру, статистика тикетов, ленты античита, привязка аккаунта. Связь с игрой через RabbitMQ.**

[![CI](https://github.com/ChevvyOkK/ragemp-discord-bridge/actions/workflows/ci.yml/badge.svg)](https://github.com/ChevvyOkK/ragemp-discord-bridge/actions/workflows/ci.yml)
![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)
![discord.js](https://img.shields.io/badge/discord.js-14-5865f2?logo=discord&logoColor=white)
![RabbitMQ](https://img.shields.io/badge/RabbitMQ-amqplib-ff6600?logo=rabbitmq&logoColor=white)
![MariaDB](https://img.shields.io/badge/MariaDB-Kysely-003545?logo=mariadb&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)

</div>

Бот для игрового сервера [ragemp-rp-server](https://github.com/ChevvyOkK/ragemp-rp-server): игрок пишет `/report` в игре, админ отвечает в Discord, ответ возвращается в игру.

## Кратко

- **Надёжная доставка.** Подтверждения (`ack`) после полной обработки, publisher confirms, невалидные сообщения уходят в dead-letter очередь.
- **Идемпотентность.** Повторная доставка сообщения не создаёт второй тикет, второй пост в ленте или вторую привязку (уникальные индексы по id сообщения).
- **Гонки закрыты в SQL.** Два админа не возьмут один тикет, код привязки одноразовый: условный `UPDATE`, а не «прочитал, потом записал».
- **Входящее проверяется.** Каждое сообщение из очереди и всё окружение валидируются схемами zod; упоминания в Discord отключены, имена экранируются.
- **79 юнит-тестов и 27 интеграционных** на настоящих MariaDB и RabbitMQ в GitHub Actions.

## Содержание

- [Возможности](#возможности)
- [Архитектура](#архитектура)
- [Как защищено](#как-защищено)
- [Запуск](#запуск)
- [Тесты](#тесты)
- [Структура проекта](#структура-проекта)
- [Документация](#документация)
- [Связанные проекты](#связанные-проекты)
- [Лицензия](#лицензия)

## Возможности

- **Репорты:** игрок пишет `/report` в игре, тикет появляется в Discord с кнопками «Взять», «Ответить», «Закрыть». Ответ админа приходит игроку в игру; если игрок не в сети, тикет показывает, что ответ не доставлен.
- **Статистика:** `/stats [day|week|month]` для админов, ответ виден только вызвавшему. Создано, закрыто, открыто, медиана и среднее время первого ответа, топ-5 админов по закрытым тикетам, тикеты без ответа дольше часа. Всё считается агрегатами в SQL.
- **Ленты:** алерты античита (`alert.raised`) попадают в `DISCORD_ALERTS_CHANNEL_ID` эмбедом с цветом по важности (`details.severity`: `low`, `medium`, `high`), действия админов (`admin.action`) в `DISCORD_ADMIN_LOG_CHANNEL_ID`.
- **Привязка аккаунта:** игрок получает в игре 6-значный код и вводит `/link <код>` в Discord, `/unlink` снимает привязку. Игра получает `link.confirmed`. Обе команды отвечают только вызвавшему.

## Архитектура

```mermaid
flowchart LR
  Game["ragemp-rp-server<br/>игровой сервер"] -->|"bridge.inbox<br/>report.created, alert.raised,<br/>admin.action, link.requested"| MQ{{"RabbitMQ"}}
  MQ -->|"game.inbox<br/>report.reply, report.closed,<br/>link.confirmed"| Game
  MQ -.->|"невалидные и отклонённые"| DLQ[("dead-letters")]
  MQ <--> Bot
  subgraph Bot["Бот (Node.js)"]
    Broker["core/broker.ts<br/>проверка схем zod"] --> Modules["modules: reports, stats,<br/>feeds, links"]
    Modules --> DB[("MariaDB")]
    Modules <--> Discord["discord.js<br/>slash-команды, кнопки, модалки"]
  end
```

Каждый модуль разделён на слои: `*.discord.ts` (обработчики Discord), `*.service.ts` (правила), `*.repository.ts` (SQL), `*.view.ts` (эмбеды и кнопки). Контракт сообщений и гарантии доставки описаны в [docs/contract.md](docs/contract.md).

## Как защищено

- **Не больше одного раза в эффекте.** Доставка «хотя бы один раз», поэтому обработчики идемпотентны: лента защищена `UNIQUE` по id сообщения, тикет создаётся один раз на одно сообщение.
- **Одноразовый код привязки.** Код погашается условным `UPDATE`, живёт не дольше 10 минут, на пользователя не больше 5 неверных попыток за 15 минут.
- **Два админа, один тикет.** Взять тикет можно только условным `UPDATE`; проигравший гонку получает отказ.
- **Чужой текст не опасен.** Имена и детали из игры экранируются, упоминания (`@everyone`, роли) отключены.
- **Ответы только вызвавшему.** `/stats`, `/link`, `/unlink` отвечают эфемерно.
- **Сломанное сообщение не блокирует очередь.** Не прошедшее схему сразу уходит в `dead-letters`; ошибка обработчика (Discord или база недоступны) повторяется через 5 секунд.

## Запуск

```bash
cp .env.example .env          # заполнить DISCORD_*: токен бота, id сервера, каналов и роли админов
docker compose up -d          # MariaDB, RabbitMQ (панель на http://localhost:15672)
npm i
npm run migrate
npm run dev
```

Или всё в контейнерах: `docker compose --profile bot up -d --build` (multi-stage образ, запуск не от root).

## Тесты

| Команда                    | Что проверяет                                                         |
| -------------------------- | --------------------------------------------------------------------- |
| `npm test`                 | 79 юнит-тестов: правила сервисов, схемы сообщений, представления      |
| `npm run test:integration` | 27 тестов на настоящих MariaDB и RabbitMQ: дубли, гонки, dead-letters |
| `npm run lint`             | ESLint                                                                |
| `npm run typecheck`        | `tsc`                                                                 |

В CI всё это идёт на каждый пуш, интеграционные тесты на service-контейнерах MariaDB и RabbitMQ.

## Структура проекта

<details>
<summary>Папки</summary>

```
src/
  contract/    схемы сообщений (zod): источник правды для контракта
  core/        config, logger, db, broker (RabbitMQ), регистрация команд
  db/          схема Kysely, миграции, раннер
  modules/
    reports/   тикеты и ответы
    stats/     агрегаты по тикетам
    feeds/     ленты античита и действий админов
    links/     привязка Discord к аккаунту
tests/         юнит-тесты; интеграционные на MariaDB и RabbitMQ
docs/          contract.md, interview-notes.md
```

</details>

## Документация

- [docs/contract.md](docs/contract.md): очереди, формат сообщений, гарантии доставки.
- [docs/interview-notes.md](docs/interview-notes.md): вопросы к собеседованию по каждой фазе разработки (брокер, репорты, статистика, ленты, привязка).

## Связанные проекты

- [ragemp-rp-server](https://github.com/ChevvyOkK/ragemp-rp-server): игровой сервер на RAGE MP, вторая сторона RabbitMQ-моста.
- [fivem-rp-economy](https://github.com/ChevvyOkK/fivem-rp-economy) и [menyoo-map-converter](https://github.com/ChevvyOkK/menyoo-map-converter): другие проекты для GTA 5 RP.

## Лицензия

[MIT](LICENSE)
