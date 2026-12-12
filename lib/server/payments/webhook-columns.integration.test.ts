// The payment webhook names its columns (BO-D30): it never loads an order's
// label file. Against a real Postgres, like payment-flow.integration.test.ts.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type pg from 'pg';
import type { MockPaymentOutcome } from '../../checkout/order';
import { getPool } from '../db';
import type { EmailMessage } from '../email/order-confirmation';
import { createOrder } from '../orders/create-order';
import { ORDER_ROW_COLUMNS } from '../orders/get-order';
import { ADDRESS, RELAY } from '../test-fixtures';
import { createPaymentIntentForOrder } from './create-payment-intent';
import { handlePaymentEvent } from './handle-payment-event';
import { buildMockPaymentEvent, createMockProvider } from './mock-provider';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is not set — see scripts/db/README.md');

const pool = getPool(databaseUrl);
const createdIds: number[] = [];

before(async () => {
  await pool.query(readFileSync(path.join(process.cwd(), 'scripts/db/schema.sql'), 'utf8'));
});

after(async () => {
  if (createdIds.length) await pool.query('DELETE FROM commandes WHERE id = ANY($1::int[])', [createdIds]);
  await pool.end();
});

/** A pool that also notes the columns every query gave back, in or out of a transaction. */
function recordingPool() {
  const returned: string[][] = [];
  const record = (db: pg.Pool | pg.PoolClient) => async (text: string, values?: unknown[]) => {
    const result = await db.query(text, values);
    // BEGIN and COMMIT give back no field.
    if (result.fields.length) returned.push(result.fields.map((field) => field.name));
    return result;
  };
  const spy = {
    query: record(pool),
    connect: async () => {
      const client = await pool.connect();
      return { query: record(client), release: () => client.release() };
    },
  } as unknown as pg.Pool;
  return { spy, returned };
}

/** Pays (or declines) an order that holds a label file, and returns what the webhook read and sent. */
async function deliverToOrderWithLabel(outcome: MockPaymentOutcome) {
  const { id, publicId } = await createOrder(pool, {
    locale: 'fr',
    items: [{ productId: 'boucaniers', quantity: 1 }],
    shippingMethod: 'mondial_relay',
    billingAddress: ADDRESS,
    relay: RELAY,
  });
  createdIds.push(id);
  const intent = await createPaymentIntentForOrder(pool, createMockProvider(), publicId);
  assert.equal(intent.alreadyPaid, false);
  const { paymentIntentId } = intent as { paymentIntentId: string };
  await pool.query('UPDATE commandes SET etiquette = $1 WHERE id = $2', [Buffer.from('%PDF-label'), id]);

  const { spy, returned } = recordingPool();
  const sent: EmailMessage[] = [];
  const result = await handlePaymentEvent(
    {
      pool: spy,
      sendEmail: async (message) => void sent.push(message),
      siteUrl: 'http://localhost:3000',
      teamNotification: { to: 'equipe@exemple.fr', appEnv: 'staging' },
      log: { info() {}, warn() {}, error() {} },
    },
    buildMockPaymentEvent(paymentIntentId, outcome)
  );
  assert.equal(result.emailError, null);
  return { returned, recipients: sent.map((message) => message.to) };
}

/** The reads of a whole order: the ones that give back the customer's address. */
const orderReads = (returned: string[][]) => returned.filter((columns) => columns.includes('email_client'));

test('a paid event claims the confirmation email without loading the label file', async () => {
  const { returned, recipients } = await deliverToOrderWithLabel('succeeded');
  assert.deepEqual(recipients, [ADDRESS.email, 'equipe@exemple.fr']);
  assert.equal(returned.flat().includes('etiquette'), false);
  assert.deepEqual(orderReads(returned).map((columns) => [...columns].sort()), [[...ORDER_ROW_COLUMNS].sort()]);
});

test('a failed event tells the team without loading the label file', async () => {
  const { returned, recipients } = await deliverToOrderWithLabel('declined');
  assert.deepEqual(recipients, ['equipe@exemple.fr']);
  assert.equal(returned.flat().includes('etiquette'), false);
  assert.deepEqual(orderReads(returned).map((columns) => [...columns].sort()), [[...ORDER_ROW_COLUMNS].sort()]);
});
