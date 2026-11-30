import { describe, expect, it } from 'vitest';
import { toBridgeMessage, toGameMessage } from '../../src/contract/messages.js';

const envelope = (type: string, payload: unknown) => ({
  id: '0b6f7c4e-58a8-4e23-9a1a-3d3c2b6f0e11',
  type,
  at: '2026-11-30T20:00:00.000Z',
  payload,
});

describe('toBridgeMessage', () => {
  it('accepts a report from the game', () => {
    const message = envelope('report.created', {
      accountId: 7,
      characterId: 12,
      playerName: 'Alex Morgan',
      text: 'Меня убили в зелёной зоне',
    });
    expect(toBridgeMessage.parse(message).type).toBe('report.created');
  });

  it('accepts an alert whose character is unknown', () => {
    const message = envelope('alert.raised', {
      alertType: 'ledger_mismatch',
      playerName: 'персонаж #5',
      characterId: null,
      details: { balance: 1500, ledger: 500 },
    });
    expect(toBridgeMessage.safeParse(message).success).toBe(true);
  });

  it.each([
    ['an unknown type', envelope('report.deleted', {})],
    [
      'an empty report',
      envelope('report.created', { accountId: 7, characterId: 12, playerName: 'A', text: '' }),
    ],
    [
      'a 501-character report',
      envelope('report.created', { accountId: 7, characterId: 12, playerName: 'A', text: 'x'.repeat(501) }),
    ],
    [
      'a link code that is not 6 digits',
      envelope('link.requested', {
        code: '12ab56',
        accountId: 1,
        login: 'a',
        expiresAt: '2026-11-30T20:10:00.000Z',
      }),
    ],
    ['a missing envelope id', { ...envelope('report.reply_undelivered', { reportId: 1 }), id: 'not-a-uuid' }],
    [
      'a negative account id',
      envelope('report.created', { accountId: -1, characterId: 12, playerName: 'A', text: 'x' }),
    ],
  ])('rejects %s', (_label, message) => {
    expect(toBridgeMessage.safeParse(message).success).toBe(false);
  });
});

describe('toGameMessage', () => {
  it('accepts a reply for the game', () => {
    const message = envelope('report.reply', {
      reportId: 3,
      characterId: 12,
      adminName: 'moderator',
      text: 'Разберёмся',
    });
    expect(toGameMessage.parse(message).payload).toMatchObject({ reportId: 3 });
  });

  it('does not accept messages meant for the other direction', () => {
    const message = envelope('report.created', { accountId: 7, characterId: 12, playerName: 'A', text: 'x' });
    expect(toGameMessage.safeParse(message).success).toBe(false);
  });
});
