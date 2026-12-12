// The admin API's list and detail against a real Postgres (DATABASE_URL, e.g.
// `npm run db:local:up`). Every order made here carries a unique marker in the
// customer name, so searching for it isolates them from other rows.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { AdminOrderDetail, AdminOrderList } from '../../admin/order';
import { getPool } from '../db';
import { createOrder } from '../orders/create-order';
import { ADDRESS, RELAY } from '../test-fixtures';
import { loadAdminConfig } from './config';
import { createAuthenticate, type AdminContext } from './context';
import { getOrderDetail } from './orders';
import { routeAdmin } from './router';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is not set — see scripts/db/README.md');

const pool = getPool(databaseUrl);
const config = loadAdminConfig({ APP_ENV: 'local', DATABASE_URL: databaseUrl, ADMIN_AUTH: 'mock' });
const ctx: AdminContext = { config, pool, authenticate: createAuthenticate(config) };
const marker = `Zz${randomBytes(6).toString('hex')}`;
const createdIds: number[] = [];

interface Seed {
  name: string;
  status: string;
  method?: 'mondial_relay' | 'colissimo';
  createdAt: string;
  email?: string;
  tracking?: string;
}

async function seed({ name, status, method = 'mondial_relay', createdAt, email, tracking }: Seed): Promise<number> {
  const billingAddress = { ...ADDRESS, firstName: name, lastName: marker, email: email ?? ADDRESS.email };
  const { id } = await createOrder(pool, {
    locale: 'fr',
    items: [{ productId: 'boucaniers', quantity: 1 }],
    shippingMethod: method,
    billingAddress,
    ...(method === 'mondial_relay' ? { relay: RELAY } : { deliveryAddress: { ...billingAddress, city: 'Lyon', postalCode: '69001' } }),
  });
  createdIds.push(id);
  await pool.query('UPDATE commandes SET statut = $2, date_creation = $3, numero_suivi = $4 WHERE id = $1', [
    id,
    status,
    createdAt,
    tracking ?? null,
  ]);
  return id;
}

const ids: Record<string, number> = {};

before(async () => {
  await pool.query(readFileSync(path.join(process.cwd(), 'scripts/db/schema.sql'), 'utf8'));
  ids.oldPaid = await seed({ name: 'Alice', status: 'paid', createdAt: '2026-11-01T10:00:00Z' });
  ids.newPaid = await seed({ name: 'Bruno', status: 'paid', method: 'colissimo', createdAt: '2026-11-20T10:00:00Z' });
  ids.shipped = await seed({
    name: 'Chloé',
    status: 'shipped',
    createdAt: '2026-11-10T10:00:00Z',
    email: `chloe.${marker}@exemple.fr`,
    tracking: `TRK${marker}`,
  });
  ids.pending = await seed({ name: 'David', status: 'pending', createdAt: '2026-11-15T10:00:00Z' });
  // 30 November at 23:30 UTC is already 1 December in France.
  ids.december = await seed({ name: 'Emma', status: 'cancelled', createdAt: '2026-11-30T23:30:00Z' });
});

after(async () => {
  await pool.query('DELETE FROM historique_commandes WHERE commande_id = ANY($1::int[])', [createdIds]);
  await pool.query('DELETE FROM commandes WHERE id = ANY($1::int[])', [createdIds]);
  await pool.end();
});

async function get(url: string) {
  return routeAdmin({ method: 'GET', path: url, headers: {}, body: '' }, () => ctx);
}

async function list(params: Record<string, string> = {}): Promise<AdminOrderList> {
  const response = await get(`/admin/orders?${new URLSearchParams({ q: marker, ...params })}`);
  assert.equal(response.status, 200);
  return response.body as AdminOrderList;
}
const idsOf = (result: AdminOrderList) => result.orders.map((order) => order.id);

async function detail(id: number): Promise<AdminOrderDetail> {
  const response = await get(`/admin/orders/${id}`);
  assert.equal(response.status, 200);
  return response.body as AdminOrderDetail;
}

test('BO-R6: each line of the list has what the partners need', async () => {
  const [order] = (await list({ status: 'shipped' })).orders;
  assert.deepEqual(order, {
    id: ids.shipped,
    reference: `PIC-${String(ids.shipped).padStart(6, '0')}`,
    createdAt: '2026-11-10T10:00:00.000Z',
    customerName: `Chloé ${marker}`,
    items: [{ productId: 'boucaniers', quantity: 1 }],
    totalCents: 7699,
    shippingMethod: 'mondial_relay',
    status: 'shipped',
    trackingNumber: `TRK${marker}`,
  });
});

