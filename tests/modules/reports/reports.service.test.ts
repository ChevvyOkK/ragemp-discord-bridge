import { beforeEach, describe, expect, it } from 'vitest';
import {
  ReportsService,
  type Admin,
  type GameOutbox,
  type NewReport,
  type Reply,
  type Report,
  type ReportStore,
} from '../../../src/modules/reports/reports.service.js';

// Same conditional semantics as the SQL in ReportsRepository; concurrency itself is tested on MariaDB.
class InMemoryReports implements ReportStore {
  readonly reports = new Map<number, Report>();
  readonly replyLog = new Map<number, Reply[]>();

  async create(report: NewReport) {
    const existing = [...this.reports.values()].find((r) => r.messageId === report.messageId);
    if (existing) return existing;
    const created: Report = {
      ...report,
      id: this.reports.size + 1,
      status: 'open',
      discordMessageId: null,
      claimedBy: null,
      claimedAt: null,
      firstReplyAt: null,
      closedByName: null,
      closedAt: null,
      createdAt: new Date(0),
    };
    this.reports.set(created.id, created);
    return created;
  }
  async find(id: number) {
    const report = this.reports.get(id);
    return report && { ...report };
  }
  async replies(id: number) {
    return this.replyLog.get(id) ?? [];
  }
  async attachDiscordMessage(id: number, discordMessageId: string) {
    this.reports.get(id)!.discordMessageId = discordMessageId;
  }
  async claim(id: number, admin: Admin, at: Date) {
    const report = this.reports.get(id);
    if (report?.status !== 'open') return false;
    Object.assign(report, { status: 'claimed', claimedBy: admin, claimedAt: at });
    return true;
  }
  async addReply(id: number, admin: Admin, text: string, at: Date) {
    const report = this.reports.get(id);
    if (report?.status !== 'claimed' || report.claimedBy?.discordId !== admin.discordId) return false;
    report.firstReplyAt ??= at;
    this.replyLog.set(id, [
      ...(this.replyLog.get(id) ?? []),
      { authorName: admin.name, text, delivered: true, createdAt: at },
    ]);
    return true;
  }
  async close(id: number, admin: Admin, at: Date) {
    const report = this.reports.get(id);
    if (!report || report.status === 'closed') return false;
    Object.assign(report, { status: 'closed', closedByName: admin.name, closedAt: at });
    return true;
  }
  async markLastReplyUndelivered(id: number) {
    const last = this.replyLog.get(id)?.at(-1);
    if (last) last.delivered = false;
  }
}

class FakeOutbox implements GameOutbox {
  readonly sent: string[] = [];
  async sendReply(report: Report, adminName: string, text: string) {
    this.sent.push(`reply #${report.id} ${adminName}: ${text}`);
  }
  async sendClosed(report: Report, adminName: string) {
    this.sent.push(`closed #${report.id} ${adminName}`);
  }
}

const alice: Admin = { discordId: '111', name: 'Alice' };
const bob: Admin = { discordId: '222', name: 'Bob' };
const newReport: NewReport = {
  messageId: '0b6f7c4e-58a8-4e23-9a1a-3d3c2b6f0e11',
  accountId: 7,
  characterId: 12,
  playerName: 'Alex Morgan',
  text: 'Помогите',
};

describe('ReportsService', () => {
  let store: InMemoryReports;
  let outbox: FakeOutbox;
  let reports: ReportsService;
  let id: number;

  beforeEach(async () => {
    store = new InMemoryReports();
    outbox = new FakeOutbox();
    reports = new ReportsService(store, outbox, () => new Date('2026-12-01T12:00:00Z'));
    id = (await reports.receive(newReport)).id;
  });

  it('turns a redelivered message into the same report, not a second one', async () => {
    const again = await reports.receive(newReport);
    expect(again.id).toBe(id);
    expect(store.reports.size).toBe(1);
  });

  describe('claim', () => {
    it('gives an open report to the admin', async () => {
      const result = await reports.claim(id, alice);
      expect(result).toMatchObject({ ok: true, report: { status: 'claimed', claimedBy: alice } });
    });

    it('lets the same admin press "take" again', async () => {
      await reports.claim(id, alice);
      expect((await reports.claim(id, alice)).ok).toBe(true);
    });

    it('refuses a report another admin already took', async () => {
      await reports.claim(id, alice);
      expect(await reports.claim(id, bob)).toEqual({ ok: false, error: 'claimed_by_other' });
    });

    it('refuses a closed or unknown report', async () => {
      await reports.close(id, alice);
      expect(await reports.claim(id, bob)).toEqual({ ok: false, error: 'closed' });
      expect(await reports.claim(999, bob)).toEqual({ ok: false, error: 'not_found' });
    });
  });

  describe('reply', () => {
    it('requires the report to be taken first', async () => {
      expect(await reports.reply(id, alice, 'Привет')).toEqual({ ok: false, error: 'not_claimed' });
      expect(outbox.sent).toEqual([]);
    });

    it('stores the reply, records the first reply time and sends it to the game', async () => {
      await reports.claim(id, alice);
      const result = await reports.reply(id, alice, 'Разберёмся');

      expect(result).toMatchObject({ ok: true, report: { firstReplyAt: new Date('2026-12-01T12:00:00Z') } });
      expect(outbox.sent).toEqual([`reply #${id} Alice: Разберёмся`]);
    });

    it('lets only the admin who took the report answer', async () => {
      await reports.claim(id, alice);
      expect(await reports.reply(id, bob, 'Я тоже')).toEqual({ ok: false, error: 'claimed_by_other' });
      expect(outbox.sent).toEqual([]);
    });
  });

  describe('close', () => {
    it('lets any admin close and tells the game', async () => {
      await reports.claim(id, alice);
      expect(await reports.close(id, bob)).toMatchObject({
        ok: true,
        report: { status: 'closed', closedByName: 'Bob' },
      });
      expect(outbox.sent).toEqual([`closed #${id} Bob`]);
    });

    it('closes only once', async () => {
      await reports.close(id, alice);
      expect(await reports.close(id, bob)).toEqual({ ok: false, error: 'closed' });
      expect(outbox.sent).toHaveLength(1);
    });
  });

  it('marks the last reply undelivered when the game says the player was offline', async () => {
    await reports.claim(id, alice);
    await reports.reply(id, alice, 'Ответ');
    await reports.replyUndelivered(id);

    expect((await reports.view(id))?.replies.at(-1)?.delivered).toBe(false);
  });
});
