import { sql, type Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';

export const feedPostsMigration: Migration = {
  async up(db: Kysely<unknown>) {
    await db.schema
      .createTable('feed_posts')
      .addColumn('id', 'integer', (col) => col.unsigned().autoIncrement().primaryKey())
      // Id of the broker message. UNIQUE makes a redelivered alert or audit entry a no-op.
      .addColumn('message_id', 'char(36)', (col) => col.notNull().unique())
      .addColumn('kind', sql`enum('alert', 'admin_action')`, (col) => col.notNull())
      // NULL until the post succeeded: a redelivery after a Discord failure posts, after a success skips.
      .addColumn('discord_message_id', 'varchar(20)')
      .addColumn('created_at', 'datetime', (col) => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
      .modifyEnd(sql`ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`)
      .execute();
  },

  async down(db: Kysely<unknown>) {
    await db.schema.dropTable('feed_posts').execute();
  },
};
