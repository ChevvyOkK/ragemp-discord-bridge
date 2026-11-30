import { describe, expect, it } from 'vitest';
import type { Stats } from '../../../src/modules/stats/stats.service.js';
import { formatDuration, renderStats } from '../../../src/modules/stats/stats.view.js';

const stats: Stats = {
  period: 'week',
  created: 12,
  closed: 9,
  open: 3,
  avgFirstReplySeconds: 2000,
  medianFirstReplySeconds: 1800,
  topAdmins: [
    { discordId: '100000000000000001', closed: 5, replies: 14 },
    { discordId: '100000000000000002', closed: 4, replies: 6 },
  ],
  unanswered: 2,
};

const fieldsOf = (value: Stats) =>
  Object.fromEntries(
    renderStats(value)
      .embeds[0]!.toJSON()
      .fields!.map((f) => [f.name, f.value]),
  );

describe('formatDuration', () => {
  it.each([
    [0, '0 сек'],
    [45, '45 сек'],
    [60, '1 мин'],
    [1800, '30 мин'],
    [3600, '1 ч 0 мин'],
    [5400, '1 ч 30 мин'],
    [86_400, '1 д 0 ч'],
    [200_000, '2 д 7 ч'],
  ])('%i seconds is "%s"', (seconds, text) => {
    expect(formatDuration(seconds)).toBe(text);
  });
});

describe('renderStats', () => {
  it('shows counts, response times and the top admins as mentions', () => {
    const embed = renderStats(stats).embeds[0]!.toJSON();
    expect(embed.title).toBe('Статистика репортов за неделю');

    const fields = fieldsOf(stats);
    expect(fields['Создано']).toBe('12');
    expect(fields['Закрыто']).toBe('9');
    expect(fields['Ещё открыто']).toBe('3');
    expect(fields['Первый ответ, медиана']).toBe('30 мин');
    expect(fields['Первый ответ, среднее']).toBe('33 мин');
    expect(fields['Без ответа больше часа']).toBe('2');
    expect(fields['Топ админов по закрытым']).toBe(
      '1. <@100000000000000001> — закрыто 5, ответов 14\n2. <@100000000000000002> — закрыто 4, ответов 6',
    );
  });

  it('labels each period', () => {
    expect(renderStats({ ...stats, period: 'day' }).embeds[0]!.toJSON().title).toContain('за сутки');
    expect(renderStats({ ...stats, period: 'month' }).embeds[0]!.toJSON().title).toContain('за месяц');
  });

  it('renders an empty period with dashes instead of numbers', () => {
    const fields = fieldsOf({
      ...stats,
      created: 0,
      closed: 0,
      open: 0,
      avgFirstReplySeconds: null,
      medianFirstReplySeconds: null,
      topAdmins: [],
      unanswered: 0,
    });
    expect(fields['Первый ответ, медиана']).toBe('—');
    expect(fields['Первый ответ, среднее']).toBe('—');
    expect(fields['Топ админов по закрытым']).toBe('Закрытых репортов нет');
  });
});
