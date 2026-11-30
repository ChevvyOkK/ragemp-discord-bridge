import {
  Events,
  MessageFlags,
  type ButtonInteraction,
  type Client,
  type Interaction,
  type ModalSubmitInteraction,
} from 'discord.js';
import type { DiscordConfig } from '../../core/config.js';
import type { Logger } from '../../core/logger.js';
import type { Admin, ReportResult, ReportsService } from './reports.service.js';
import {
  ERROR_TEXT,
  parseReportCustomId,
  REPLY_FIELD,
  renderReplyModal,
  renderReport,
} from './reports.view.js';

interface ReportCreated {
  id: string;
  payload: { accountId: number; characterId: number; playerName: string; text: string };
}

// The only place in the reports module that knows about discord.js: turns broker messages into
// channel posts and button clicks into service calls.
export function registerReports(client: Client, reports: ReportsService, config: DiscordConfig, log: Logger) {
  async function reportsChannel() {
    const channel = await client.channels.fetch(config.reportsChannelId);
    if (!channel?.isSendable()) throw new Error(`Channel ${config.reportsChannelId} is not a text channel`);
    return channel;
  }

  // Edits the ticket message so every admin sees the current state, not just the one who clicked.
  async function refresh(reportId: number): Promise<void> {
    const view = await reports.view(reportId);
    if (!view?.report.discordMessageId) return;
    const message = await (await reportsChannel()).messages.fetch(view.report.discordMessageId);
    await message.edit(renderReport(view.report, view.replies));
  }

  /** `report.created` from the game. Idempotent, like every broker handler. */
  async function onReportCreated(message: ReportCreated): Promise<void> {
    const report = await reports.receive({ messageId: message.id, ...message.payload });
    // Redelivered after the post succeeded: nothing to do. (A crash between send and
    // attachDiscordMessage would post twice; a duplicate post is harmless, a lost report is not.)
    if (report.discordMessageId) return;

    const posted = await (
      await reportsChannel()
    ).send({
      ...renderReport(report, []),
      // Nothing a player typed may ping @everyone or a role.
      allowedMentions: { parse: [] },
    });
    await reports.attachDiscordMessage(report.id, posted.id);
  }

  async function onReplyUndelivered(reportId: number): Promise<void> {
    await reports.replyUndelivered(reportId);
    await refresh(reportId);
  }

  // Permission comes from the member's roles in the guild, checked on every click: who can see the
  // channel and who can act on reports are separate decisions.
  function adminOf(interaction: ButtonInteraction | ModalSubmitInteraction): Admin | null {
    if (!interaction.inCachedGuild() || !interaction.member.roles.cache.has(config.adminRoleId)) return null;
    return { discordId: interaction.user.id, name: interaction.member.displayName };
  }

  async function answer(
    interaction: ButtonInteraction | ModalSubmitInteraction,
    result: ReportResult,
  ): Promise<void> {
    if (!result.ok) {
      await interaction.reply({ content: ERROR_TEXT[result.error], flags: MessageFlags.Ephemeral });
      return;
    }
    const view = await reports.view(result.report.id);
    if (!view) return;
    // Both a button and a modal opened from the ticket message re-render that message in place.
    const message = renderReport(view.report, view.replies);
    if (interaction.isButton()) await interaction.update(message);
    else if (interaction.isFromMessage()) await interaction.update(message);
  }

  async function onButton(interaction: ButtonInteraction): Promise<void> {
    const parsed = parseReportCustomId(interaction.customId);
    if (!parsed) return;
    const admin = adminOf(interaction);
    if (!admin) {
      await interaction.reply({ content: ERROR_TEXT.not_admin, flags: MessageFlags.Ephemeral });
      return;
    }

    if (parsed.action === 'reply') {
      await interaction.showModal(renderReplyModal(parsed.reportId));
      return;
    }
    const result =
      parsed.action === 'claim'
        ? await reports.claim(parsed.reportId, admin)
        : await reports.close(parsed.reportId, admin);
    await answer(interaction, result);
  }

  async function onModal(interaction: ModalSubmitInteraction): Promise<void> {
    const parsed = parseReportCustomId(interaction.customId);
    if (parsed?.action !== 'reply') return;
    const admin = adminOf(interaction);
    if (!admin) {
      await interaction.reply({ content: ERROR_TEXT.not_admin, flags: MessageFlags.Ephemeral });
      return;
    }

    const text = interaction.fields.getTextInputValue(REPLY_FIELD).trim();
    if (!text) {
      await interaction.reply({ content: 'Ответ не может быть пустым', flags: MessageFlags.Ephemeral });
      return;
    }
    await answer(interaction, await reports.reply(parsed.reportId, admin, text));
  }

  client.on(Events.InteractionCreate, (interaction: Interaction) => {
    const handled = interaction.isButton()
      ? onButton(interaction)
      : interaction.isModalSubmit()
        ? onModal(interaction)
        : Promise.resolve();
    handled.catch((err: unknown) => log.error({ err }, 'Report interaction failed'));
  });

  return { onReportCreated, onReplyUndelivered };
}
