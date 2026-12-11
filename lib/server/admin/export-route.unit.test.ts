// What the admin API decides about the export before reading the database.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Db } from '../db';
import { loadAdminConfig } from './config';
import { createAuthenticate, type AdminContext } from './context';
import { routeAdmin } from './router';

const config = loadAdminConfig({
  APP_ENV: 'staging',
  DATABASE_URL: 'postgres://picaron:picaron@localhost:5433/picaron_commandes',
  ACCESS_TEAM_DOMAIN: 'picaron.cloudflareaccess.com',
  ACCESS_AUD: 'aud',
  ADMIN_ALLOWED_ORIGIN: 'https://admin-staging.picaron.fr',
});
const untouchableDb = { query: () => assert.fail('the database must not be read') } as unknown as Db;
const signedIn = (): AdminContext => ({
  config,
  pool: untouchableDb,
  authenticate: async (token) => (token === 'good' ? 'marie@picaron.fr' : null),
});
const anonymous = (): AdminContext => ({ config, pool: untouchableDb, authenticate: createAuthenticate(config) });

const request = (path: string, method = 'GET', headers: Record<string, string> = {}) => ({
  method,
  path,
  headers,
  body: '',
});
const withToken = { 'Cf-Access-Jwt-Assertion': 'good' };
const codeOf = (body: unknown) => (body as { error: { code: string } }).error.code;

test('BO-R21, BO-R3: the export answers 401 without a token', async () => {
  const response = await routeAdmin(request('/admin/orders/export'), anonymous);
  assert.equal(response.status, 401);
});

test('BO-R21: the export refuses the filters the list refuses', async () => {
  const response = await routeAdmin(request('/admin/orders/export?from=yesterday', 'GET', withToken), signedIn);
  assert.equal(response.status, 400);
  assert.equal(codeOf(response.body), 'invalid_query');
});

test('BO-R21: the export can only be read', async () => {
  for (const [path, method] of [
    ['/admin/orders/export', 'POST'],
    ['/admin/orders/export/anything', 'GET'],
  ]) {
    assert.equal((await routeAdmin(request(path, method, withToken), signedIn)).status, 404, `${method} ${path}`);
  }
});
