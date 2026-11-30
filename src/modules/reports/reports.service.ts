export type ReportStatus = 'open' | 'claimed' | 'closed';

export interface Admin {
  discordId: string;
  name: string;
}

export interface Report {
  id: number;
  messageId: string;
  accountId: number;
  characterId: number;
  playerName: string;
  text: string;
  status: ReportStatus;
  discordMessageId: string | null;
  claimedBy: Admin | null;
  claimedAt: Date | null;
  firstReplyAt: Date | null;
  closedByName: string | null;
  closedAt: Date | null;
  createdAt: Date;
}

export interface Reply {
  authorName: string;
  text: string;
  delivered: boolean;
  createdAt: Date;
}

export type NewReport = Pick<Report, 'messageId' | 'accountId' | 'characterId' | 'playerName' | 'text'>;

// Implemented by ReportsRepository. Every state change is a single conditional UPDATE, so two admins
// pressing the same button at once can't both win: the database decides, not a check in JS.
export interface ReportStore {
  /** Inserts the report, or returns the existing one if this broker message was processed before. */
  create(report: NewReport): Promise<Report>;
  find(id: number): Promise<Report | undefined>;
  replies(id: number): Promise<Reply[]>;
  attachDiscordMessage(id: number, discordMessageId: string): Promise<void>;
  /** Only an open report can be claimed. */
  claim(id: number, admin: Admin, at: Date): Promise<boolean>;
  /** Only the admin holding the claim can reply. */
  addReply(id: number, admin: Admin, text: string, at: Date): Promise<boolean>;
  /** Any admin can close a report that isn't closed yet. */
  close(id: number, admin: Admin, at: Date): Promise<boolean>;
  markLastReplyUndelivered(id: number): Promise<void>;
}

// Implemented with the broker: messages for the game server.
export interface GameOutbox {
  sendReply(report: Report, adminName: string, text: string): Promise<void>;
  sendClosed(report: Report, adminName: string): Promise<void>;
}

export type ReportError = 'not_found' | 'not_claimed' | 'claimed_by_other' | 'closed';
export type ReportResult = { ok: true; report: Report } | { ok: false; error: ReportError };

export class ReportsService {
  constructor(
    private readonly store: ReportStore,
    private readonly outbox: GameOutbox,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Idempotent: a redelivered `report.created` returns the report created the first time. */
  receive(report: NewReport): Promise<Report> {
    return this.store.create(report);
  }

  attachDiscordMessage(id: number, discordMessageId: string): Promise<void> {
    return this.store.attachDiscordMessage(id, discordMessageId);
  }

  async view(id: number): Promise<{ report: Report; replies: Reply[] } | undefined> {
    const report = await this.store.find(id);
    return report && { report, replies: await this.store.replies(id) };
  }

  async claim(id: number, admin: Admin): Promise<ReportResult> {
    const report = await this.store.find(id);
    if (!report) return { ok: false, error: 'not_found' };
    // Pressing "take" on your own report again is fine, not an error.
    if (report.status === 'claimed' && report.claimedBy?.discordId === admin.discordId) {
      return { ok: true, report };
    }
    const refused = refusal(report, admin, 'claim');
    if (refused) return refused;

    if (!(await this.store.claim(id, admin, this.now()))) return this.lostRace(id, admin);
    return this.reload(id);
  }

  async reply(id: number, admin: Admin, text: string): Promise<ReportResult> {
    const report = await this.store.find(id);
    if (!report) return { ok: false, error: 'not_found' };
    const refused = refusal(report, admin, 'reply');
    if (refused) return refused;

    if (!(await this.store.addReply(id, admin, text, this.now()))) return this.lostRace(id, admin);
    // Saved first, then sent: if publishing fails the admin sees an error and the reply is on record.
    await this.outbox.sendReply(report, admin.name, text);
    return this.reload(id);
  }

  async close(id: number, admin: Admin): Promise<ReportResult> {
    const report = await this.store.find(id);
    if (!report) return { ok: false, error: 'not_found' };
    if (report.status === 'closed') return { ok: false, error: 'closed' };

    if (!(await this.store.close(id, admin, this.now()))) return { ok: false, error: 'closed' };
    await this.outbox.sendClosed(report, admin.name);
    return this.reload(id);
  }

  /** The game couldn't deliver the last reply: the player was offline. */
  async replyUndelivered(id: number): Promise<void> {
    await this.store.markLastReplyUndelivered(id);
  }

  // The conditional UPDATE matched nothing: someone else changed the report between our read and write.
  private async lostRace(id: number, admin: Admin): Promise<ReportResult> {
    const report = await this.store.find(id);
    if (!report) return { ok: false, error: 'not_found' };
    return refusal(report, admin, 'reply') ?? { ok: false, error: 'claimed_by_other' };
  }

  private async reload(id: number): Promise<ReportResult> {
    const report = await this.store.find(id);
    return report ? { ok: true, report } : { ok: false, error: 'not_found' };
  }
}

function refusal(report: Report, admin: Admin, action: 'claim' | 'reply'): ReportResult | undefined {
  if (report.status === 'closed') return { ok: false, error: 'closed' };
  if (report.status === 'claimed' && report.claimedBy?.discordId !== admin.discordId) {
    return { ok: false, error: 'claimed_by_other' };
  }
  if (action === 'reply' && report.status === 'open') return { ok: false, error: 'not_claimed' };
  return undefined;
}
