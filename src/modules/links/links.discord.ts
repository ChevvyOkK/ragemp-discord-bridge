import { Events, MessageFlags, type ChatInputCommandInteraction, type Client } from 'discord.js';
import type { Logger } from '../../core/logger.js';
import type { LinksService } from './links.service.js';
import { CODE_OPTION, isCodeFormat, LINK_TEXT, linkCommand, unlinkCommand } from './links.view.js';

// Both commands are for players, not admins, and the reply is visible only to the one who ran
// them: the code and the result are nobody else's business.
export function registerLinks(client: Client, links: LinksService, log: Logger) {
  const reply = (interaction: ChatInputCommandInteraction, content: string) =>
    interaction.reply({ content, flags: MessageFlags.Ephemeral });

  async function onLink(interaction: ChatInputCommandInteraction): Promise<void> {
    const code = interaction.options.getString(CODE_OPTION, true).trim();
    if (!isCodeFormat(code)) {
      await reply(interaction, LINK_TEXT.bad_format);
      return;
    }
    const result = await links.link(interaction.user.id, interaction.user.username, code);
    await reply(interaction, result.ok ? LINK_TEXT.linked : LINK_TEXT[result.error]);
  }

  async function onUnlink(interaction: ChatInputCommandInteraction): Promise<void> {
    const removed = await links.unlink(interaction.user.id);
    await reply(interaction, removed ? LINK_TEXT.unlinked : LINK_TEXT.not_linked);
  }

  client.on(Events.InteractionCreate, (interaction) => {
    if (!interaction.isChatInputCommand()) return;
    const handler =
      interaction.commandName === linkCommand.name
        ? onLink
        : interaction.commandName === unlinkCommand.name
          ? onUnlink
          : null;
    handler?.(interaction).catch((err: unknown) => log.error({ err }, 'Link command failed'));
  });
}
