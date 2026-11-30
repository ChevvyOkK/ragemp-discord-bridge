import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../../src/core/db.js';
import { LinksRepository } from '../../src/modules/links/links.repository.js';
import type { NewCode } from '../../src/modules/links/links.service.js';
import { createTestDb, resetDatabase } from './helpers.js';

const db: Db = createTestDb();
const links = new LinksRepository(db);

afterAll(() => db.destroy());
beforeEach(() => resetDatabase(db));

const now = new Date('2026-12-01T12:00:00Z');
const inMinutes = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
const alice = '100000000000000001';
const bob = '100000000000000002';

const newCode = (overrides: Partial<NewCode> = {}): NewCode => ({
  messageId: randomUUID(),
  code: '123456',
  accountId: 7,
  expiresAt: inMinutes(10),
  ...overrides,
});

describe('LinksRepository.saveCode', () => {
  it('stores a code once however many times the message is delivered', async () => {
    const code = newCode();
    for (let i = 0; i < 3; i++) await links.saveCode(code);

    expect(await db.selectFrom('link_codes').select('id').execute()).toHaveLength(1);
  });
});

describe('LinksRepository.redeem', () => {
  it('links the account and refuses the same code a second time', async () => {
    await links.saveCode(newCode());

    expect(await links.redeem('123456', alice, now)).toEqual({
      ok: true,
      link: { accountId: 7, discordId: alice },
    });
    expect(await links.redeem('123456', bob, now)).toEqual({ ok: false, error: 'invalid_code' });
  });

  it('lets exactly one of two simultaneous redeems win', async () => {
    await links.saveCode(newCode());

    const results = await Promise.all([links.redeem('123456', alice, now), links.redeem('123456', bob, now)]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(await db.selectFrom('account_links').select('id').execute()).toHaveLength(1);
  });

  it('refuses an expired code, including exactly at the expiry moment', async () => {
    await links.saveCode(newCode({ expiresAt: inMinutes(10) }));

    expect(await links.redeem('123456', alice, inMinutes(10))).toEqual({ ok: false, error: 'invalid_code' });
    expect(await links.redeem('123456', alice, inMinutes(11))).toEqual({ ok: false, error: 'invalid_code' });
    expect((await links.redeem('123456', alice, inMinutes(9))).ok).toBe(true);
  });

  it('refuses a code nobody issued', async () => {
    expect(await links.redeem('654321', alice, now)).toEqual({ ok: false, error: 'invalid_code' });
  });

  it('refuses a Discord user who is already linked and does not burn the code', async () => {
    await links.saveCode(newCode({ code: '111111', accountId: 7 }));
    await links.saveCode(newCode({ code: '222222', accountId: 8 }));
    await links.redeem('111111', alice, now);

    expect(await links.redeem('222222', alice, now)).toEqual({ ok: false, error: 'discord_taken' });
    // The refusal rolled the transaction back, so the code still works for someone else.
    expect(await links.redeem('222222', bob, now)).toEqual({
      ok: true,
      link: { accountId: 8, discordId: bob },
    });
  });

  it('refuses an account that is already linked to someone else', async () => {
    await links.saveCode(newCode({ code: '111111', accountId: 7 }));
    await links.saveCode(newCode({ code: '222222', accountId: 7 }));
    await links.redeem('111111', alice, now);

    expect(await links.redeem('222222', bob, now)).toEqual({ ok: false, error: 'account_taken' });
  });

  it('gives each of two accounts that drew the same code to a different redeemer', async () => {
    await links.saveCode(newCode({ accountId: 7 }));
    await links.saveCode(newCode({ accountId: 8 }));

    const first = await links.redeem('123456', alice, now);
    const second = await links.redeem('123456', bob, now);

    expect([first, second].map((result) => result.ok && result.link.accountId).sort()).toEqual([7, 8]);
  });
});

describe('LinksRepository.unlink', () => {
  it('removes the link once and frees the account for a new one', async () => {
    await links.saveCode(newCode());
    await links.redeem('123456', alice, now);

    expect(await links.unlink(alice)).toBe(true);
    expect(await links.unlink(alice)).toBe(false);

    await links.saveCode(newCode({ code: '222222' }));
    expect((await links.redeem('222222', bob, now)).ok).toBe(true);
  });
});
