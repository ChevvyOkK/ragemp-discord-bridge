export interface Link {
  accountId: number;
  discordId: string;
}

export interface NewCode {
  messageId: string;
  code: string;
  accountId: number;
  expiresAt: Date;
}

export type RedeemError = 'invalid_code' | 'discord_taken' | 'account_taken';
export type LinkError = RedeemError | 'too_many_attempts';
export type RedeemResult = { ok: true; link: Link } | { ok: false; error: RedeemError };
export type LinkResult = { ok: true; link: Link } | { ok: false; error: LinkError };

// Implemented by LinksRepository.
export interface LinkStore {
  /** Idempotent on the broker message id. */
  saveCode(code: NewCode): Promise<void>;
  /** Atomically uses an unexpired, unused code and creates the link; all or nothing. */
  redeem(code: string, discordId: string, at: Date): Promise<RedeemResult>;
  /** Returns false if this Discord user had no link. */
  unlink(discordId: string): Promise<boolean>;
}

// Implemented with the broker: tells the game that the player linked Discord.
export interface LinkOutbox {
  sendConfirmed(link: Link, discordTag: string): Promise<void>;
}

// The code has 6 digits (fixed by the contract), so one million combinations: guessing is only
// stopped by limiting attempts. Failures are counted per Discord user in memory: a restart resets
// the counters, which is acceptable for a bot that restarts rarely, and it saves a table and a query
// on every attempt. 5 guesses per 15 minutes against a handful of live codes is a negligible chance.
export const CODE_TTL_MS = 10 * 60 * 1000;
export const MAX_FAILED_ATTEMPTS = 5;
export const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

interface Failures {
  count: number;
  since: number;
}

export class LinksService {
  private readonly failures = new Map<string, Failures>();

  constructor(
    private readonly store: LinkStore,
    private readonly outbox: LinkOutbox,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** `link.requested` from the game. The code never lives longer than CODE_TTL_MS, whatever the game says. */
  receive(code: NewCode): Promise<void> {
    const latest = new Date(this.now().getTime() + CODE_TTL_MS);
    return this.store.saveCode({ ...code, expiresAt: code.expiresAt < latest ? code.expiresAt : latest });
  }

  async link(discordId: string, discordTag: string, code: string): Promise<LinkResult> {
    if (this.isLocked(discordId)) return { ok: false, error: 'too_many_attempts' };

    const result = await this.store.redeem(code, discordId, this.now());
    if (!result.ok) {
      if (result.error === 'invalid_code') this.recordFailure(discordId);
      return result;
    }
    this.failures.delete(discordId);
    // Saved first, then sent: the link exists even if publishing fails.
    await this.outbox.sendConfirmed(result.link, discordTag);
    return result;
  }

  unlink(discordId: string): Promise<boolean> {
    return this.store.unlink(discordId);
  }

  private isLocked(discordId: string): boolean {
    const entry = this.failures.get(discordId);
    if (!entry) return false;
    if (this.now().getTime() - entry.since >= ATTEMPT_WINDOW_MS) {
      this.failures.delete(discordId);
      return false;
    }
    return entry.count >= MAX_FAILED_ATTEMPTS;
  }

  private recordFailure(discordId: string): void {
    const entry = this.failures.get(discordId);
    if (entry) entry.count += 1;
    else this.failures.set(discordId, { count: 1, since: this.now().getTime() });
  }
}
