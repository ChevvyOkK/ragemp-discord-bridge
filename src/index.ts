import 'dotenv/config';
import { Client, Events, GatewayIntentBits } from 'discord.js';
import { sql } from 'kysely';
import { connectBroker } from './core/broker.js';
import { loadConfig } from './core/config.js';
import { createDb } from './core/db.js';
import { logger } from './core/logger.js';

const config = loadConfig(process.env);
logger.level = config.logLevel;

const db = createDb(config.db);
await sql`select 1`.execute(db);
logger.info('MariaDB connected');

const broker = await connectBroker(config.amqpUrl, logger);
logger.info('RabbitMQ connected');

// Guilds only: the bot reads no message content, it works through slash commands and buttons.
const discord = new Client({ intents: [GatewayIntentBits.Guilds] });
discord.once(Events.ClientReady, (client) => logger.info(`Discord ready as ${client.user.tag}`));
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
