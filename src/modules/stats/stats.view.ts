import { EmbedBuilder, SlashCommandBuilder } from 'discord.js';
import type { Period, Stats } from './stats.service.js';

// Pure rendering: stats in, embed out.

export const PERIOD_LABEL: Record<Period, string> = {
  day: 'за сутки',
  week: 'за неделю',
  month: 'за месяц',
};

export const statsCommand = new SlashCommandBuilder()
  .setName('stats')
  .setDescription('Статистика репортов')
  .addStringOption((option) =>
    option
      .setName('period')
      .setDescription('Период (по умолчанию неделя)')
      .addChoices(
        { name: 'День', value: 'day' },
        { name: 'Неделя', value: 'week' },
        { name: 'Месяц', value: 'month' },
      ),
  );

export function formatDuration(totalSeconds: number): string {
  const seconds = Math.round(totalSeconds);
  if (seconds < 60) return `${seconds} сек`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} мин`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ч ${minutes % 60} мин`;
  return `${Math.floor(hours / 24)} д ${hours % 24} ч`;
}

const duration = (seconds: number | null) => (seconds === null ? '—' : formatDuration(seconds));

export function renderStats(stats: Stats) {
  const embed = new EmbedBuilder()
    .setTitle(`Статистика репортов ${PERIOD_LABEL[stats.period]}`)
    .setColor(0x5865f2)
    .addFields(
      { name: 'Создано', value: String(stats.created), inline: true },
      { name: 'Закрыто', value: String(stats.closed), inline: true },
      { name: 'Ещё открыто', value: String(stats.open), inline: true },
      { name: 'Первый ответ, медиана', value: duration(stats.medianFirstReplySeconds), inline: true },
      { name: 'Первый ответ, среднее', value: duration(stats.avgFirstReplySeconds), inline: true },
      { name: 'Без ответа больше часа', value: String(stats.unanswered), inline: true },
      {
        name: 'Топ админов по закрытым',
        value: stats.topAdmins.length
          ? stats.topAdmins
              .map(
                (admin, i) =>
                  `${i + 1}. <@${admin.discordId}> — закрыто ${admin.closed}, ответов ${admin.replies}`,
              )
              .join('\n')
          : 'Закрытых репортов нет',
      },
    );
  return { embeds: [embed] };
}
