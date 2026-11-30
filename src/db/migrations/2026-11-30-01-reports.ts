import { sql, type Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';

const TABLE_OPTIONS = sql`ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

export const reportsMigration: Migration = {
  async up(db: Kysely<unknown>) {
    await db.schema
      .createTable('reports')
      .addColumn('id', 'integer', (col) => col.unsigned().autoIncrement().primaryKey())
      // Id of the broker message that created the report. UNIQUE makes a redelivered message a no-op.
      .addColumn('message_id', 'char(36)', (col) => col.notNull().unique())
      .addColumn('account_id', 'integer', (col) => col.unsigned().notNull())
      .addColumn('character_id', 'integer', (col) => col.unsigned().notNull())
      .addColumn('player_name', 'varchar(64)', (col) => col.notNull())
      .addColumn('text', 'varchar(500)', (col) => col.notNull())
      .addColumn('status', sql`enum('open', 'claimed', 'closed')`, (col) => col.notNull().defaultTo('open'))
      // Discord snowflakes are 64-bit numbers; kept as text, like discord.js does.
      .addColumn('discord_message_id', 'varchar(20)')
      .addColumn('claimed_by_discord_id', 'varchar(20)')
      .addColumn('claimed_by_name', 'varchar(64)')
      .addColumn('claimed_at', 'datetime')
      .addColumn('first_reply_at', 'datetime')
      .addColumn('closed_by_name', 'varchar(64)')
      .addColumn('closed_at', 'datetime')
      .addColumn('created_at', 'datetime', (col) => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
      .modifyEnd(TABLE_OPTIONS)
      .execute();

    // Ticket stats group by the admin who took the report.
    await db.schema
      .createIndex('reports_claimed_by')
      .on('reports')
      .columns(['claimed_by_discord_id', 'closed_at'])
      .execute();

    await db.schema
      .createTable('report_replies')
      .addColumn('id', 'integer', (col) => col.unsigned().autoIncrement().primaryKey())
      .addColumn('report_id', 'integer', (col) => col.unsigned().notNull())
      .addColumn('author_discord_id', 'varchar(20)', (col) => col.notNull())
      .addColumn('author_name', 'varchar(64)', (col) => col.notNull())
      .addColumn('text', 'varchar(500)', (col) => col.notNull())
      // Set to false when the game reports that the player was offline.
      .addColumn('delivered', 'boolean', (col) => col.notNull().defaultTo(true))
      .addColumn('created_at', 'datetime', (col) => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
      .addForeignKeyConstraint('report_replies_report_fk', ['report_id'], 'reports', ['id'], (fk) =>
        fk.onDelete('cascade'),
      )
      .modifyEnd(TABLE_OPTIONS)
      .execute();
  },

  async down(db: Kysely<unknown>) {
    await db.schema.dropTable('report_replies').execute();
    await db.schema.dropTable('reports').execute();
  },
};
