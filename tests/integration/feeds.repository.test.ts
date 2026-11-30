import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../../src/core/db.js';
import { FeedsRepository } from '../../src/modules/feeds/feeds.repository.js';
import { FeedsService } from '../../src/modules/feeds/feeds.service.js';
import { createTestDb, resetDatabase } from './helpers.js';

const db: Db = createTestDb();
const feeds = new FeedsService(new FeedsRepository(db));

afterAll(() => db.destroy());
beforeEach(() => resetDatabase(db));

describe('FeedsService on MariaDB', () => {
  it('posts once and keeps one record when the same message is delivered three times', async () => {
    const messageId = randomUUID();
    let posts = 0;
    const post = async () => {
      posts++;
      return '900000000000000001';
    };

    for (let i = 0; i < 3; i++) await feeds.publishOnce(messageId, 'alert', post);

    expect(posts).toBe(1);
    const rows = await db.selectFrom('feed_posts').selectAll().execute();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      message_id: messageId,
      kind: 'alert',
      discord_message_id: '900000000000000001',
    });
  });

  it('keeps one record per message even when the deliveries overlap', async () => {
    const messageId = randomUUID();

    await Promise.all(
      Array.from({ length: 3 }, () =>
        feeds.publishOnce(messageId, 'admin_action', async () => '900000000000000002'),
      ),
    );

    expect(await db.selectFrom('feed_posts').select('id').execute()).toHaveLength(1);
  });

  it('posts on the next delivery when the first attempt failed', async () => {
    const messageId = randomUUID();

    await expect(
      feeds.publishOnce(messageId, 'alert', () => Promise.reject(new Error('Discord is down'))),
    ).rejects.toThrow();
    expect(await feeds.publishOnce(messageId, 'alert', async () => '900000000000000003')).toBe(true);
    expect(await feeds.publishOnce(messageId, 'alert', async () => '900000000000000004')).toBe(false);
  });
});
