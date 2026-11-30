import type { Client } from 'discord.js';
import type { DiscordConfig } from '../../core/config.js';
import type { FeedsService } from './feeds.service.js';
import { renderAdminAction, renderAlert, type AdminActionView, type AlertView } from './feeds.view.js';

interface FeedMessage<Payload> {
  id: string;
  at: string;
  payload: Payload;
}

// Turns `alert.raised` and `admin.action` into channel posts. No buttons, nothing to click: the
// feeds are read-only, so there are no interaction handlers here.
export function registerFeeds(client: Client, feeds: FeedsService, config: DiscordConfig) {
  async function post(channelId: string, message: object): Promise<string> {
    const channel = await client.channels.fetch(channelId);
    if (!channel?.isSendable()) throw new Error(`Channel ${channelId} is not a text channel`);
    // Player names and details are untrusted: none of them may ping @everyone or a role.
    const sent = await channel.send({ ...message, allowedMentions: { parse: [] } });
    return sent.id;
  }

  async function onAlert(message: FeedMessage<AlertView>): Promise<void> {
    await feeds.publishOnce(message.id, 'alert', () =>
      post(config.alertsChannelId, renderAlert(message.payload, new Date(message.at))),
    );
  }

  async function onAdminAction(message: FeedMessage<AdminActionView>): Promise<void> {
    await feeds.publishOnce(message.id, 'admin_action', () =>
      post(config.adminLogChannelId, renderAdminAction(message.payload, new Date(message.at))),
    );
  }

  return { onAlert, onAdminAction };
}
