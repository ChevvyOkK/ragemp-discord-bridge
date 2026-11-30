import type { Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';

export const statsIndexesMigration: Migration = {
  async up(db: Kysely<unknown>) {
    // /stats filters tickets by a time window: created_at for created/open/response time,
    // closed_at for closed counts.
    await db.schema.createIndex('reports_created_at').on('reports').column('created_at').execute();
    await db.schema.createIndex('reports_closed_at').on('reports').column('closed_at').execute();
    // Per-admin reply counts look replies up by author inside the window.
    await db.schema
      .createIndex('report_replies_author')
      .on('report_replies')
      .columns(['author_discord_id', 'created_at'])
      .execute();
  },

  async down(db: Kysely<unknown>) {
    await db.schema.dropIndex('report_replies_author').on('report_replies').execute();
    await db.schema.dropIndex('reports_closed_at').on('reports').execute();
    await db.schema.dropIndex('reports_created_at').on('reports').execute();
  },
};
