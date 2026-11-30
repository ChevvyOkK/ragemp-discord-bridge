import { describe, expect, it, vi } from 'vitest';
import { FeedsService, type FeedStore } from '../../../src/modules/feeds/feeds.service.js';

class InMemoryFeed implements FeedStore {
  readonly posted = new Map<string, string | null>();
  async begin(messageId: string) {
    if (!this.posted.has(messageId)) this.posted.set(messageId, null);
    return this.posted.get(messageId) === null;
  }
  async markPosted(messageId: string, discordMessageId: string) {
    this.posted.set(messageId, discordMessageId);
  }
}

describe('FeedsService', () => {
  it('posts a message once however often it is delivered', async () => {
    const feeds = new FeedsService(new InMemoryFeed());
    const post = vi.fn(async () => '900000000000000001');

    const results = [];
    for (let i = 0; i < 3; i++) results.push(await feeds.publishOnce('m1', 'alert', post));

    expect(results).toEqual([true, false, false]);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('posts again on redelivery if the first post failed', async () => {
    const store = new InMemoryFeed();
    const feeds = new FeedsService(store);
    const post = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('Discord is down'))
      .mockResolvedValue('900000000000000002');

    await expect(feeds.publishOnce('m1', 'admin_action', post)).rejects.toThrow('Discord is down');
    expect(await feeds.publishOnce('m1', 'admin_action', post)).toBe(true);
    expect(store.posted.get('m1')).toBe('900000000000000002');
  });
});
