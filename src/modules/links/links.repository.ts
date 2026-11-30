import { isDuplicateKeyError, type Db } from '../../core/db.js';
import type { LinkStore, NewCode, RedeemResult } from './links.service.js';

// Thrown inside the transaction to roll the redeemed code back: a refused link must not burn the code.
class LinkRefused extends Error {
  constructor(readonly reason: 'discord_taken' | 'account_taken') {
    super(reason);
  }
}

export class LinksRepository implements LinkStore {
  constructor(private readonly db: Db) {}

  async saveCode(code: NewCode): Promise<void> {
    try {
      await this.db
        .insertInto('link_codes')
        .values({
          message_id: code.messageId,
          code: code.code,
          account_id: code.accountId,
          expires_at: code.expiresAt,
        })
        .execute();
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err;
    }
  }

  async redeem(code: string, discordId: string, at: Date): Promise<RedeemResult> {
    try {
      return await this.db.transaction().execute(async (trx): Promise<RedeemResult> => {
        // Newest first: if two accounts drew the same code, the later request is the one being typed in.
        const candidate = await trx
          .selectFrom('link_codes')
          .select(['id', 'account_id'])
          .where('code', '=', code)
          .where('used_at', 'is', null)
          .where('expires_at', '>', at)
          .orderBy('id', 'desc')
          .executeTakeFirst();
        if (!candidate) return { ok: false, error: 'invalid_code' };

        // The single-use check is this UPDATE, not the SELECT above: of two concurrent redeems
        // only one matches `used_at IS NULL`; the other updates zero rows.
        const used = await trx
          .updateTable('link_codes')
          .set({ used_at: at })
          .where('id', '=', candidate.id)
          .where('used_at', 'is', null)
          .executeTakeFirst();
        if (used.numUpdatedRows === 0n) return { ok: false, error: 'invalid_code' };

        try {
          await trx
            .insertInto('account_links')
            .values({ account_id: candidate.account_id, discord_id: discordId })
            .execute();
        } catch (err) {
          if (!isDuplicateKeyError(err)) throw err;
          const message = String((err as { message?: unknown }).message);
          throw new LinkRefused(
            message.includes('account_links_discord_unique') ? 'discord_taken' : 'account_taken',
          );
        }
        return { ok: true, link: { accountId: candidate.account_id, discordId } };
      });
    } catch (err) {
      if (err instanceof LinkRefused) return { ok: false, error: err.reason };
      throw err;
    }
  }

  async unlink(discordId: string): Promise<boolean> {
    const result = await this.db
      .deleteFrom('account_links')
      .where('discord_id', '=', discordId)
      .executeTakeFirst();
    return result.numDeletedRows > 0n;
  }
}
