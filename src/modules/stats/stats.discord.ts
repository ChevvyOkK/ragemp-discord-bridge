import { Events, MessageFlags, type ChatInputCommandInteraction, type Client } from 'discord.js';
import type { DiscordConfig } from '../../core/config.js';
import type { Logger } from '../../core/logger.js';
import { ERROR_TEXT } from '../reports/reports.view.js';
import type { Period, StatsService } from './stats.service.js';
import { renderStats, statsCommand } from './stats.view.js';

// Guild commands, not global ones: they appear instantly (global ones can take up to an hour) and
// only on the one server this bot serves. `set` replaces the whole list, so repeating it on every
// start is idempotent.
export async function publishCommands(client: Client, config: DiscordConfig): Promise<void> {
  const guild = await client.guilds.fetch(config.guildId);
  await guild.commands.set([statsCommand.toJSON()]);
}

export function registerStats(client: Client, stats: StatsService, config: DiscordConfig, log: Logger) {
  async function onCommand(interaction: ChatInputCommandInteraction): Promise<void> {
    if (!interaction.inCachedGuild() || !interaction.member.roles.cache.has(config.adminRoleId)) {
      await interaction.reply({ content: ERROR_TEXT.not_admin, flags: MessageFlags.Ephemeral });
      return;
    }
    const period = (interaction.options.getString('period') ?? 'week') as Period;
    await interaction.reply({
      ...renderStats(await stats.report(period)),
      // Admins are shown as <@id>: they must render as names without pinging anyone.
      allowedMentions: { parse: [] },
      flags: MessageFlags.Ephemeral,
    });
  }

  client.on(Events.InteractionCreate, (interaction) => {
    if (!interaction.isChatInputCommand() || interaction.commandName !== statsCommand.name) return;
    onCommand(interaction).catch((err: unknown) => log.error({ err }, 'Stats command failed'));
  });
}
