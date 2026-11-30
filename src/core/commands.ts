import type { Client, RESTPostAPIChatInputApplicationCommandsJSONBody } from 'discord.js';
import type { DiscordConfig } from './config.js';

// Guild commands, not global ones: they appear instantly (global ones can take up to an hour) and
// only on the one server this bot serves. `set` replaces the whole list, so repeating it on every
// start is idempotent, and a command removed from the code disappears from Discord.
export async function publishCommands(
  client: Client,
  config: DiscordConfig,
  commands: RESTPostAPIChatInputApplicationCommandsJSONBody[],
): Promise<void> {
  const guild = await client.guilds.fetch(config.guildId);
  await guild.commands.set(commands);
}
