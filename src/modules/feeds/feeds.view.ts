import { EmbedBuilder, escapeMarkdown } from 'discord.js';

const escape = (text: string) => escapeMarkdown(text, { maskedLink: true });

// Pure rendering: broker payload in, embed out. Everything from the game is escaped: names and
// details can contain player-chosen text.

export interface AlertView {
  alertType: string;
  playerName: string;
  characterId: number | null;
  details: Record<string, unknown>;
}

export interface AdminActionView {
  adminLogin: string;
  action: string;
  targetName: string | null;
  details: Record<string, unknown>;
}

export type Severity = 'low' | 'medium' | 'high';

const SEVERITY: Record<Severity, { label: string; color: number }> = {
  low: { label: 'Низкая', color: 0xf0b232 },
  medium: { label: 'Средняя', color: 0xf97316 },
  high: { label: 'Высокая', color: 0xff5c5c },
};
const ADMIN_ACTION_COLOR = 0x5865f2;

// Discord caps an embed at 25 fields and 6000 characters in total; escaping can double a string.
// These limits keep the worst case (10 fields) well under that.
const MAX_FIELDS = 10;
const MAX_KEY = 40;
const MAX_VALUE = 150;

/** The game may put `severity` into `details`; anything else (or nothing) is shown as medium. */
export function severityOf(details: Record<string, unknown>): Severity {
  const value = details.severity;
  return value === 'low' || value === 'medium' || value === 'high' ? value : 'medium';
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function stringify(value: unknown): string {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text === undefined || text === '' ? '—' : text;
}

/** Skips `skip` keys; reports how many entries didn't fit. */
export function detailFields(details: Record<string, unknown>, skip: string[] = []) {
  const entries = Object.entries(details).filter(([key]) => !skip.includes(key));
  const fields = entries.slice(0, MAX_FIELDS).map(([key, value]) => ({
    name: escape(truncate(key, MAX_KEY)),
    value: escape(truncate(stringify(value), MAX_VALUE)),
    inline: true,
  }));
  return { fields, hidden: Math.max(0, entries.length - MAX_FIELDS) };
}

export function renderAlert(alert: AlertView, at: Date) {
  const severity = SEVERITY[severityOf(alert.details)];
  const { fields, hidden } = detailFields(alert.details, ['severity']);
  const embed = new EmbedBuilder()
    .setTitle(`🚨 ${escape(alert.alertType)} · ${escape(alert.playerName)}`)
    .setColor(severity.color)
    .addFields({ name: 'Важность', value: severity.label, inline: true }, ...fields)
    .setTimestamp(at);
  if (alert.characterId !== null) embed.setFooter({ text: `Персонаж ${alert.characterId}` });
  if (hidden > 0) embed.setDescription(`Ещё полей: ${hidden}`);
  return { embeds: [embed] };
}

export function renderAdminAction(action: AdminActionView, at: Date) {
  const { fields, hidden } = detailFields(action.details);
  const embed = new EmbedBuilder()
    .setTitle(`🛡 ${escape(action.action)}`)
    .setColor(ADMIN_ACTION_COLOR)
    .addFields(
      { name: 'Админ', value: escape(action.adminLogin), inline: true },
      { name: 'Цель', value: action.targetName ? escape(action.targetName) : '—', inline: true },
      ...fields,
    )
    .setTimestamp(at);
  if (hidden > 0) embed.setDescription(`Ещё полей: ${hidden}`);
  return { embeds: [embed] };
}
