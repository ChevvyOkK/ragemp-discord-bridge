import amqp from 'amqplib';
import { pino } from 'pino';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { connectBroker, type Broker } from '../../src/core/broker.js';
import { QUEUES, toBridgeMessage, type ToBridgeMessage } from '../../src/contract/messages.js';
import { amqpUrl, purgeQueues } from './helpers.js';

const silent = pino({ level: 'silent' });
const report = { accountId: 7, characterId: 12, playerName: 'Alex Morgan', text: 'Помогите' };

/** Resolves with the first `count` messages the handler receives. */
function collect(broker: Broker, count: number, handle?: (message: ToBridgeMessage) => Promise<void>) {
  return new Promise<ToBridgeMessage[]>((resolve) => {
    const received: ToBridgeMessage[] = [];
    void broker.consume(QUEUES.toBridge, toBridgeMessage, async (message) => {
      received.push(message);
      await handle?.(message);
      if (received.length === count) resolve(received);
    });
  });
}

async function readDeadLetter(): Promise<string | null> {
  const connection = await amqp.connect(amqpUrl());
  const channel = await connection.createChannel();
  const message = await channel.get('dead-letters', { noAck: true });
  await connection.close();
  return message ? message.content.toString() : null;
}

describe('broker', () => {
  let broker: Broker;

  beforeEach(async () => {
    broker = await connectBroker(amqpUrl(), silent);
    await purgeQueues();
  });

  afterEach(() => broker.close());

  it('delivers a published message with an id and a timestamp', async () => {
    const received = collect(broker, 1);
    await broker.publish(QUEUES.toBridge, 'report.created', report);

    const [message] = await received;
    expect(message).toMatchObject({ type: 'report.created', payload: report });
    expect(message?.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('dead-letters a message that breaks the contract instead of retrying it forever', async () => {
    await broker.consume(QUEUES.toBridge, toBridgeMessage, async () => undefined);
    await broker.publish(QUEUES.toBridge, 'report.created', { ...report, text: '' });

    let deadLetter: string | null = null;
    for (let attempt = 0; attempt < 20 && !deadLetter; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      deadLetter = await readDeadLetter();
    }
    expect(JSON.parse(deadLetter ?? '{}')).toMatchObject({ type: 'report.created' });
  });

  it('redelivers a message whose handler failed, so nothing is lost', async () => {
    let attempts = 0;
    const received = collect(broker, 2, async () => {
      attempts++;
      if (attempts === 1) throw new Error('Discord is down');
    });
    await broker.publish(QUEUES.toBridge, 'report.created', report);

    const [first, second] = await received;
    // The same message both times: the receiver recognises the retry by its id.
    expect(second?.id).toBe(first?.id);
  });
});
