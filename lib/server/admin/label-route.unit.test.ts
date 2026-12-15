// The label routes before the database is read: the flag (BO-R26) and the
// weight (BO-R22).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_WEIGHT_GRAMS } from '../../admin/label-weight';
import type { Db } from '../db';
import { loadAdminConfig } from './config';
import type { AdminContext } from './context';
import type { LabelCarrier } from './label-carrier';
import { routeAdmin } from './router';

const DATABASE_URL = 'postgres://picaron:picaron@localhost:5433/picaron_commandes';
const labelsOff = loadAdminConfig({ APP_ENV: 'local', DATABASE_URL, ADMIN_AUTH: 'mock' });
const labelsOn = loadAdminConfig({ APP_ENV: 'local', DATABASE_URL, ADMIN_AUTH: 'mock', ADMIN_LABELS: 'true' });

const untouchableDb = { query: () => assert.fail('the database must not be read') } as unknown as Db;
const untouchableCarrier: LabelCarrier = {
  carrier: 'mondial_relay',
  deadlineMs: 1000,
  createShipment: () => assert.fail('the carrier must not be called'),
  fetchLabel: () => assert.fail('the carrier must not be called'),
};

const context = (config: AdminContext['config'], labelCarrier: LabelCarrier | null): (() => AdminContext) => () => ({
  config,
  pool: untouchableDb,
  authenticate: async () => 'marie@picaron.fr',
  labelCarrier,
});

const request = (method: string, body = '{"weightGrams":900}', contentType = 'application/json') => ({
  method,
  path: '/admin/orders/12/label',
  headers: { 'Content-Type': contentType },
  body,
});
const codeOf = (body: unknown) => (body as { error: { code: string } }).error.code;

test('BO-R26: with ADMIN_LABELS off the API refuses both label routes, as if they did not exist', async () => {
  // Even if a carrier were wired by mistake.
  for (const labelCarrier of [null, untouchableCarrier]) {
    for (const method of ['POST', 'GET']) {
      const response = await routeAdmin(request(method), context(labelsOff, labelCarrier));
      assert.equal(response.status, 404, `${method} with${labelCarrier ? '' : 'out'} carrier`);
      assert.equal(codeOf(response.body), 'not_found');
    }
  }
});

test('BO-R22: a weight that is not whole grams from 1 to the maximum is a 400, before any carrier call', async () => {
  const bodies = ['{}', '{"weightGrams":0}', '{"weightGrams":-1}', '{"weightGrams":1.5}', '{"weightGrams":"900"}', `{"weightGrams":${MAX_WEIGHT_GRAMS + 1}}`, 'nope', '[]'];
  for (const body of bodies) {
    const response = await routeAdmin(request('POST', body), context(labelsOn, untouchableCarrier));
    assert.equal(response.status, 400, body);
    assert.equal(codeOf(response.body), 'invalid_body');
  }
});

test('BO-R22: creating a label is an action like the others: JSON only', async () => {
  const response = await routeAdmin(request('POST', '{"weightGrams":900}', 'text/plain'), context(labelsOn, untouchableCarrier));
  assert.equal(response.status, 415);
});

test('BO-R22: an order id that cannot exist is a 404 without a database read', async () => {
  const bad = { ...request('POST'), path: '/admin/orders/abc/label' };
  const response = await routeAdmin(bad, context(labelsOn, untouchableCarrier));
  assert.equal(response.status, 404);
  assert.equal(codeOf(response.body), 'order_not_found');
});
