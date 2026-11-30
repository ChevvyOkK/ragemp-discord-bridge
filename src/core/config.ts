import { z } from 'zod';

type Env = Record<string, string | undefined>;

// Discord snowflake ids are 17-20 digit numbers, kept as strings (they don't fit in a JS number).
const snowflake = z.string().regex(/^\d{17,20}$/, 'must be a Discord id (17-20 digits)');
const required = z.string().trim().min(1, 'is required');

const discordSchema = z.object({
  DISCORD_TOKEN: required,
  DISCORD_APP_ID: snowflake,
  DISCORD_GUILD_ID: snowflake,
  DISCORD_REPORTS_CHANNEL_ID: snowflake,
  DISCORD_ALERTS_CHANNEL_ID: snowflake,
  DISCORD_ADMIN_LOG_CHANNEL_ID: snowflake,
  DISCORD_ADMIN_ROLE_ID: snowflake,
});

const dbSchema = z.object({
  DB_HOST: required,
  DB_PORT: z.coerce.number().int().min(1).max(65535),
  DB_NAME: required,
  DB_USER: required,
  DB_PASSWORD: required,
});

const runtimeSchema = z.object({
  AMQP_URL: z.string().regex(/^amqps?:\/\//, 'must start with amqp:// or amqps://'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
});

export interface DbConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
}

export interface DiscordConfig {
  token: string;
  appId: string;
  guildId: string;
  reportsChannelId: string;
  alertsChannelId: string;
  adminLogChannelId: string;
  adminRoleId: string;
}

export interface Config {
  discord: DiscordConfig;
  db: DbConfig;
  amqpUrl: string;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
}

// Takes env as an argument so tests don't touch process.env. Fails at startup, with every problem
// listed at once, instead of on the first Discord call an hour later.
export function loadConfig(env: Env): Config {
  // One schema for everything, so a single parse reports problems from every group together.
  const all = parse(z.object({ ...discordSchema.shape, ...dbSchema.shape, ...runtimeSchema.shape }), env);
  return {
    discord: {
      token: all.DISCORD_TOKEN,
      appId: all.DISCORD_APP_ID,
      guildId: all.DISCORD_GUILD_ID,
      reportsChannelId: all.DISCORD_REPORTS_CHANNEL_ID,
      alertsChannelId: all.DISCORD_ALERTS_CHANNEL_ID,
      adminLogChannelId: all.DISCORD_ADMIN_LOG_CHANNEL_ID,
      adminRoleId: all.DISCORD_ADMIN_ROLE_ID,
    },
    db: {
      host: all.DB_HOST,
      port: all.DB_PORT,
      database: all.DB_NAME,
      user: all.DB_USER,
      password: all.DB_PASSWORD,
    },
    amqpUrl: all.AMQP_URL,
    logLevel: all.LOG_LEVEL,
  };
}

/** Database settings alone: what migrations and integration tests need. */
export function loadDbConfig(env: Env): DbConfig {
  const db = parse(dbSchema, env);
  return {
    host: db.DB_HOST,
    port: db.DB_PORT,
    database: db.DB_NAME,
    user: db.DB_USER,
    password: db.DB_PASSWORD,
  };
}

function parse<T extends z.ZodType>(schema: T, env: Env): z.infer<T> {
  const result = schema.safeParse(env);
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) => `${issue.path.join('.')} ${issue.message}`);
  throw new Error(`Invalid environment:\n  ${problems.join('\n  ')}`);
}