test('BO-R7: the list opens on paid orders not yet shipped, oldest first', async () => {
  const result = await list();
  assert.deepEqual(idsOf(result), [ids.oldPaid, ids.newPaid]);
  assert.equal(result.total, 2);
});

test('BO-R10: outside "to ship" the newest order comes first', async () => {
  assert.deepEqual(idsOf(await list({ status: 'all' })), [ids.december, ids.newPaid, ids.pending, ids.shipped, ids.oldPaid]);
  assert.deepEqual(idsOf(await list({ status: 'paid' })), [ids.newPaid, ids.oldPaid]);
});

test('BO-R8: the status and delivery filters combine', async () => {
  assert.deepEqual(idsOf(await list({ status: 'all', delivery: 'colissimo' })), [ids.newPaid]);
  assert.deepEqual(idsOf(await list({ status: 'shipped', delivery: 'colissimo' })), []);
});

test('BO-R8: the period includes both days, in French time', async () => {
  assert.deepEqual(idsOf(await list({ status: 'all', from: '2026-11-10', to: '2026-11-15' })), [ids.pending, ids.shipped]);
  assert.deepEqual(idsOf(await list({ status: 'all', from: '2026-12-01' })), [ids.december]);
  assert.ok(!idsOf(await list({ status: 'all', to: '2026-11-30' })).includes(ids.december));
});

test('BO-R9: search by customer name, whatever the case', async () => {
  assert.deepEqual(idsOf(await list({ status: 'all', q: `david ${marker.toLowerCase()}` })), [ids.pending]);
});

test('BO-R9: search by email and by tracking number', async () => {
  assert.deepEqual(idsOf(await list({ status: 'all', q: `chloe.${marker}@` })), [ids.shipped]);
  assert.deepEqual(idsOf(await list({ status: 'all', q: `trk${marker}` })), [ids.shipped]);
});

test('BO-R9: search by order number, as shown or as digits', async () => {
  const reference = `PIC-${String(ids.pending).padStart(6, '0')}`;
  for (const q of [reference, reference.toLowerCase(), String(ids.pending)]) {
    const sameDay = { status: 'all', q, from: '2026-11-15', to: '2026-11-15' };
    assert.ok(idsOf(await list(sameDay)).includes(ids.pending), q);
  }
  assert.deepEqual(idsOf(await list({ status: 'all', q: reference })), [ids.pending]);
});

test('BO-R9: wildcard and SQL characters are searched as plain text', async () => {
  for (const q of [`%${marker}`, `_${marker.slice(1)}`, `${marker}' OR '1'='1`, `\\${marker}`]) {
    assert.deepEqual(idsOf(await list({ status: 'all', q })), [], q);
  }
});

test('BO-R10: each status has its count, whichever status is shown', async () => {
  const expected = { pending: 1, paid: 2, failed: 0, shipped: 1, cancelled: 1 };
  assert.deepEqual((await list()).counts, expected);
  assert.deepEqual((await list({ status: 'cancelled' })).counts, expected);
  assert.deepEqual((await list({ delivery: 'colissimo' })).counts, { ...expected, pending: 0, paid: 1, shipped: 0, cancelled: 0 });
});

test('BO-R10: 50 orders per page', async () => {
  const batch = `${marker}page`;
  const inserted = await pool.query<{ id: number; date_creation: Date }>(
    `INSERT INTO commandes (statut, lignes_produits, montant_total, email_client, adresse_nom, adresse_ligne1,
       adresse_code_postal, adresse_ville, point_relais_id, date_creation)
     SELECT 'failed', '[]', 1, 'page@exemple.fr', $1, '1 rue', '75001', 'Paris', 'FR-1',
       timestamptz '2026-10-01' + n * interval '1 minute'
     FROM generate_series(1, 51) AS n
     RETURNING id, date_creation`,
    [batch]
  );
  createdIds.push(...inserted.rows.map((row) => row.id));
  const [oldest] = [...inserted.rows].sort((a, b) => a.date_creation.getTime() - b.date_creation.getTime());

  const first = await list({ status: 'all', q: batch });
  const second = await list({ status: 'all', q: batch, page: '2' });
  assert.equal(first.total, 51);
  assert.equal(first.pageSize, 50);
  assert.equal(first.orders.length, 50);
  assert.equal(second.page, 2);
  assert.deepEqual(idsOf(second), [oldest.id]);
  assert.deepEqual((await list({ status: 'all', q: batch, page: '3' })).orders, []);
});

