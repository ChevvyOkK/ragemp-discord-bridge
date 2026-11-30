import { describe, expect, it } from 'vitest';
import { loadConfig, loadDbConfig } from '../../src/core/config.js';

const id = (n: number) => String(100000000000000000n + BigInt(n));

const validEnv = {
  DISCORD_TOKEN: 'token',
  DISCORD_APP_ID: id(1),
  DISCORD_GUILD_ID: id(2),
  DISCORD_REPORTS_CHANNEL_ID: id(3),
  DISCORD_ALERTS_CHANNEL_ID: id(4),
  DISCORD_ADMIN_LOG_CHANNEL_ID: id(5),
  DISCORD_ADMIN_ROLE_ID: id(6),
  DB_HOST: '127.0.0.1',
  DB_PORT: '3307',
  DB_NAME: 'bridge',
  DB_USER: 'bridge',
  DB_PASSWORD: 'secret',
  AMQP_URL: 'amqp://bridge:secret@127.0.0.1:5672',
};

describe('loadConfig', () => {
  it('parses a complete env, defaulting the log level', () => {
    const config = loadConfig(validEnv);

    expect(config.discord.reportsChannelId).toBe(id(3));
    expect(config.db).toEqual({
      host: '127.0.0.1',
      port: 3307,
      database: 'bridge',
      user: 'bridge',
      password: 'secret',
    });
    expect(config.logLevel).toBe('info');
  });

  it('lists every problem at once', () => {
    const env = { ...validEnv, DISCORD_TOKEN: '', DISCORD_GUILD_ID: 'general', AMQP_URL: 'http://rabbit' };
    expect(() => loadConfig(env)).toThrow(/DISCORD_TOKEN[\s\S]*DISCORD_GUILD_ID[\s\S]*AMQP_URL/);
  });

  it.each(['0', '70000', 'abc'])('rejects DB_PORT %s', (port) => {
    expect(() => loadDbConfig({ ...validEnv, DB_PORT: port })).toThrow('DB_PORT');
  });

  it('needs only database settings for migrations', () => {
    const { DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD } = validEnv;
    expect(loadDbConfig({ DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD }).port).toBe(3307);
  });
});
