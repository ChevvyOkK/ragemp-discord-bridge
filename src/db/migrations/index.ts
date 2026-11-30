import type { Migration } from 'kysely/migration';

// Explicit registry instead of Kysely's FileMigrationProvider: no dynamic import() of file paths,
// so it works the same from tsx, from the compiled dist/ and inside the Docker image.
// Kysely applies migrations in key order, so keys are prefixed with a sortable date.
export const migrations: Record<string, Migration> = {};
