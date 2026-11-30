export type Period = 'day' | 'week' | 'month';

export interface Window {
  since: Date;
  until: Date;
}

export interface AdminStats {
  discordId: string;
  closed: number;
  replies: number;
}

export interface Stats {
  period: Period;
  created: number;
  closed: number;
  /** Created in the period and not closed yet. */
  open: number;
  avgFirstReplySeconds: number | null;
  medianFirstReplySeconds: number | null;
  topAdmins: AdminStats[];
  /** Not closed, no reply, older than an hour. Counted over all time, not just the period. */
  unanswered: number;
}

export type Aggregates = Omit<Stats, 'period' | 'unanswered'>;

// Implemented by StatsRepository: every number is aggregated in SQL.
export interface StatsStore {
  aggregates(window: Window): Promise<Aggregates>;
  /** Tickets created before `olderThan` that are still open and have no reply. */
  countUnanswered(olderThan: Date): Promise<number>;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const PERIOD_MS: Record<Period, number> = { day: DAY_MS, week: 7 * DAY_MS, month: 30 * DAY_MS };
const UNANSWERED_AFTER_MS = 60 * 60 * 1000;

export class StatsService {
  constructor(
    private readonly store: StatsStore,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async report(period: Period): Promise<Stats> {
    const until = this.now();
    const since = new Date(until.getTime() - PERIOD_MS[period]);
    const [aggregates, unanswered] = await Promise.all([
      this.store.aggregates({ since, until }),
      this.store.countUnanswered(new Date(until.getTime() - UNANSWERED_AFTER_MS)),
    ]);
    return { period, ...aggregates, unanswered };
  }
}
