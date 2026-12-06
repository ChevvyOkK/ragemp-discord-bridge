English · [Русский](README.ru.md)

# RAGE MP Discord Bridge

**A Discord bot for an RP server: reports with replies delivered into the game, ticket statistics, anticheat feeds, account linking. The link to the game goes through RabbitMQ.**

[![CI](https://github.com/ChevvyOkK/ragemp-discord-bridge/actions/workflows/ci.yml/badge.svg)](https://github.com/ChevvyOkK/ragemp-discord-bridge/actions/workflows/ci.yml)

A bot for the game server [ragemp-rp-server](https://github.com/ChevvyOkK/ragemp-rp-server): a player writes `/report` in the game, an admin answers in Discord, and the answer goes back into the game.

Stack: Node.js 22, TypeScript 5, discord.js 14, RabbitMQ (amqplib), MariaDB (Kysely). License: MIT.

The documents under `docs/` (contract, interview notes) are written in Russian.

## Summary

- **Reliable delivery.** Acknowledgements (`ack`) after full processing, publisher confirms, and invalid messages go to a dead-letter queue.
- **Idempotency.** A repeated delivery of a message does not create a second ticket, a second feed post or a second link (unique indexes on the message id).
- **Races are closed in SQL.** Two admins cannot take one ticket, and a link code is single-use: a conditional `UPDATE`, not "read, then write".
- **Incoming data is validated.** Every message from the queue and the whole environment are validated by zod schemas; Discord mentions are disabled and names are escaped.
- **79 unit tests and 27 integration tests** on real MariaDB and RabbitMQ in GitHub Actions.

## Contents

- [Features](#features)
- [Architecture](#architecture)
- [How it is protected](#how-it-is-protected)
- [Running](#running)
- [Tests](#tests)
- [Project layout](#project-layout)
- [Documentation](#documentation)
- [Related projects](#related-projects)
- [License](#license)

## Features

- **Reports:** a player writes `/report` in the game, and a ticket appears in Discord with the buttons "Take", "Reply", "Close". The admin's reply reaches the player in the game; if the player is offline, the ticket shows that the reply was not delivered.
- **Statistics:** `/stats [day|week|month]` for admins, the answer is visible only to the caller. Created, closed, open, median and mean time to first reply, the top 5 admins by closed tickets, tickets with no reply for more than an hour. Everything is computed by aggregates in SQL.
- **Feeds:** anticheat alerts (`alert.raised`) go to `DISCORD_ALERTS_CHANNEL_ID` as an embed colored by severity (`details.severity`: `low`, `medium`, `high`), and admin actions (`admin.action`) go to `DISCORD_ADMIN_LOG_CHANNEL_ID`.
- **Account linking:** the player gets a 6-digit code in the game and enters `/link <code>` in Discord; `/unlink` removes the link. The game receives `link.confirmed`. Both commands answer only the caller.

## Architecture

```mermaid
flowchart LR
  Game["ragemp-rp-server<br/>game server"] -->|"bridge.inbox<br/>report.created, alert.raised,<br/>admin.action, link.requested"| MQ{{"RabbitMQ"}}
  MQ -->|"game.inbox<br/>report.reply, report.closed,<br/>link.confirmed"| Game
  MQ -.->|"invalid and rejected"| DLQ[("dead-letters")]
  MQ <--> Bot
  subgraph Bot["Bot (Node.js)"]
    Broker["core/broker.ts<br/>zod schema checks"] --> Modules["modules: reports, stats,<br/>feeds, links"]
    Modules --> DB[("MariaDB")]
    Modules <--> Discord["discord.js<br/>slash commands, buttons, modals"]
  end
```

Each module is split into layers: `*.discord.ts` (Discord handlers), `*.service.ts` (rules), `*.repository.ts` (SQL), `*.view.ts` (embeds and buttons). The message contract and the delivery guarantees are described in [docs/contract.md](docs/contract.md) (in Russian).

## How it is protected

- **At most once in effect.** Delivery is at-least-once, so the handlers are idempotent: the feed is protected by `UNIQUE` on the message id, and a ticket is created once per message.
- **A single-use link code.** The code is redeemed by a conditional `UPDATE`, lives no longer than 10 minutes, and a user gets no more than 5 wrong attempts in 15 minutes.
- **Two admins, one ticket.** A ticket can be taken only by a conditional `UPDATE`; the one who loses the race gets a refusal.
- **Foreign text is harmless.** Names and details from the game are escaped, and mentions (`@everyone`, roles) are disabled.
- **Answers only to the caller.** `/stats`, `/link`, `/unlink` answer ephemerally.
- **A broken message does not block the queue.** A message that fails the schema goes straight to `dead-letters`; a handler error (Discord or the database unavailable) is retried after 5 seconds.

## Running

```bash
cp .env.example .env          # fill in DISCORD_*: the bot token, the ids of the server, channels and the admin role
docker compose up -d          # MariaDB, RabbitMQ (management UI at http://localhost:15672)
npm i
npm run migrate
npm run dev
```

Or everything in containers: `docker compose --profile bot up -d --build` (a multi-stage image, runs as non-root).

## Tests

| Command                    | What it checks                                                         |
| -------------------------- | ---------------------------------------------------------------------- |
| `npm test`                 | 79 unit tests: service rules, message schemas, views                   |
| `npm run test:integration` | 27 tests on real MariaDB and RabbitMQ: duplicates, races, dead-letters |
| `npm run lint`             | ESLint                                                                 |
| `npm run typecheck`        | `tsc`                                                                  |

In CI all of this runs on every push, with the integration tests on MariaDB and RabbitMQ service containers.

## Project layout

<details>
<summary>Folders</summary>

```
src/
  contract/    message schemas (zod): the source of truth for the contract
  core/        config, logger, db, broker (RabbitMQ), command registration
  db/          Kysely schema, migrations, runner
  modules/
    reports/   tickets and replies
    stats/     ticket aggregates
    feeds/     anticheat and admin action feeds
    links/     linking Discord to an account
tests/         unit tests; integration tests on MariaDB and RabbitMQ
docs/          contract.md, interview-notes.md
```

</details>

## Documentation

- [docs/contract.md](docs/contract.md) (in Russian): queues, message format, delivery guarantees.
- [docs/interview-notes.md](docs/interview-notes.md) (in Russian): interview questions for each development phase (broker, reports, statistics, feeds, linking).

## Related projects

- [ragemp-rp-server](https://github.com/ChevvyOkK/ragemp-rp-server): the game server on RAGE MP, the other side of the RabbitMQ bridge.
- [fivem-rp-economy](https://github.com/ChevvyOkK/fivem-rp-economy) and [menyoo-map-converter](https://github.com/ChevvyOkK/menyoo-map-converter): other projects for GTA 5 RP.

## License

[MIT](LICENSE)
