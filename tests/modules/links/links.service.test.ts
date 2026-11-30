import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ATTEMPT_WINDOW_MS,
  CODE_TTL_MS,
  LinksService,
  MAX_FAILED_ATTEMPTS,
  type Link,
  type LinkStore,
  type NewCode,
  type RedeemResult,
} from '../../../src/modules/links/links.service.js';

class FakeStore implements LinkStore {
  saved: NewCode[] = [];
  nextRedeem: RedeemResult = { ok: true, link: { accountId: 7, discordId: '1' } };
  redeems = 0;
  async saveCode(code: NewCode) {
    this.saved.push(code);
  }
  async redeem() {
    this.redeems++;
    return this.nextRedeem;
  }
  async unlink() {
    return true;
  }
}

const discordId = '100000000000000001';
let store: FakeStore;
let clock: Date;
let sendConfirmed: ReturnType<typeof vi.fn<(link: Link, discordTag: string) => Promise<void>>>;
let service: LinksService;

beforeEach(() => {
  store = new FakeStore();
  clock = new Date('2026-12-01T12:00:00Z');
  sendConfirmed = vi.fn(async () => undefined);
  service = new LinksService(store, { sendConfirmed }, () => clock);
});

const wrongCodes = async (times: number) => {
  store.nextRedeem = { ok: false, error: 'invalid_code' };
  for (let i = 0; i < times; i++) await service.link(discordId, 'alex', '000000');
};

describe('LinksService.receive', () => {
  const code = (expiresAt: Date): NewCode => ({ messageId: 'm', code: '123456', accountId: 7, expiresAt });

  it('keeps the expiry the game chose when it is within the limit', async () => {
    const expiresAt = new Date(clock.getTime() + 60_000);
    await service.receive(code(expiresAt));
    expect(store.saved[0]!.expiresAt).toEqual(expiresAt);
  });

  it('never lets a code live longer than the limit', async () => {
    await service.receive(code(new Date(clock.getTime() + 24 * 3600_000)));
    expect(store.saved[0]!.expiresAt).toEqual(new Date(clock.getTime() + CODE_TTL_MS));
  });
});

describe('LinksService.link', () => {
  it('confirms to the game with the Discord name after a successful link', async () => {
    const result = await service.link(discordId, 'alex', '123456');

    expect(result.ok).toBe(true);
    expect(sendConfirmed).toHaveBeenCalledWith({ accountId: 7, discordId: '1' }, 'alex');
  });

  it('does not notify the game when the link was refused', async () => {
    store.nextRedeem = { ok: false, error: 'discord_taken' };
    expect(await service.link(discordId, 'alex', '123456')).toEqual({ ok: false, error: 'discord_taken' });
    expect(sendConfirmed).not.toHaveBeenCalled();
  });

  it('locks a user out after too many wrong codes without touching the database', async () => {
    await wrongCodes(MAX_FAILED_ATTEMPTS);
    expect(store.redeems).toBe(MAX_FAILED_ATTEMPTS);

    expect(await service.link(discordId, 'alex', '123456')).toEqual({
      ok: false,
      error: 'too_many_attempts',
    });
    expect(store.redeems).toBe(MAX_FAILED_ATTEMPTS);
    // The limit is per user: somebody else is not affected.
    expect(await service.link('200000000000000002', 'bob', '000000')).toEqual({
      ok: false,
      error: 'invalid_code',
    });
  });

  it('lets the user try again when the window has passed', async () => {
    await wrongCodes(MAX_FAILED_ATTEMPTS);

    clock = new Date(clock.getTime() + ATTEMPT_WINDOW_MS);
    store.nextRedeem = { ok: true, link: { accountId: 7, discordId } };

    expect((await service.link(discordId, 'alex', '123456')).ok).toBe(true);
  });

  it('forgets earlier failures after a success', async () => {
    await wrongCodes(MAX_FAILED_ATTEMPTS - 1);
    store.nextRedeem = { ok: true, link: { accountId: 7, discordId } };
    await service.link(discordId, 'alex', '123456');

    await wrongCodes(MAX_FAILED_ATTEMPTS - 1);
    expect(await service.link(discordId, 'alex', '000000')).toEqual({ ok: false, error: 'invalid_code' });
  });

  it('does not count refusals that are not wrong guesses', async () => {
    store.nextRedeem = { ok: false, error: 'account_taken' };
    for (let i = 0; i < MAX_FAILED_ATTEMPTS + 2; i++) await service.link(discordId, 'alex', '123456');
    expect(store.redeems).toBe(MAX_FAILED_ATTEMPTS + 2);
  });
});
