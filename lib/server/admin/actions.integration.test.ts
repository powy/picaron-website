// The back-office's actions against a real Postgres (DATABASE_URL, e.g.
// `npm run db:local:up`), through the router, with a fake mailer.

import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { AdminOrderDetail } from '../../admin/order';
import { getPool } from '../db';
import type { EmailMessage } from '../email/order-confirmation';
import { createOrder } from '../orders/create-order';
import { ADDRESS, RELAY } from '../test-fixtures';
import { loadAdminConfig } from './config';
import type { AdminContext } from './context';
import { routeAdmin } from './router';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is not set — see scripts/db/README.md');

const pool = getPool(databaseUrl);
const config = loadAdminConfig({ APP_ENV: 'local', DATABASE_URL: databaseUrl, ADMIN_AUTH: 'mock' });
const marker = `Zz${randomBytes(6).toString('hex')}`;
const createdIds: number[] = [];
const PARTNER = 'marie@picaron.fr';

before(async () => {
  await pool.query(readFileSync(path.join(process.cwd(), 'scripts/db/schema.sql'), 'utf8'));
});

after(async () => {
  await pool.query('DELETE FROM historique_commandes WHERE commande_id = ANY($1::int[])', [createdIds]);
  await pool.query('DELETE FROM commandes WHERE id = ANY($1::int[])', [createdIds]);
  await pool.end();
});

async function seed(status = 'paid', { locale = 'fr', tracking = null as string | null } = {}): Promise<number> {
  const { id } = await createOrder(pool, {
    locale,
    items: [{ productId: 'boucaniers', quantity: 1 }],
    shippingMethod: 'mondial_relay',
    billingAddress: { ...ADDRESS, lastName: marker },
    relay: RELAY,
  });
  createdIds.push(id);
  await pool.query('UPDATE commandes SET statut = $2, numero_suivi = $3 WHERE id = $1', [id, status, tracking]);
  return id;
}

/** A mailer that records what it is asked to send, and fails while `failing` is true. */
function fakeMailer() {
  const sent: EmailMessage[] = [];
  const state = { failing: false };
  const sendEmail = async (message: EmailMessage) => {
    // Slow enough for two simultaneous calls to overlap.
    await new Promise((resolve) => setTimeout(resolve, 20));
    if (state.failing) throw new Error(`550 mailbox ${message.to} unavailable`);
    sent.push(message);
  };
  return { sent, state, sendEmail };
}

