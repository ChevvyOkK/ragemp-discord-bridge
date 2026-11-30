import { describe, expect, it } from 'vitest';
import type { Report } from '../../../src/modules/reports/reports.service.js';
import {
  parseReportCustomId,
  renderReplyModal,
  renderReport,
  reportCustomId,
} from '../../../src/modules/reports/reports.view.js';

const report: Report = {
  id: 42,
  messageId: '0b6f7c4e-58a8-4e23-9a1a-3d3c2b6f0e11',
  accountId: 7,
  characterId: 12,
  playerName: '**Alex**_Morgan',
  text: 'Меня убили @everyone',
  status: 'open',
  discordMessageId: null,
  claimedBy: null,
  claimedAt: null,
  firstReplyAt: null,
  closedByName: null,
  closedAt: null,
  createdAt: new Date('2026-12-01T12:00:00Z'),
};

const buttonsOf = (rendered: ReturnType<typeof renderReport>) =>
  rendered.components[0]!.components.map((button) => {
    const data = button.toJSON() as { label?: string; disabled?: boolean };
    return [data.label, Boolean(data.disabled)];
  });

describe('custom ids', () => {
  it('round-trips an action and a report id', () => {
    expect(parseReportCustomId(reportCustomId('close', 42))).toEqual({ action: 'close', reportId: 42 });
  });

  it.each([
    'report:delete:42',
    'report:claim:',
    'report:claim:42:extra',
    'report:claim:-1',
    'other:claim:42',
    'report:claim:12345678901',
  ])('ignores %s', (customId) => {
    expect(parseReportCustomId(customId)).toBeNull();
  });
});

describe('renderReport', () => {
  it('escapes player text so it cannot format the embed', () => {
    const embed = renderReport(report, []).embeds[0]!.toJSON();
    expect(embed.title).toBe('Репорт #42 · \\*\\*Alex\\*\\*\\_Morgan');
  });

  it('enables every action on an open report', () => {
    expect(buttonsOf(renderReport(report, []))).toEqual([
      ['Взять', false],
      ['Ответить', false],
      ['Закрыть', false],
    ]);
  });

  it('disables "take" once the report is taken and everything once it is closed', () => {
    const claimed = { ...report, status: 'claimed' as const, claimedBy: { discordId: '1', name: 'Alice' } };
    expect(buttonsOf(renderReport(claimed, []))).toEqual([
      ['Взять', true],
      ['Ответить', false],
      ['Закрыть', false],
    ]);
    expect(
      buttonsOf(renderReport({ ...claimed, status: 'closed' }, [])).every(([, disabled]) => disabled),
    ).toBe(true);
  });

  it('shows the last replies and warns about undelivered ones', () => {
    const replies = [
      { authorName: 'Alice', text: 'Первый', delivered: true, createdAt: new Date() },
      { authorName: 'Alice', text: 'Второй', delivered: false, createdAt: new Date() },
    ];
    const fields = renderReport(report, replies).embeds[0]!.toJSON().fields ?? [];
    expect(fields.map((field) => field.value)).toContain('Второй\n⚠ Игрок был не в сети, ответ не доставлен');
  });
});

it('builds a reply modal bound to the report', () => {
  const modal = renderReplyModal(42).toJSON();
  expect(modal.custom_id).toBe('report:reply:42');
});
