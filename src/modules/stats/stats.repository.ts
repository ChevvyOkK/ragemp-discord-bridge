import { sql } from 'kysely';
import type { Db } from '../../core/db.js';
import type { Aggregates, AdminStats, StatsStore, Window } from './stats.service.js';

const TOP_ADMINS = 5;

// Seconds from creation to the first admin reply. NULL while there is no reply, so AVG skips those rows.
const firstReplySeconds = sql`TIMESTAMPDIFF(SECOND, created_at, first_reply_at)`;

export class StatsRepository implements StatsStore {
  constructor(private readonly db: Db) {}

  async aggregates({ since, until }: Window): Promise<Aggregates> {
    const [created, closed, median, topAdmins] = await Promise.all([
      this.db
        .selectFrom('reports')
        .select([
          sql<string>`COUNT(*)`.as('created'),
          sql<string | null>`SUM(status <> 'closed')`.as('open'),
          sql<string | null>`AVG(${firstReplySeconds})`.as('avg'),
        ])
        .where('created_at', '>=', since)
        .where('created_at', '<=', until)
        .executeTakeFirstOrThrow(),
      this.db
        .selectFrom('reports')
        .select(sql<string>`COUNT(*)`.as('closed'))
        .where('closed_at', '>=', since)
        .where('closed_at', '<=', until)
        .executeTakeFirstOrThrow(),
      // PERCENTILE_CONT is a window function in MariaDB: it yields the same value on every row,
      // so one row is enough. No rows (no replies in the window) means no median.
      this.db
        .selectFrom('reports')
        .select(
          sql<string>`PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY ${firstReplySeconds}) OVER ()`.as('median'),
        )
        .where('created_at', '>=', since)
        .where('created_at', '<=', until)
        .where('first_reply_at', 'is not', null)
        .limit(1)
        .executeTakeFirst(),
      this.topAdmins({ since, until }),
    ]);

    return {
      created: Number(created.created),
      closed: Number(closed.closed),
      open: Number(created.open ?? 0),
      avgFirstReplySeconds: created.avg === null ? null : Number(created.avg),
      medianFirstReplySeconds: median ? Number(median.median) : null,
      topAdmins,
    };
  }

  async countUnanswered(olderThan: Date): Promise<number> {
    const row = await this.db
      .selectFrom('reports')
      .select(sql<string>`COUNT(*)`.as('count'))
      .where('status', '!=', 'closed')
      .where('first_reply_at', 'is', null)
      .where('created_at', '<', olderThan)
      .executeTakeFirstOrThrow();
    return Number(row.count);
  }

  // A closed ticket is credited to the admin who took it: any admin can close, but the closer's
  // Discord id isn't stored, only their name.
  private async topAdmins({ since, until }: Window): Promise<AdminStats[]> {
    const rows = await this.db
      .selectFrom('reports')
      .select([
        'claimed_by_discord_id',
        sql<string>`COUNT(*)`.as('closed'),
        sql<string>`(SELECT COUNT(*) FROM report_replies r
          WHERE r.author_discord_id = reports.claimed_by_discord_id
            AND r.created_at >= ${since} AND r.created_at <= ${until})`.as('replies'),
      ])
      .where('status', '=', 'closed')
      .where('claimed_by_discord_id', 'is not', null)
      .where('closed_at', '>=', since)
      .where('closed_at', '<=', until)
      .groupBy('claimed_by_discord_id')
      .orderBy('closed', 'desc')
      .orderBy('claimed_by_discord_id')
      .limit(TOP_ADMINS)
      .execute();
    return rows.map((row) => ({
      discordId: row.claimed_by_discord_id ?? '',
      closed: Number(row.closed),
      replies: Number(row.replies),
    }));
  }
}
