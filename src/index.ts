import 'dotenv/config';
import { Client, Events, GatewayIntentBits } from 'discord.js';
import { sql } from 'kysely';
import { QUEUES, toBridgeMessage, type ToBridgeMessage } from './contract/messages.js';
import { connectBroker, publishToGame } from './core/broker.js';
import { publishCommands } from './core/commands.js';
import { loadConfig } from './core/config.js';
import { createDb } from './core/db.js';
import { logger } from './core/logger.js';
import { registerFeeds } from './modules/feeds/feeds.discord.js';
import { FeedsRepository } from './modules/feeds/feeds.repository.js';
import { FeedsService } from './modules/feeds/feeds.service.js';
import { registerLinks } from './modules/links/links.discord.js';
import { LinksRepository } from './modules/links/links.repository.js';
import { LinksService } from './modules/links/links.service.js';
import { linkCommand, unlinkCommand } from './modules/links/links.view.js';
import { registerReports } from './modules/reports/reports.discord.js';
import { ReportsRepository } from './modules/reports/reports.repository.js';
import { ReportsService } from './modules/reports/reports.service.js';
import { registerStats } from './modules/stats/stats.discord.js';
import { StatsRepository } from './modules/stats/stats.repository.js';
import { StatsService } from './modules/stats/stats.service.js';
import { statsCommand } from './modules/stats/stats.view.js';

const config = loadConfig(process.env);
logger.level = config.logLevel;

const db = createDb(config.db);
await sql`select 1`.execute(db);
logger.info('MariaDB connected');

const broker = await connectBroker(config.amqpUrl, logger);
logger.info('RabbitMQ connected');

// Guilds only: the bot reads no message content, it works through slash commands and buttons.
const discord = new Client({ intents: [GatewayIntentBits.Guilds] });

// Composition root: every dependency is created here and passed in explicitly.
const reportsService = new ReportsService(new ReportsRepository(db), {
  sendReply: (report, adminName, text) =>
    publishToGame(broker, 'report.reply', {
      reportId: report.id,
      characterId: report.characterId,
      adminName,
      text,
    }),
  sendClosed: (report, adminName) =>
    publishToGame(broker, 'report.closed', {
      reportId: report.id,
      characterId: report.characterId,
      adminName,
    }),
});
const reports = registerReports(discord, reportsService, config.discord, logger);
registerStats(discord, new StatsService(new StatsRepository(db)), config.discord, logger);

const feeds = registerFeeds(discord, new FeedsService(new FeedsRepository(db)), config.discord);
const links = new LinksService(new LinksRepository(db), {
  sendConfirmed: (link, discordTag) =>
    publishToGame(broker, 'link.confirmed', { accountId: link.accountId, discordTag }),
});
registerLinks(discord, links, logger);

// The message type decides the handler. A switch over the contract's union: TypeScript narrows
// `message.payload` in each branch.
async function route(message: ToBridgeMessage): Promise<void> {
  switch (message.type) {
    case 'report.created':
      return reports.onReportCreated(message);
    case 'report.reply_undelivered':
      return reports.onReplyUndelivered(message.payload.reportId);
    case 'alert.raised':
      return feeds.onAlert(message);
    case 'admin.action':
      return feeds.onAdminAction(message);
    case 'link.requested':
      return links.receive({
        messageId: message.id,
        code: message.payload.code,
        accountId: message.payload.accountId,
        expiresAt: new Date(message.payload.expiresAt),
      });
  }
}

discord.once(Events.ClientReady, (client) => {
  logger.info(`Discord ready as ${client.user.tag}`);
  publishCommands(client, config.discord, [
    statsCommand.toJSON(),
    linkCommand.toJSON(),
    unlinkCommand.toJSON(),
  ]).catch((err: unknown) => logger.error({ err }, 'Publishing slash commands failed'));
  // Consume only once Discord is ready: handlers post to channels.
  void broker.consume(QUEUES.toBridge, toBridgeMessage, route);
});
await discord.login(config.discord.token);

// Docker sends SIGTERM on stop: finish the message in hand and close connections instead of being killed.
async function shutdown(signal: string): Promise<void> {
  logger.info(`${signal} received, shutting down`);
  await broker.close();
  await discord.destroy();
  await db.destroy();
  process.exit(0);
}
process.once('SIGTERM', () => void shutdown('SIGTERM'));
process.once('SIGINT', () => void shutdown('SIGINT'));
