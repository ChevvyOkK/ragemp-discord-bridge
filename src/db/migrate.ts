import 'dotenv/config';
import { loadDbConfig } from '../core/config.js';
import { createDb } from '../core/db.js';
import { logger } from '../core/logger.js';
import { createMigrator } from './migrator.js';

const direction = process.argv[2];
if (direction !== 'up' && direction !== 'down') {
  logger.error('Usage: migrate up|down');
  process.exit(1);
}

const db = createDb(loadDbConfig(process.env));
const migrator = createMigrator(db);

try {
  const { error, results } =
    direction === 'up' ? await migrator.migrateToLatest() : await migrator.migrateDown();
  for (const result of results ?? []) {
    logger.info(`${result.direction} ${result.migrationName}: ${result.status}`);
  }
  if (results?.length === 0) logger.info('Nothing to migrate');
  if (error) throw error;
} catch (err) {
  logger.error({ err }, 'Migration failed');
  process.exitCode = 1;
} finally {
  await db.destroy();
}
