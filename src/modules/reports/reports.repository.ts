import type { Selectable } from 'kysely';
import { isDuplicateKeyError, type Db } from '../../core/db.js';
import type { ReportsTable } from '../../db/schema.js';
import type { Admin, NewReport, Reply, Report, ReportStore } from './reports.service.js';

export class ReportsRepository implements ReportStore {
  constructor(private readonly db: Db) {}

  // Insert-and-catch on the UNIQUE message_id instead of "SELECT, then INSERT": a message redelivered
  // while the first delivery is still being processed can't create a second report.
  async create(report: NewReport): Promise<Report> {
    try {
      await this.db
        .insertInto('reports')
        .values({
          message_id: report.messageId,
          account_id: report.accountId,
          character_id: report.characterId,
          player_name: report.playerName,
          text: report.text,
        })
        .execute();
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err;
    }
    const row = await this.db
      .selectFrom('reports')
      .selectAll()
      .where('message_id', '=', report.messageId)
      .executeTakeFirstOrThrow();
    return toReport(row);
  }

  async find(id: number): Promise<Report | undefined> {
    const row = await this.db.selectFrom('reports').selectAll().where('id', '=', id).executeTakeFirst();
    return row && toReport(row);
  }

  async replies(id: number): Promise<Reply[]> {
    const rows = await this.db
      .selectFrom('report_replies')
      .select(['author_name', 'text', 'delivered', 'created_at'])
      .where('report_id', '=', id)
      .orderBy('id')
      .execute();
    return rows.map((row) => ({
      authorName: row.author_name,
      text: row.text,
      delivered: Boolean(row.delivered),
      createdAt: row.created_at,
    }));
  }

  async attachDiscordMessage(id: number, discordMessageId: string): Promise<void> {
    await this.db
      .updateTable('reports')
      .set({ discord_message_id: discordMessageId })
      .where('id', '=', id)
      .execute();
  }

  async claim(id: number, admin: Admin, at: Date): Promise<boolean> {
    const result = await this.db
      .updateTable('reports')
      .set({
        status: 'claimed',
        claimed_by_discord_id: admin.discordId,
        claimed_by_name: admin.name,
        claimed_at: at,
      })
      .where('id', '=', id)
      .where('status', '=', 'open')
      .executeTakeFirst();
    return result.numUpdatedRows > 0n;
  }

  // The UPDATE checks the claim and records the first reply time in one statement; the reply row is
  // inserted only if that statement matched, both in one transaction.
  addReply(id: number, admin: Admin, text: string, at: Date): Promise<boolean> {
    return this.db.transaction().execute(async (trx) => {
      const result = await trx
        .updateTable('reports')
        .set((eb) => ({ first_reply_at: eb.fn.coalesce('first_reply_at', eb.val(at)) }))
        .where('id', '=', id)
        .where('status', '=', 'claimed')
        .where('claimed_by_discord_id', '=', admin.discordId)
        .executeTakeFirst();
      if (result.numUpdatedRows === 0n) return false;

      await trx
        .insertInto('report_replies')
        .values({ report_id: id, author_discord_id: admin.discordId, author_name: admin.name, text })
        .execute();
      return true;
    });
  }

  async close(id: number, admin: Admin, at: Date): Promise<boolean> {
    const result = await this.db
      .updateTable('reports')
      .set({ status: 'closed', closed_by_name: admin.name, closed_at: at })
      .where('id', '=', id)
      .where('status', '!=', 'closed')
      .executeTakeFirst();
    return result.numUpdatedRows > 0n;
  }

  async markLastReplyUndelivered(id: number): Promise<void> {
    await this.db
      .updateTable('report_replies')
      .set({ delivered: false })
      .where('report_id', '=', id)
      .orderBy('id', 'desc')
      .limit(1)
      .execute();
  }
}

function toReport(row: Selectable<ReportsTable>): Report {
  return {
    id: row.id,
    messageId: row.message_id,
    accountId: row.account_id,
    characterId: row.character_id,
    playerName: row.player_name,
    text: row.text,
    status: row.status,
    discordMessageId: row.discord_message_id,
    claimedBy:
      row.claimed_by_discord_id && row.claimed_by_name
        ? { discordId: row.claimed_by_discord_id, name: row.claimed_by_name }
        : null,
    claimedAt: row.claimed_at,
    firstReplyAt: row.first_reply_at,
    closedByName: row.closed_by_name,
    closedAt: row.closed_at,
    createdAt: row.created_at,
  };
}
