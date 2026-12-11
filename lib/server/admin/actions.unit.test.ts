// What the admin API decides about an action before reading the database: who may
// call, from where, with what body. Plus the email settings.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Db } from '../db';
import { loadAdminConfig } from './config';
import type { AdminContext } from './context';
import { routeAdmin } from './router';

const DATABASE_URL = 'postgres://picaron:picaron@localhost:5433/picaron_commandes';
const ORIGIN = 'https://admin-staging.picaron.fr';
const deployed = {
  APP_ENV: 'staging',
  DATABASE_URL,
  ACCESS_TEAM_DOMAIN: 'picaron.cloudflareaccess.com',
  ACCESS_AUD: 'aud',
  ADMIN_ALLOWED_ORIGIN: ORIGIN,
};

const untouchableDb = {
  query: () => assert.fail('the database must not be read'),
  connect: () => assert.fail('the database must not be reached'),
} as unknown as Db;

const context = (): AdminContext => ({
  config: loadAdminConfig(deployed),
  pool: untouchableDb,
  authenticate: async (token) => (token === 'good' ? 'marie@picaron.fr' : null),
  sendEmail: async () => assert.fail('no email must be sent'),
});

const ACTIONS = ['ship', 'cancel', 'tracking', 'shipping-email'];
const GOOD_HEADERS = { 'Cf-Access-Jwt-Assertion': 'good', Origin: ORIGIN, 'Content-Type': 'application/json' };

const post = (path: string, body: unknown = {}, headers: Record<string, string> = GOOD_HEADERS) =>
  routeAdmin(
    { method: 'POST', path, headers, body: typeof body === 'string' ? body : JSON.stringify(body) },
    context
  );
const errorOf = (body: unknown) => (body as { error: { code: string; details?: unknown } }).error;

test('BO-R3: every action answers 401 without a valid token', async () => {
  for (const action of ACTIONS) {
    const { 'Cf-Access-Jwt-Assertion': _, ...anonymous } = GOOD_HEADERS;
    assert.equal((await post(`/admin/orders/1/${action}`, {}, anonymous)).status, 401, action);
  }
});

test('BO-R3: an action from another origin, or without one, is refused', async () => {
  const { Origin: _, ...noOrigin } = GOOD_HEADERS;
  for (const action of ACTIONS) {
    for (const headers of [noOrigin, { ...GOOD_HEADERS, Origin: 'https://intrus.fr' }]) {
      const response = await post(`/admin/orders/1/${action}`, {}, headers);
      assert.equal(response.status, 403, action);
      assert.equal(errorOf(response.body).code, 'forbidden_origin');
    }
  }
});

test('BO-R3: an action must be sent as JSON, which another site cannot do unasked', async () => {
  for (const type of ['text/plain', 'application/x-www-form-urlencoded', '']) {
    const response = await post('/admin/orders/1/cancel', {}, { ...GOOD_HEADERS, 'Content-Type': type });
    assert.equal(response.status, 415, type);
    assert.equal(errorOf(response.body).code, 'unsupported_media_type');
  }
});

test('BO-R14: shipping or correcting needs a tracking number', async () => {
  for (const action of ['ship', 'tracking']) {
    for (const body of [{}, { trackingNumber: '' }, { trackingNumber: '  ' }, { trackingNumber: 'x'.repeat(51) }, 'not json', 'null', '[]']) {
      const response = await post(`/admin/orders/1/${action}`, body);
      assert.equal(response.status, 400, `${action} ${JSON.stringify(body)}`);
      assert.equal(errorOf(response.body).code, 'invalid_body');
    }
  }
});

test('BO-R16: a correction says which number it replaces, and must change it', async () => {
  for (const body of [{ trackingNumber: 'B' }, { trackingNumber: 'B', previousTrackingNumber: 12 }]) {
    const response = await post('/admin/orders/1/tracking', body);
    assert.equal(response.status, 400, JSON.stringify(body));
    assert.equal(errorOf(response.body).code, 'invalid_body');
  }
  const same = await post('/admin/orders/1/tracking', { trackingNumber: ' A ', previousTrackingNumber: 'A' });
  assert.equal(same.status, 400);
  assert.equal(errorOf(same.body).code, 'tracking_unchanged');
});

