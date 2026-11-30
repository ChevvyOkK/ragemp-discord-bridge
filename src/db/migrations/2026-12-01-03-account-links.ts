import { sql, type Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';

const TABLE_OPTIONS = sql`ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

export const accountLinksMigration: Migration = {
  async up(db: Kysely<unknown>) {
    await db.schema
      .createTable('link_codes')
      .addColumn('id', 'integer', (col) => col.unsigned().autoIncrement().primaryKey())
      .addColumn('message_id', 'char(36)', (col) => col.notNull().unique())
      // Not UNIQUE: the game picks codes at random, two active accounts can occasionally get the same one.
      .addColumn('code', 'char(6)', (col) => col.notNull())
      .addColumn('account_id', 'integer', (col) => col.unsigned().notNull())
      .addColumn('expires_at', 'datetime', (col) => col.notNull())
      // Set by the single conditional UPDATE that redeems the code.
      .addColumn('used_at', 'datetime')
      .addColumn('created_at', 'datetime', (col) => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
      .modifyEnd(TABLE_OPTIONS)
      .execute();
    await db.schema.createIndex('link_codes_code').on('link_codes').column('code').execute();

    // One Discord user per account and one account per Discord user, enforced by the database.
    // The index names matter: the repository tells the two violations apart by them.
    await db.schema
      .createTable('account_links')
      .addColumn('id', 'integer', (col) => col.unsigned().autoIncrement().primaryKey())
      .addColumn('account_id', 'integer', (col) => col.unsigned().notNull())
      .addColumn('discord_id', 'varchar(20)', (col) => col.notNull())
      .addColumn('created_at', 'datetime', (col) => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
      .addUniqueConstraint('account_links_account_unique', ['account_id'])
      .addUniqueConstraint('account_links_discord_unique', ['discord_id'])
      .modifyEnd(TABLE_OPTIONS)
      .execute();
  },

  async down(db: Kysely<unknown>) {
    await db.schema.dropTable('account_links').execute();
    await db.schema.dropTable('link_codes').execute();
  },
};
