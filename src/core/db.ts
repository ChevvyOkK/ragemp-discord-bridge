import { Kysely, MysqlDialect } from 'kysely';
import { createPool } from 'mysql2';
import type { Database } from '../db/schema.js';
import type { DbConfig } from './config.js';

export type Db = Kysely<Database>;

export function createDb(config: DbConfig): Db {
  const pool = createPool({
    host: config.host,
    port: config.port,
    database: config.database,
    user: config.user,
    password: config.password,
    connectionLimit: 5,
    charset: 'utf8mb4',
    // JS Date <-> DATETIME in UTC regardless of the host's timezone.
    timezone: 'Z',
  });
  // Same for SQL-side defaults like CURRENT_TIMESTAMP.
  pool.on('connection', (connection) => {
    connection.query("SET time_zone = '+00:00'");
  });

  return new Kysely<Database>({ dialect: new MysqlDialect({ pool }) });
}

// MariaDB error 1062: an INSERT violated a UNIQUE index.
export function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 'ER_DUP_ENTRY';
}
