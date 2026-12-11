// The Access check as the admin function wires it from its settings.

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import type { Db } from '../db';
import { loadAdminConfig } from './config';
import { createAuthenticate } from './context';
import { routeAdmin } from './router';
import { KEY_ID, NOW, publicKey, signToken } from './test-tokens';

const config = loadAdminConfig({
  APP_ENV: 'staging',
  DATABASE_URL: 'postgres://picaron:picaron@localhost:5433/picaron_commandes',
  ACCESS_TEAM_DOMAIN: 'picaron.cloudflareaccess.com',
  ACCESS_AUD: 'aud',
  ADMIN_ALLOWED_ORIGIN: 'https://admin-staging.picaron.fr',
});

function wired({ down = false } = {}) {
  const urls: string[] = [];
  const fetch = (async (url: string | URL | Request) => {
    urls.push(String(url));
    if (down) return new Response('down', { status: 503 });
    return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: KEY_ID }] });
  }) as typeof globalThis.fetch;
  return { authenticate: createAuthenticate(config, { fetch, now: () => NOW }), urls };
}

const untouchableDb = { query: () => assert.fail('the database must not be read') } as unknown as Db;

const call = (authenticate: ReturnType<typeof createAuthenticate>, token: string) =>
  routeAdmin(
    { method: 'GET', path: '/admin/unknown', headers: { 'Cf-Access-Jwt-Assertion': token }, body: '' },
    () => ({ config, pool: untouchableDb, authenticate })
  );

test('BO-R3: the configured team and audience are what a token is checked against', async () => {
  const { authenticate, urls } = wired();
  assert.equal(await authenticate(signToken({ aud: ['aud'] })), 'marie@picaron.fr');
  assert.deepEqual(urls, ['https://picaron.cloudflareaccess.com/cdn-cgi/access/certs']);
  assert.equal(await authenticate(signToken()), null);
  assert.equal(await authenticate(signToken({ aud: ['aud'], iss: 'https://intrus.cloudflareaccess.com' })), null);
});

test('BO-R3: no token means no partner, without fetching any key', async () => {
  const { authenticate, urls } = wired();
  assert.equal(await authenticate(undefined), null);
  assert.deepEqual(urls, []);
});

test('BO-R3: through the router, only a token for this application gets past the check', async () => {
  const { authenticate } = wired();
  assert.equal((await call(authenticate, signToken({ aud: ['aud'] }))).status, 404);
  assert.equal((await call(authenticate, signToken())).status, 401);
});

test('BO-R3: when the Access keys cannot be fetched, nothing gets through', async () => {
  const consoleError = mock.method(console, 'error', () => {});
  try {
    const response = await call(wired({ down: true }).authenticate, signToken({ aud: ['aud'] }));
    assert.equal(response.status, 500);
    assert.equal((response.body as { error: { code: string } }).error.code, 'internal_error');
  } finally {
    consoleError.mock.restore();
  }
});
