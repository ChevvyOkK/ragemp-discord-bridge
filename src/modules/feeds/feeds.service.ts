export type FeedKind = 'alert' | 'admin_action';

// Implemented by FeedsRepository.
export interface FeedStore {
  /** Records the message. Returns true if it still has to be posted: new, or earlier post failed. */
  begin(messageId: string, kind: FeedKind): Promise<boolean>;
  markPosted(messageId: string, discordMessageId: string): Promise<void>;
}

export class FeedsService {
  constructor(private readonly store: FeedStore) {}

  /**
   * Runs `post` unless this broker message was already posted. `post` returns the Discord message id.
   * If it throws, nothing is marked, so the redelivery (the broker retries failed handlers) posts again.
   */
  async publishOnce(messageId: string, kind: FeedKind, post: () => Promise<string>): Promise<boolean> {
    if (!(await this.store.begin(messageId, kind))) return false;
    await this.store.markPosted(messageId, await post());
    return true;
  }
}
