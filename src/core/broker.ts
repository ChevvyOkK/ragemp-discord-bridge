import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import amqp, { type ChannelModel, type ConfirmChannel, type ConsumeMessage } from 'amqplib';
import type { z } from 'zod';
import { QUEUES, type ToGameMessage } from '../contract/messages.js';
import type { Logger } from './logger.js';

const DEAD_LETTER_EXCHANGE = 'dead-letters';
const DEAD_LETTER_QUEUE = 'dead-letters';
// How long a failed message waits before going back to the queue: long enough for Discord or the
// database to recover from a blip, short enough not to stall the queue.
const RETRY_DELAY_MS = 5000;

export interface Broker {
  publish(queue: string, type: string, payload: unknown): Promise<void>;
  consume<T>(queue: string, schema: z.ZodType<T>, handle: (message: T) => Promise<void>): Promise<void>;
  close(): Promise<void>;
}

// Both queues are declared by both sides with the same settings, so whichever starts first creates them.
async function declareTopology(channel: ConfirmChannel): Promise<void> {
  await channel.assertExchange(DEAD_LETTER_EXCHANGE, 'fanout', { durable: true });
  await channel.assertQueue(DEAD_LETTER_QUEUE, { durable: true });
  await channel.bindQueue(DEAD_LETTER_QUEUE, DEAD_LETTER_EXCHANGE, '');
  for (const queue of Object.values(QUEUES)) {
    // durable + persistent messages: they survive a RabbitMQ restart. Rejected messages go to the
    // dead-letter queue instead of disappearing.
    await channel.assertQueue(queue, { durable: true, deadLetterExchange: DEAD_LETTER_EXCHANGE });
  }
}

export async function connectBroker(url: string, log: Logger): Promise<Broker> {
  const connection: ChannelModel = await amqp.connect(url);
  // A confirm channel: publish() resolves only after RabbitMQ has taken responsibility for the message.
  const channel = await connection.createConfirmChannel();
  await declareTopology(channel);
  // One unacknowledged message at a time per consumer: handlers run in order and a slow one
  // doesn't make RabbitMQ push the whole queue into memory.
  await channel.prefetch(1);

  connection.on('error', (err: Error) => log.error({ err }, 'RabbitMQ connection error'));

  return {
    async publish(queue, type, payload) {
      const message = { id: randomUUID(), type, at: new Date().toISOString(), payload };
      channel.sendToQueue(queue, Buffer.from(JSON.stringify(message)), {
        persistent: true,
        contentType: 'application/json',
        messageId: message.id,
      });
      await channel.waitForConfirms();
    },

    async consume(queue, schema, handle) {
      await channel.consume(queue, (raw: ConsumeMessage | null) => {
        if (!raw) return;
        void handleDelivery(raw);
      });

      async function handleDelivery(raw: ConsumeMessage): Promise<void> {
        const parsed = schema.safeParse(parseJson(raw.content));
        if (!parsed.success) {
          // A malformed message will never succeed: retrying it would block the queue forever.
          log.error({ queue, issues: parsed.error.issues }, 'Invalid message, dead-lettered');
          channel.nack(raw, false, false);
          return;
        }
        try {
          await handle(parsed.data);
          // Acknowledged only after the handler finished: a crash before this line means redelivery,
          // which is why every handler has to be idempotent.
          channel.ack(raw);
        } catch (err) {
          log.error({ err, queue }, `Handler failed, retrying in ${RETRY_DELAY_MS} ms`);
          await sleep(RETRY_DELAY_MS);
          channel.nack(raw, false, true);
        }
      }
    },

    async close() {
      await channel.close();
      await connection.close();
    },
  };
}

function parseJson(content: Buffer): unknown {
  try {
    return JSON.parse(content.toString('utf8'));
  } catch {
    return undefined;
  }
}

/** Publishes to the game server, with the payload checked against the contract at compile time. */
export function publishToGame<Type extends ToGameMessage['type']>(
  broker: Broker,
  type: Type,
  payload: Extract<ToGameMessage, { type: Type }>['payload'],
): Promise<void> {
  return broker.publish(QUEUES.toGame, type, payload);
}
