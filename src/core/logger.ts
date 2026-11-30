import { pino } from 'pino';

// Structured JSON logs: one line per event, easy to ship to Loki or Elastic and to search by field.
export const logger = pino({ level: process.env.LOG_LEVEL ?? 'info' });

export type Logger = typeof logger;
