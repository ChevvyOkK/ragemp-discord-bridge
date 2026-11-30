import { isDuplicateKeyError, type Db } from '../../core/db.js';
import type { FeedKind, FeedStore } from './feeds.service.js';

export class FeedsRepository implements FeedStore {
  constructor(private readonly db: Db) {}

  // Same insert-and-catch on UNIQUE message_id as reports: no SELECT-then-INSERT window.
  async begin(messageId: string, kind: FeedKind): Promise<boolean> {
    try {
      await this.db.insertInto('feed_posts').values({ message_id: messageId, kind }).execute();
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err;
    }
    const row = await this.db
      .selectFrom('feed_posts')
      .select('discord_message_id')
      .where('message_id', '=', messageId)
      .executeTakeFirstOrThrow();
    return row.discord_message_id === null;
  }

  async markPosted(messageId: string, discordMessageId: string): Promise<void> {
    await this.db
      .updateTable('feed_posts')
      .set({ discord_message_id: discordMessageId })
      .where('message_id', '=', messageId)
      .execute();
  }
}