function api(sendEmail: AdminContext['sendEmail']) {
  const ctx: AdminContext = { config, pool, authenticate: async () => PARTNER, sendEmail };
  return async (id: number, action: string, body: unknown = {}) => {
    const response = await routeAdmin(
      {
        method: 'POST',
        path: `/admin/orders/${id}/${action}`,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
      () => ctx
    );
    const answer = response.body as AdminOrderDetail & { error?: { code: string } };
    return { status: response.status, order: answer, code: answer.error?.code };
  };
}

async function stored(id: number) {
  const { rows } = await pool.query(
    'SELECT statut, numero_suivi, date_expedition, email_expedition_envoye_le FROM commandes WHERE id = $1',
    [id]
  );
  return rows[0];
}

async function history(id: number) {
  const { rows } = await pool.query(
    'SELECT associe_email, action, details FROM historique_commandes WHERE commande_id = $1 ORDER BY id',
    [id]
  );
  return rows;
}

test('BO-R14: marking a paid order shipped stores the tracking number and the date', async () => {
  const id = await seed();
  const mailer = fakeMailer();
  const before = Date.now();
  const { status, order } = await api(mailer.sendEmail)(id, 'ship', { trackingNumber: ' 12345678 ' });
  assert.equal(status, 200);
  assert.equal(order.status, 'shipped');
  assert.equal(order.trackingNumber, '12345678');
  assert.ok(Date.parse(order.shippedAt!) >= before - 5000);
  const row = await stored(id);
  assert.equal(row.statut, 'shipped');
  assert.equal(row.numero_suivi, '12345678');
  assert.ok(row.date_expedition);
});

test('BO-R14: only a paid order can be marked shipped', async () => {
  const mailer = fakeMailer();
  for (const status of ['pending', 'failed', 'shipped', 'cancelled']) {
    const id = await seed(status);
    const answer = await api(mailer.sendEmail)(id, 'ship', { trackingNumber: '12345678' });
    assert.equal(answer.status, 409, status);
    assert.equal(answer.code, 'order_changed');
    assert.equal((await stored(id)).statut, status);
    assert.deepEqual(await history(id), []);
  }
  assert.equal(mailer.sent.length, 0);
});

test('BO-R15: a paid order can be cancelled, without any email', async () => {
  const id = await seed();
  const mailer = fakeMailer();
  const { status, order } = await api(mailer.sendEmail)(id, 'cancel');
  assert.equal(status, 200);
  assert.equal(order.status, 'cancelled');
  assert.equal((await stored(id)).statut, 'cancelled');
  assert.equal(mailer.sent.length, 0);
});

test('BO-R15: only a paid order can be cancelled', async () => {
  for (const status of ['pending', 'failed', 'shipped', 'cancelled']) {
    const id = await seed(status);
    assert.equal((await api(null)(id, 'cancel')).status, 409, status);
    assert.equal((await stored(id)).statut, status);
    assert.deepEqual(await history(id), []);
  }
});

test('BO-R16: the tracking number of a shipped order is corrected, and no email goes again', async () => {
  const id = await seed();
  const mailer = fakeMailer();
  const call = api(mailer.sendEmail);
  const shipped = await call(id, 'ship', { trackingNumber: 'WRONG1' });
  const { status, order } = await call(id, 'tracking', { trackingNumber: 'RIGHT2', previousTrackingNumber: 'WRONG1' });
  assert.equal(status, 200);
  assert.equal(order.trackingNumber, 'RIGHT2');
  assert.equal(order.status, 'shipped');
  assert.equal(order.shippedAt, shipped.order.shippedAt);
  assert.equal(order.shippingEmailSentAt, shipped.order.shippingEmailSentAt);
  assert.equal(mailer.sent.length, 1);
});

test('BO-R16: a shipped order without a tracking number can be given one', async () => {
  const id = await seed('shipped');
  const { status, order } = await api(null)(id, 'tracking', { trackingNumber: 'A1', previousTrackingNumber: null });
  assert.equal(status, 200);
  assert.equal(order.trackingNumber, 'A1');
});

test('BO-R16, BO-R18: a correction of an order that is not shipped, or whose number changed, is a 409', async () => {
  const paid = await seed('paid');
  assert.equal((await api(null)(paid, 'tracking', { trackingNumber: 'B', previousTrackingNumber: null })).status, 409);
  const shipped = await seed('shipped', { tracking: 'NEWER' });
  const stale = await api(null)(shipped, 'tracking', { trackingNumber: 'B', previousTrackingNumber: 'OLDER' });
  assert.equal(stale.status, 409);
  assert.equal(stale.code, 'order_changed');
  assert.equal((await stored(shipped)).numero_suivi, 'NEWER');
  assert.deepEqual(await history(shipped), []);
});

test('BO-R17: each action adds one history row with the partner and what changed', async () => {
  const id = await seed();
  const call = api(fakeMailer().sendEmail);
  await call(id, 'ship', { trackingNumber: 'A1' });
  const { order } = await call(id, 'tracking', { trackingNumber: 'B2', previousTrackingNumber: 'A1' });
  assert.deepEqual(await history(id), [
    { associe_email: PARTNER, action: 'shipped', details: { trackingNumber: 'A1' } },
    { associe_email: PARTNER, action: 'tracking_corrected', details: { trackingNumber: 'B2', previousTrackingNumber: 'A1' } },
  ]);
  assert.deepEqual(order.history.map((entry) => entry.action), ['shipped', 'tracking_corrected']);

  const cancelled = await seed();
  await call(cancelled, 'cancel');
  assert.deepEqual(await history(cancelled), [{ associe_email: PARTNER, action: 'cancelled', details: {} }]);
});

test('BO-R18: two simultaneous clicks ship once: one row, one email', async () => {
  const id = await seed();
  const mailer = fakeMailer();
  const call = api(mailer.sendEmail);
  const answers = await Promise.all([
    call(id, 'ship', { trackingNumber: 'A1' }),
    call(id, 'ship', { trackingNumber: 'A1' }),
  ]);
  assert.deepEqual(answers.map((answer) => answer.status).sort(), [200, 409]);
  assert.equal((await history(id)).length, 1);
  assert.equal(mailer.sent.length, 1);
});

test('BO-R18: shipping and cancelling at the same time: only one applies', async () => {
  const id = await seed();
  const call = api(fakeMailer().sendEmail);
  const answers = await Promise.all([call(id, 'ship', { trackingNumber: 'A1' }), call(id, 'cancel')]);
  assert.deepEqual(answers.map((answer) => answer.status).sort(), [200, 409]);
  assert.equal((await history(id)).length, 1);
});

test('BO-R18: two simultaneous corrections apply once', async () => {
  const id = await seed('shipped', { tracking: 'A1' });
  const call = api(null);
  const body = { trackingNumber: 'B2', previousTrackingNumber: 'A1' };
  const answers = await Promise.all([call(id, 'tracking', body), call(id, 'tracking', body)]);
  assert.deepEqual(answers.map((answer) => answer.status).sort(), [200, 409]);
  assert.equal((await history(id)).length, 1);
});

test('BO-R18: an action on an order that does not exist is a 404', async () => {
  for (const action of ['ship', 'cancel', 'tracking', 'shipping-email']) {
    const answer = await api(null)(2147483647, action, { trackingNumber: 'A', previousTrackingNumber: null });
    assert.equal(answer.status, 404, action);
    assert.equal(answer.code, 'order_not_found');
  }
});

test("BO-R19: marking shipped emails the customer in the order's language", async () => {
  for (const [locale, greeting] of [['fr', /Bonjour/], ['en', /Hello/]] as const) {
    const id = await seed('paid', { locale });
    const mailer = fakeMailer();
    await api(mailer.sendEmail)(id, 'ship', { trackingNumber: '12345678' });
    assert.equal(mailer.sent.length, 1);
    assert.equal(mailer.sent[0].to, ADDRESS.email);
    assert.match(mailer.sent[0].text, greeting);
    assert.match(mailer.sent[0].text, /12345678/);
    assert.ok(mailer.sent[0].text.includes(RELAY.Nom));
  }
});

test('BO-R20: the order stores when the email went out, and it cannot be sent again', async () => {
  const id = await seed();
  const mailer = fakeMailer();
  const call = api(mailer.sendEmail);
  const { order } = await call(id, 'ship', { trackingNumber: 'A1' });
  assert.ok(order.shippingEmailSentAt);
  assert.ok((await stored(id)).email_expedition_envoye_le);
  const again = await call(id, 'shipping-email');
  assert.equal(again.status, 409);
  assert.equal(mailer.sent.length, 1);
});

test('BO-R20: when sending fails the order stays shipped, then a resend gets it out', async () => {
  const id = await seed();
  const mailer = fakeMailer();
  mailer.state.failing = true;
  const call = api(mailer.sendEmail);
  const logged: unknown[] = [];
  const consoleError = mock.method(console, 'error', (...args: unknown[]) => logged.push(...args));
  try {
    const shipped = await call(id, 'ship', { trackingNumber: 'A1' });
    assert.equal(shipped.status, 200);
    assert.equal(shipped.order.status, 'shipped');
    assert.equal(shipped.order.shippingEmailSentAt, null);

    const failed = await call(id, 'shipping-email');
    assert.equal(failed.status, 502);
    assert.equal(failed.code, 'email_not_sent');
    assert.equal((await stored(id)).email_expedition_envoye_le, null);
  } finally {
    consoleError.mock.restore();
  }
  // The failure is logged, without the customer's address.
  assert.ok(logged.length > 0);
  assert.doesNotMatch(logged.map(String).join('\n'), new RegExp(ADDRESS.email));
  // A resend that failed is not an action done.
  assert.deepEqual((await history(id)).map((row) => row.action), ['shipped']);

  mailer.state.failing = false;
  const resent = await call(id, 'shipping-email');
  assert.equal(resent.status, 200);
  assert.ok(resent.order.shippingEmailSentAt);
  assert.equal(mailer.sent.length, 1);
  assert.deepEqual((await history(id)).map((row) => row.action), ['shipped', 'shipping_email_resent']);
});

test('BO-R20: two simultaneous resends send one email', async () => {
  const id = await seed('shipped', { tracking: 'A1' });
  const mailer = fakeMailer();
  const call = api(mailer.sendEmail);
  const answers = await Promise.all([call(id, 'shipping-email'), call(id, 'shipping-email')]);
  assert.deepEqual(answers.map((answer) => answer.status).sort(), [200, 409]);
  assert.equal(mailer.sent.length, 1);
  assert.equal((await history(id)).length, 1);
});

test('BO-R20: only a shipped order with a tracking number has an email to send', async () => {
  const mailer = fakeMailer();
  for (const id of [await seed('paid'), await seed('cancelled'), await seed('shipped')]) {
    assert.equal((await api(mailer.sendEmail)(id, 'shipping-email')).status, 409);
  }
  assert.equal(mailer.sent.length, 0);
});

test('BO-R20: when no customer can be emailed, the order is shipped and the email marked unsent', async () => {
  const id = await seed();
  const consoleError = mock.method(console, 'error', () => {});
  try {
    const shipped = await api(null)(id, 'ship', { trackingNumber: 'A1' });
    assert.equal(shipped.status, 200);
    assert.equal(shipped.order.status, 'shipped');
    assert.equal(shipped.order.shippingEmailSentAt, null);
    assert.equal((await api(null)(id, 'shipping-email')).status, 502);
  } finally {
    consoleError.mock.restore();
  }
});