test('BO-R18: an action on an order id that cannot exist is a 404', async () => {
  for (const action of ACTIONS) {
    const response = await post(`/admin/orders/abc/${action}`, { trackingNumber: 'A', previousTrackingNumber: null });
    assert.equal(response.status, 404, action);
    assert.equal(errorOf(response.body).code, 'order_not_found');
  }
});

test('BO-R17: there is no other action, and no way to change or delete the history', async () => {
  for (const path of ['/admin/orders/1', '/admin/orders/1/history', '/admin/orders/1/delete', '/admin/orders/1/ship/again']) {
    assert.equal((await post(path)).status, 404, path);
  }
  for (const method of ['PUT', 'PATCH', 'DELETE', 'GET']) {
    const response = await routeAdmin({ method, path: '/admin/orders/1/cancel', headers: GOOD_HEADERS, body: '{}' }, context);
    assert.equal(response.status, 404, method);
  }
});

test('BO-R14: the Scaleway handler passes the body on, base64 or not', async () => {
  const saved = { ...process.env };
  Object.assign(process.env, { APP_ENV: 'local', DATABASE_URL, ADMIN_AUTH: 'mock' });
  try {
    const { handle } = await import('../../../functions/admin/handler');
    // "tracking_unchanged" is answered before any database read, and only shows if the body arrived.
    const body = JSON.stringify({ trackingNumber: 'A', previousTrackingNumber: 'A' });
    for (const event of [{ body }, { body: Buffer.from(body).toString('base64'), isBase64Encoded: true }]) {
      const result = await handle({
        httpMethod: 'POST',
        path: '/admin/orders/1/tracking',
        headers: { 'content-type': 'application/json' },
        ...event,
      });
      assert.equal(JSON.parse(result.body).error.code, 'tracking_unchanged');
    }
  } finally {
    process.env = saved;
  }
});

test('BO-R19: customers are emailed through SMTP when it is configured', () => {
  const config = loadAdminConfig({
    ...deployed,
    EMAIL_TRANSPORT: 'smtp',
    SMTP_HOST: 'smtp.exemple.fr',
    SMTP_PORT: '465',
    SMTP_SECURE: 'true',
    SMTP_USER: 'user',
    SMTP_PASS: 'pass',
    EMAIL_FROM: 'Picaron <envois@picaron.fr>',
  });
  assert.equal(config.customerMail?.emailTransport, 'smtp');
  assert.deepEqual(config.customerMail?.smtp, { host: 'smtp.exemple.fr', port: 465, secure: true, user: 'user', pass: 'pass' });
  assert.equal(config.customerMail?.emailFrom, 'Picaron <envois@picaron.fr>');
});

test('BO-R19: locally, emails go to Mailpit by default, or to the console', () => {
  const local = { APP_ENV: 'local', DATABASE_URL, ADMIN_AUTH: 'mock' };
  assert.equal(loadAdminConfig(local).customerMail?.smtp.host, 'localhost');
  assert.equal(loadAdminConfig(local).customerMail?.smtp.port, 1025);
  assert.equal(loadAdminConfig({ ...local, EMAIL_TRANSPORT: 'console' }).customerMail?.emailTransport, 'console');
});

test('BO-R19: the routing rules hold: with emailjs, or no SMTP server, no customer is emailed', () => {
  assert.equal(loadAdminConfig({ ...deployed, EMAIL_TRANSPORT: 'emailjs' }).customerMail, null);
  assert.equal(loadAdminConfig(deployed).customerMail, null);
});

test('BO-R19: printing emails instead of sending them is refused in production', () => {
  assert.throws(() => loadAdminConfig({ ...deployed, APP_ENV: 'production', EMAIL_TRANSPORT: 'console' }), /EMAIL_TRANSPORT/);
  assert.throws(() => loadAdminConfig({ ...deployed, EMAIL_TRANSPORT: 'pigeon' }), /EMAIL_TRANSPORT/);
});
