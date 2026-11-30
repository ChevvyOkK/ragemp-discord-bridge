import { SlashCommandBuilder } from 'discord.js';
import type { LinkError } from './links.service.js';

export const CODE_OPTION = 'code';

export const linkCommand = new SlashCommandBuilder()
  .setName('link')
  .setDescription('Привязать Discord к игровому аккаунту')
  .addStringOption((option) =>
    option
      .setName(CODE_OPTION)
      .setDescription('Код из игры (команда /link в игре)')
      .setRequired(true)
      .setMinLength(6)
      .setMaxLength(6),
  );

export const unlinkCommand = new SlashCommandBuilder()
  .setName('unlink')
  .setDescription('Отвязать Discord от игрового аккаунта');

export const LINK_TEXT: Record<LinkError | 'linked' | 'unlinked' | 'not_linked' | 'bad_format', string> = {
  linked: '✅ Аккаунт привязан. Игра уже знает об этом.',
  unlinked: 'Привязка удалена.',
  not_linked: 'Ваш Discord не привязан ни к одному аккаунту.',
  bad_format: 'Код состоит из 6 цифр.',
  invalid_code: 'Код неверный, просрочен или уже использован. Запросите новый в игре.',
  discord_taken: 'Этот Discord уже привязан к аккаунту. Сначала выполните /unlink.',
  account_taken: 'Этот игровой аккаунт уже привязан к другому Discord.',
  too_many_attempts: 'Слишком много неверных кодов. Попробуйте через 15 минут.',
};

export function isCodeFormat(input: string): boolean {
  return /^\d{6}$/.test(input);
}
