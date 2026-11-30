import type { Migration } from 'kysely/migration';
import { reportsMigration } from './2026-11-30-01-reports.js';
import { accountLinksMigration } from './2026-12-01-03-account-links.js';
import { feedPostsMigration } from './2026-12-01-02-feed-posts.js';
import { statsIndexesMigration } from './2026-12-01-01-stats-indexes.js';

// Explicit registry instead of Kysely's FileMigrationProvider: no dynamic import() of file paths,
// so it works the same from tsx, from the compiled dist/ and inside the Docker image.
// Kysely applies migrations in key order, so keys are prefixed with a sortable date.
export const migrations: Record<string, Migration> = {
  '2026-11-30-01-reports': reportsMigration,
  '2026-12-01-01-stats-indexes': statsIndexesMigration,
  '2026-12-01-02-feed-posts': feedPostsMigration,
  '2026-12-01-03-account-links': accountLinksMigration,
};
