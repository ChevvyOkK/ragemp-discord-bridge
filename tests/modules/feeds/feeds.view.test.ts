import { describe, expect, it } from 'vitest';
import {
  detailFields,
  renderAdminAction,
  renderAlert,
  severityOf,
} from '../../../src/modules/feeds/feeds.view.js';

const at = new Date('2026-12-01T12:00:00Z');

describe('severityOf', () => {
  it('reads a known severity and defaults to medium', () => {
    expect(severityOf({ severity: 'high' })).toBe('high');
    expect(severityOf({ severity: 'catastrophic' })).toBe('medium');
    expect(severityOf({})).toBe('medium');
  });
});

describe('renderAlert', () => {
  it('colours by severity and hides the severity key from the fields', () => {
    const { embeds } = renderAlert(
      {
        alertType: 'ledger_mismatch',
        playerName: 'Alex',
        characterId: 5,
        details: { severity: 'high', balance: 1500 },
      },
      at,
    );
    const embed = embeds[0]!.toJSON();

    expect(embed.color).toBe(0xff5c5c);
    expect(embed.fields?.map((field) => field.name)).toEqual(['Важность', 'balance']);
    expect(embed.footer?.text).toBe('Персонаж 5');
  });

  it('escapes the player name, the alert type and the details', () => {
    const embed = renderAlert(
      {
        alertType: 'a_b',
        playerName: '**admin**',
        characterId: null,
        details: { '*key*': '[x](http://evil)' },
      },
      at,
    ).embeds[0]!.toJSON();

    expect(embed.title).toContain('\\*\\*admin\\*\\*');
    expect(embed.fields?.[1]).toMatchObject({ name: '\\*key\\*', value: '\\[x](http://evil)' });
    expect(embed.footer).toBeUndefined();
  });
});

describe('detailFields', () => {
  it('shows ten fields and counts what did not fit', () => {
    const details = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`k${i}`, i]));
    const { fields, hidden } = detailFields(details);

    expect(fields).toHaveLength(10);
    expect(hidden).toBe(4);
  });

  it('shortens long values and shows a dash for empty ones', () => {
    expect(detailFields({ long: 'x'.repeat(500) }).fields[0]!.value).toHaveLength(150);
    expect(detailFields({ empty: '', nested: { a: 1 } }).fields.map((field) => field.value)).toEqual([
      '—',
      '{"a":1}',
    ]);
  });
});

describe('renderAdminAction', () => {
  it('shows the admin, the target and a dash when there is no target', () => {
    const embed = renderAdminAction(
      { adminLogin: 'root', action: 'ban', targetName: null, details: { reason: 'cheats' } },
      at,
    ).embeds[0]!.toJSON();

    expect(embed.title).toBe('🛡 ban');
    expect(embed.fields?.map((field) => field.value)).toEqual(['root', '—', 'cheats']);
  });
});
