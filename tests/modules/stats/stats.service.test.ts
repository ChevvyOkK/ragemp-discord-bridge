import { describe, expect, it } from 'vitest';
import {
  StatsService,
  type Aggregates,
  type StatsStore,
  type Window,
} from '../../../src/modules/stats/stats.service.js';

const NOW = new Date('2026-12-01T12:00:00Z');
const HOUR = 60 * 60 * 1000;

const aggregates: Aggregates = {
  created: 1,
  closed: 1,
  open: 0,
  avgFirstReplySeconds: 60,
  medianFirstReplySeconds: 60,
  topAdmins: [],
};

class FakeStore implements StatsStore {
  window?: Window;
  unansweredBefore?: Date;

  async aggregates(window: Window) {
    this.window = window;
    return aggregates;
  }

  async countUnanswered(olderThan: Date) {
    this.unansweredBefore = olderThan;
    return 4;
  }
}

describe('StatsService', () => {
  it.each([
    ['day', 24],
    ['week', 7 * 24],
    ['month', 30 * 24],
  ] as const)('the %s period reaches back %i hours from now', async (period, hours) => {
    const store = new FakeStore();
    await new StatsService(store, () => NOW).report(period);

    expect(store.window).toEqual({ since: new Date(NOW.getTime() - hours * HOUR), until: NOW });
  });

  it('counts a ticket as unanswered after an hour and merges everything into one result', async () => {
    const store = new FakeStore();
    const result = await new StatsService(store, () => NOW).report('week');

    expect(store.unansweredBefore).toEqual(new Date(NOW.getTime() - HOUR));
    expect(result).toEqual({ period: 'week', ...aggregates, unanswered: 4 });
  });
});
