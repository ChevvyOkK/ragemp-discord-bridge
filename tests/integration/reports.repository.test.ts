import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../../src/core/db.js';
import { ReportsRepository } from '../../src/modules/reports/reports.repository.js';
import type { Admin, NewReport } from '../../src/modules/reports/reports.service.js';
import { createTestDb, resetDatabase } from './helpers.js';

const db: Db = createTestDb();
const reports = new ReportsRepository(db);

afterAll(() => db.destroy());
beforeEach(() => resetDatabase(db));

const alice: Admin = { discordId: '100000000000000001', name: 'Alice' };
const bob: Admin = { discordId: '100000000000000002', name: 'Bob' };
const newReport = (): NewReport => ({
  messageId: randomUUID(),
  accountId: 7,
  characterId: 12,
  playerName: 'Alex Morgan',
  text: 'Помогите',
});

describe('ReportsRepository', () => {
  it('creates one report however many times the same message is delivered, even at once', async () => {
    const message = newReport();
    const created = await Promise.all(Array.from({ length: 5 }, () => reports.create(message)));

    expect(new Set(created.map((report) => report.id)).size).toBe(1);
    expect(await db.selectFrom('reports').select('id').execute()).toHaveLength(1);
  });

  it('lets exactly one of two admins take a report when both click at the same moment', async () => {
    const { id } = await reports.create(newReport());
    const now = new Date();

    const results = await Promise.all([reports.claim(id, alice, now), reports.claim(id, bob, now)]);

    expect(results.filter(Boolean)).toHaveLength(1);
    const winner = results[0] ? alice : bob;
    expect((await reports.find(id))?.claimedBy).toEqual(winner);
  });

  it('accepts a reply only from the admin holding the report and keeps the first reply time', async () => {
    const { id } = await reports.create(newReport());
    await reports.claim(id, alice, new Date());
    const first = new Date('2026-12-01T12:00:00Z');

    expect(await reports.addReply(id, bob, 'не мой', first)).toBe(false);
    expect(await reports.addReply(id, alice, 'первый', first)).toBe(true);
    expect(await reports.addReply(id, alice, 'второй', new Date('2026-12-01T12:05:00Z'))).toBe(true);

    expect((await reports.find(id))?.firstReplyAt).toEqual(first);
    expect((await reports.replies(id)).map((reply) => reply.text)).toEqual(['первый', 'второй']);
  });

  it('closes once and refuses replies after that', async () => {
    const { id } = await reports.create(newReport());
    await reports.claim(id, alice, new Date());

    expect(await reports.close(id, bob, new Date())).toBe(true);
    expect(await reports.close(id, alice, new Date())).toBe(false);
    expect(await reports.addReply(id, alice, 'поздно', new Date())).toBe(false);
  });

  it('marks only the latest reply as undelivered', async () => {
    const { id } = await reports.create(newReport());
    await reports.claim(id, alice, new Date());
    await reports.addReply(id, alice, 'первый', new Date());
    await reports.addReply(id, alice, 'второй', new Date());

    await reports.markLastReplyUndelivered(id);

    expect((await reports.replies(id)).map((reply) => reply.delivered)).toEqual([true, false]);
  });
});
