import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../../src/core/db.js';
import { StatsRepository } from '../../src/modules/stats/stats.repository.js';
import { StatsService } from '../../src/modules/stats/stats.service.js';
import { createTestDb, resetDatabase } from './helpers.js';

const db: Db = createTestDb();
const service = new StatsService(new StatsRepository(db), () => NOW);

afterAll(() => db.destroy());
beforeEach(() => resetDatabase(db));

const NOW = new Date('2026-12-01T12:00:00Z');
const ALICE = '100000000000000001';
const BOB = '100000000000000002';
const at = (iso: string) => new Date(`${iso}Z`);

interface Seed {
  created: string;
  status?: 'open' | 'claimed' | 'closed';
  claimedBy?: string;
  firstReply?: string;
  closed?: string;
}

async function seed(report: Seed): Promise<number> {
  const result = await db
    .insertInto('reports')
    .values({
      message_id: randomUUID(),
      account_id: 1,
      character_id: 1,
      player_name: 'Alex Morgan',
      text: 'Помогите',
      status: report.status ?? 'open',
      claimed_by_discord_id: report.claimedBy ?? null,
      claimed_by_name: report.claimedBy ? 'Admin' : null,
      created_at: at(report.created),
      first_reply_at: report.firstReply ? at(report.firstReply) : null,
      closed_at: report.closed ? at(report.closed) : null,
    })
    .executeTakeFirstOrThrow();
  return Number(result.insertId);
}

const reply = (reportId: number, authorId: string, created: string) =>
  db
    .insertInto('report_replies')
    .values({
      report_id: reportId,
      author_discord_id: authorId,
      author_name: 'Admin',
      text: '.',
      created_at: at(created),
    })
    .execute();

// "Week" below is 2026-11-24T12:00 .. 2026-12-01T12:00.
async function seedWeek(): Promise<void> {
  // Replies after 10, 30 and 60 minutes: median 30 min, average 33m20s.
  const a = await seed({
    created: '2026-11-30T10:00:00',
    status: 'closed',
    claimedBy: ALICE,
    firstReply: '2026-11-30T10:10:00',
    closed: '2026-11-30T11:00:00',
  });
  const b = await seed({
    created: '2026-11-30T11:00:00',
    status: 'closed',
    claimedBy: ALICE,
    firstReply: '2026-11-30T11:30:00',
    closed: '2026-12-01T09:00:00',
  });
  const c = await seed({
    created: '2026-11-29T09:00:00',
    status: 'closed',
    claimedBy: ALICE,
    firstReply: '2026-11-29T10:00:00',
    closed: '2026-11-29T12:00:00',
  });
  // Created before the week but closed inside it: counts as closed, not as created.
  const d = await seed({
    created: '2026-11-20T09:00:00',
    status: 'closed',
    claimedBy: BOB,
    firstReply: '2026-11-20T11:00:00',
    closed: '2026-11-30T20:00:00',
  });
  // Open for two hours without a reply, and one created 30 minutes ago.
  await seed({ created: '2026-12-01T10:00:00', status: 'claimed', claimedBy: BOB });
  await seed({ created: '2026-12-01T11:30:00' });
  // Created exactly at the start of the week: the boundary is inclusive.
  await seed({ created: '2026-11-24T12:00:00' });

  await reply(a, ALICE, '2026-11-30T10:10:00');
  await reply(b, ALICE, '2026-11-30T11:30:00');
  await reply(c, ALICE, '2026-11-29T10:00:00');
  await reply(d, BOB, '2026-11-30T19:00:00');
  // Before the week: not counted.
  await reply(d, BOB, '2026-11-20T11:00:00');
}

describe('StatsRepository', () => {
  it('counts created, closed and open tickets in the week', async () => {
    await seedWeek();
    const stats = await service.report('week');

    expect(stats.created).toBe(6);
    expect(stats.closed).toBe(4);
    expect(stats.open).toBe(3);
  });

  it('computes the median and the average time to the first reply in SQL', async () => {
    await seedWeek();
    const stats = await service.report('week');

    expect(stats.medianFirstReplySeconds).toBe(30 * 60);
    expect(stats.avgFirstReplySeconds).toBeCloseTo(2000, 0);
  });

  it('ranks admins by closed tickets with their replies in the period', async () => {
    await seedWeek();
    const stats = await service.report('week');

    expect(stats.topAdmins).toEqual([
      { discordId: ALICE, closed: 3, replies: 3 },
      { discordId: BOB, closed: 1, replies: 1 },
    ]);
  });

  it('returns only the five best admins', async () => {
    for (let i = 1; i <= 7; i++) {
      await seed({
        created: '2026-11-30T10:00:00',
        status: 'closed',
        claimedBy: `10000000000000010${i}`,
        closed: '2026-11-30T11:00:00',
      });
    }
    expect((await service.report('week')).topAdmins).toHaveLength(5);
  });

  it('counts tickets without a reply older than an hour, regardless of the period', async () => {
    await seedWeek();
    await seed({ created: '2026-10-01T10:00:00' });

    // The two-hour-old one, the week-boundary one and the October one; not the 30-minute one.
    expect((await service.report('day')).unanswered).toBe(3);
  });

  it('narrows everything to the day window', async () => {
    await seedWeek();
    const stats = await service.report('day');

    // Day: 2026-11-30T12:00 .. 2026-12-01T12:00. Only the two recent tickets were created in it,
    // and b and d were closed in it.
    expect(stats.created).toBe(2);
    expect(stats.closed).toBe(2);
    expect(stats.medianFirstReplySeconds).toBeNull();
    expect(stats.topAdmins).toEqual([
      { discordId: ALICE, closed: 1, replies: 0 },
      { discordId: BOB, closed: 1, replies: 1 },
    ]);
  });

  it('returns zeros and nulls when there are no tickets', async () => {
    expect(await service.report('month')).toEqual({
      period: 'month',
      created: 0,
      closed: 0,
      open: 0,
      avgFirstReplySeconds: null,
      medianFirstReplySeconds: null,
      topAdmins: [],
      unanswered: 0,
    });
  });
});
