import 'dotenv/config';
import amqp from 'amqplib';
import { loadDbConfig, type DbConfig } from '../../src/core/config.js';
import { createDb, type Db } from '../../src/core/db.js';
import { QUEUES } from '../../src/contract/messages.js';

export function testDbConfig(): DbConfig {
  const db = loadDbConfig({ ...process.env, DB_NAME: process.env.TEST_DB_NAME ?? 'bridge_test' });
  // These tests delete rows: refuse to run against anything that isn't clearly a test database.
  if (!db.database.endsWith('_test')) {
    throw new Error(`Integration tests need a database named *_test, got "${db.database}"`);
  }
  return db;
}

export function createTestDb(): Db {
  return createDb(testDbConfig());
}

export function amqpUrl(): string {
  const url = process.env.AMQP_URL;
  if (!url) throw new Error('AMQP_URL is not set');
  return url;
}

/** Empties the bot's queues and the dead-letter queue, so every test starts from nothing. */
export async function purgeQueues(): Promise<void> {
  const connection = await amqp.connect(amqpUrl());
  const channel = await connection.createChannel();
  for (const queue of [...Object.values(QUEUES), 'dead-letters']) {
    await channel.checkQueue(queue).then(
      () => channel.purgeQueue(queue),
      () => undefined,
    );
  }
  await connection.close();
}

// Children first: foreign keys forbid deleting a parent row that still has children.
export async function resetDatabase(db: Db): Promise<void> {
  await db.deleteFrom('report_replies').execute();
  await db.deleteFrom('reports').execute();
  await db.deleteFrom('feed_posts').execute();
  await db.deleteFrom('link_codes').execute();
  await db.deleteFrom('account_links').execute();
}
