import { Migrator } from 'kysely/migration';
import type { Db } from '../core/db.js';
import { migrations } from './migrations/index.js';

// Shared by the migrate CLI (also run by the Docker image on start) and the integration test setup.
export function createMigrator(db: Db): Migrator {
  return new Migrator({ db, provider: { getMigrations: async () => migrations } });
}
