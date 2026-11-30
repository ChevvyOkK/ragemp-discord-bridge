import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  escapeMarkdown,
} from 'discord.js';
import type { Reply, Report, ReportError, ReportStatus } from './reports.service.js';

// Pure rendering: report in, Discord message parts out. No client, so it's unit-tested directly.

export type ReportAction = 'claim' | 'reply' | 'close';

export const REPLY_FIELD = 'text';
const MAX_REPLY = 500;
const SHOWN_REPLIES = 3;

const STATUS: Record<ReportStatus, { label: string; color: number }> = {
  open: { label: '🔴 Открыт', color: 0xff5c5c },
  claimed: { label: '🟡 В работе', color: 0xf0b232 },
  closed: { label: '⚪ Закрыт', color: 0x6b7280 },
};

export const ERROR_TEXT: Record<ReportError | 'not_admin', string> = {
  not_found: 'Репорт не найден',
  not_claimed: 'Сначала возьмите репорт',
  claimed_by_other: 'Репорт уже взял другой администратор',
  closed: 'Репорт уже закрыт',
  not_admin: 'Это могут делать только администраторы',
};

export function reportCustomId(action: ReportAction, reportId: number): string {
  return `report:${action}:${reportId}`;
}

// Strict: a custom_id we didn't produce is ignored rather than half-understood.
export function parseReportCustomId(customId: string): { action: ReportAction; reportId: number } | null {
  const match = /^report:(claim|reply|close):(\d{1,10})$/.exec(customId);
  if (!match) return null;
  return { action: match[1] as ReportAction, reportId: Number(match[2]) };
}

export function renderReport(report: Report, replies: Reply[]) {
  // Player text is escaped: a name like "**admin**" or a text with links must not format the embed.
  const embed = new EmbedBuilder()
    .setTitle(`Репорт #${report.id} · ${escapeMarkdown(report.playerName)}`)
    .setDescription(escapeMarkdown(report.text))
    .setColor(STATUS[report.status].color)
    .addFields({ name: 'Статус', value: STATUS[report.status].label, inline: true })
    .setFooter({ text: `Аккаунт ${report.accountId} · персонаж ${report.characterId}` })
    .setTimestamp(report.createdAt);

  if (report.claimedBy) {
    embed.addFields({ name: 'Взял', value: escapeMarkdown(report.claimedBy.name), inline: true });
  }
  if (report.closedByName) {
    embed.addFields({ name: 'Закрыл', value: escapeMarkdown(report.closedByName), inline: true });
  }
  for (const reply of replies.slice(-SHOWN_REPLIES)) {
    const note = reply.delivered ? '' : '\n⚠ Игрок был не в сети, ответ не доставлен';
    embed.addFields({
      name: `Ответ ${escapeMarkdown(reply.authorName)}`,
      value: `${escapeMarkdown(reply.text)}${note}`,
    });
  }

  const closed = report.status === 'closed';
  const buttons = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(reportCustomId('claim', report.id))
      .setLabel('Взять')
      .setStyle(ButtonStyle.Primary)
      .setDisabled(report.status !== 'open'),
    new ButtonBuilder()
      .setCustomId(reportCustomId('reply', report.id))
      .setLabel('Ответить')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(closed),
    new ButtonBuilder()
      .setCustomId(reportCustomId('close', report.id))
      .setLabel('Закрыть')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(closed),
  );

  return { embeds: [embed], components: [buttons] };
}

export function renderReplyModal(reportId: number): ModalBuilder {
  return new ModalBuilder()
    .setCustomId(reportCustomId('reply', reportId))
    .setTitle(`Ответ на репорт #${reportId}`)
    .addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId(REPLY_FIELD)
          .setLabel('Ответ игроку (придёт ему в игру)')
          .setStyle(TextInputStyle.Paragraph)
          .setMaxLength(MAX_REPLY)
          .setRequired(true),
      ),
    );
}
