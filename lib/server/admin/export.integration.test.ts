// GET /admin/orders/export against a real Postgres (DATABASE_URL, e.g.
// `npm run db:local:up`). Every order made here carries a unique marker in the
// customer name, so searching for it isolates them from other rows.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { AdminOrderExport } from '../../admin/order';
import { formatOrderReference } from '../../checkout/order';
import { getPool } from '../db';
import { createOrder } from '../orders/create-order';
import { ADDRESS, RELAY } from '../test-fixtures';
import { loadAdminConfig } from './config';
import { createAuthenticate, type AdminContext } from './context';
import { PAGE_SIZE } from './orders';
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
  createdAt: string;
  method?: 'mondial_relay' | 'colissimo';
  lastName?: string;
}

async function seed({ name, status, createdAt, method = 'mondial_relay', lastName = marker }: Seed): Promise<number> {
  const billingAddress = { ...ADDRESS, firstName: name, lastName };
  const { id } = await createOrder(pool, {
    locale: 'fr',
    items: [{ productId: 'boucaniers', quantity: 1 }],
    shippingMethod: method,
    billingAddress,
    ...(method === 'mondial_relay' ? { relay: RELAY } : { deliveryAddress: billingAddress }),
  });
  createdIds.push(id);
  await pool.query('UPDATE commandes SET statut = $2, date_creation = $3 WHERE id = $1', [id, status, createdAt]);
  return id;
}

const ids: Record<string, number> = {};

before(async () => {
  await pool.query(readFileSync(path.join(process.cwd(), 'scripts/db/schema.sql'), 'utf8'));
  ids.oldPaid = await seed({ name: 'Alice', status: 'paid', createdAt: '2026-11-01T10:00:00Z' });
  ids.newPaid = await seed({ name: 'Bruno', status: 'paid', method: 'colissimo', createdAt: '2026-11-20T10:00:00Z' });
  ids.shipped = await seed({ name: 'Chloé', status: 'shipped', createdAt: '2026-11-10T10:00:00Z' });
  await pool.query(
    `UPDATE commandes SET numero_suivi = $2, date_expedition = '2026-11-12T08:00:00Z' WHERE id = $1`,
    [ids.shipped, `TRK${marker}`]
  );
});

after(async () => {
  await pool.query('DELETE FROM commandes WHERE id = ANY($1::int[])', [createdIds]);
  await pool.end();
});

async function exportCsv(params: Record<string, string> = {}): Promise<string> {
  const response = await routeAdmin(
    { method: 'GET', path: `/admin/orders/export?${new URLSearchParams({ q: marker, ...params })}`, headers: {}, body: '' },
    () => ctx
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers['Cache-Control'], 'no-store');
  return (response.body as AdminOrderExport).csv;
}

/** The order numbers of the file, line by line. */
const references = (csv: string) =>
  csv
    .split('\r\n')
    .slice(1, -1)
    .map((line) => line.split(';')[0]);
const expected = (...names: string[]) => names.map((name) => formatOrderReference(ids[name]));

test('BO-R21: without a status, the export is the orders to ship, oldest first, as the list', async () => {
  assert.deepEqual(references(await exportCsv()), expected('oldPaid', 'newPaid'));
});

test('BO-R21: all statuses come newest first', async () => {
  assert.deepEqual(references(await exportCsv({ status: 'all' })), expected('newPaid', 'shipped', 'oldPaid'));
});

test('BO-R21: the status, delivery, period and search filters apply together', async () => {
  assert.deepEqual(references(await exportCsv({ status: 'shipped' })), expected('shipped'));
  assert.deepEqual(references(await exportCsv({ status: 'all', delivery: 'colissimo' })), expected('newPaid'));
  const period = { status: 'all', delivery: 'mondial_relay', from: '2026-11-05', to: '2026-11-15' };
  assert.deepEqual(references(await exportCsv(period)), expected('shipped'));
  assert.deepEqual(references(await exportCsv({ status: 'all', q: `TRK${marker}` })), expected('shipped'));
});

test('BO-R21: a line carries what the order holds', async () => {
  const [, line] = (await exportCsv({ status: 'shipped' })).split('\r\n');
  const [reference, date, status, name, email, products, total, fee, delivery, tracking, shippedAt] = line.split(';');
  assert.deepEqual(
    { reference, date, status, name, email, products, delivery, tracking, shippedAt },
    {
      reference: formatOrderReference(ids.shipped),
      date: '10/11/2026 11:00',
      status: 'Expédiée',
      name: `Chloé ${marker}`,
      email: ADDRESS.email,
      products: '1 × Boucaniers',
      delivery: 'Mondial Relay',
      tracking: `TRK${marker}`,
      shippedAt: '12/11/2026 09:00',
    }
  );
  const { rows } = await pool.query<{ montant_total: string; frais_livraison: string }>(
    'SELECT montant_total, frais_livraison FROM commandes WHERE id = $1',
    [ids.shipped]
  );
  assert.equal(total, rows[0].montant_total.replace('.', ','));
  assert.equal(fee, rows[0].frais_livraison.replace('.', ','));
});

test('BO-R21: every matching order is exported, not only a page of the list', async () => {
  // A marker of its own, so that these orders are not found by the other tests' search.
  const batch = `Zz${randomBytes(6).toString('hex')}`;
  for (let index = 0; index <= PAGE_SIZE; index++) {
    await seed({ name: 'Page', lastName: batch, status: 'failed', createdAt: '2026-10-01T00:00:00Z' });
  }
  assert.equal(references(await exportCsv({ status: 'all', q: batch })).length, PAGE_SIZE + 1);
  assert.equal(references(await exportCsv({ status: 'all', q: batch, page: '2' })).length, PAGE_SIZE + 1);
});

test('BO-R21: with no matching order the file holds the header only', async () => {
  const csv = await exportCsv({ q: `nobody-${marker}` });
  assert.deepEqual(references(csv), []);
  assert.ok(csv.startsWith('﻿N° de commande;'));
});