test('BO-R11: the detail shows everything the order holds', async () => {
  await pool.query(
    `UPDATE commandes SET date_expedition = '2026-11-12T08:00:00Z', email_confirmation_envoye_le = '2026-11-10T10:01:00Z',
       date_mise_a_jour = '2026-11-12T08:00:00Z' WHERE id = $1`,
    [ids.shipped]
  );
  const order = await detail(ids.shipped);
  const { payment, history, ...rest } = order;
  assert.equal('publicId' in order, false, 'the public id is not part of the admin detail');
  assert.equal(payment, null);
  assert.deepEqual(history, []);
  assert.deepEqual(rest, {
    id: ids.shipped,
    reference: `PIC-${String(ids.shipped).padStart(6, '0')}`,
    status: 'shipped',
    language: 'fr',
    createdAt: '2026-11-10T10:00:00.000Z',
    updatedAt: '2026-11-12T08:00:00.000Z',
    items: [{ productId: 'boucaniers', quantity: 1, unitPriceCents: 6900 }],
    totalCents: 7699,
    shippingCents: 799,
    customer: { name: `Chloé ${marker}`, email: `chloe.${marker}@exemple.fr`, phone: ADDRESS.phone },
    billingAddress: {
      name: `Chloé ${marker}`,
      line1: ADDRESS.address,
      line2: null,
      postalCode: ADDRESS.postalCode,
      city: ADDRESS.city,
      country: 'FR',
    },
    shippingMethod: 'mondial_relay',
    relay: { id: RELAY.ID, name: RELAY.Nom, address: RELAY.Adresse1, postalCode: RELAY.CP, city: RELAY.Ville },
    delivery: null,
    trackingNumber: `TRK${marker}`,
    shippedAt: '2026-11-12T08:00:00.000Z',
    confirmationEmailSentAt: '2026-11-10T10:01:00.000Z',
    shippingEmailSentAt: null,
    // Labels are off for this call (BO-R26).
    labelsEnabled: false,
    label: null,
  });
});

test('BO-R11: a Colissimo order shows its delivery address, and an unsent confirmation email', async () => {
  const order = await detail(ids.newPaid);
  assert.equal(order.relay, null);
  assert.deepEqual(order.delivery, {
    name: `Bruno ${marker}`,
    line1: ADDRESS.address,
    line2: null,
    postalCode: '69001',
    city: 'Lyon',
    country: 'FR',
    email: ADDRESS.email,
    phone: ADDRESS.phone,
  });
  assert.equal(order.confirmationEmailSentAt, null);
});

test('BO-R11: an order that does not exist is a 404', async () => {
  const response = await get('/admin/orders/2147483647');
  assert.equal(response.status, 404);
});

test('BO-R12: the detail links to the payment in the Stripe dashboard, test or live', async () => {
  const intent = `pi_${marker}`;
  await pool.query('UPDATE commandes SET stripe_payment_intent_id = $2 WHERE id = $1', [ids.oldPaid, intent]);
  assert.deepEqual((await detail(ids.oldPaid)).payment, {
    paymentIntentId: intent,
    dashboardUrl: `https://dashboard.stripe.com/test/payments/${intent}`,
  });

  const live = await getOrderDetail(pool, ids.oldPaid, 'production');
  assert.equal(live?.payment?.dashboardUrl, `https://dashboard.stripe.com/payments/${intent}`);
});

test('BO-R12: a mock payment has no dashboard link', async () => {
  const intent = `mock_pi_${marker}`;
  await pool.query('UPDATE commandes SET stripe_payment_intent_id = $2 WHERE id = $1', [ids.newPaid, intent]);
  assert.deepEqual((await detail(ids.newPaid)).payment, { paymentIntentId: intent, dashboardUrl: null });
});

test('BO-R13: the detail shows the history, oldest first, with who did each action', async () => {
  await pool.query(
    `INSERT INTO historique_commandes (commande_id, associe_email, action, details, date_creation) VALUES
       ($1, 'paul@picaron.fr', 'tracking_corrected', '{"trackingNumber":"B"}', '2026-11-13T09:00:00Z'),
       ($1, 'marie@picaron.fr', 'shipped', '{"trackingNumber":"A"}', '2026-11-12T08:00:00Z')`,
    [ids.shipped]
  );
  assert.deepEqual((await detail(ids.shipped)).history, [
    { action: 'shipped', partnerEmail: 'marie@picaron.fr', at: '2026-11-12T08:00:00.000Z', details: { trackingNumber: 'A' } },
    { action: 'tracking_corrected', partnerEmail: 'paul@picaron.fr', at: '2026-11-13T09:00:00.000Z', details: { trackingNumber: 'B' } },
  ]);
});
