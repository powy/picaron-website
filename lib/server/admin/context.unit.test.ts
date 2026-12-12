// The Access check as the admin function wires it from its settings.

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import type { Db } from '../db';
import { loadAdminConfig } from './config';
import { createAuthenticate, createLabelCarrier } from './context';
import type { LabelRequest } from './label-carrier';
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

const labelRequest: LabelRequest = {
  reference: 'PIC-000001',
  weightGrams: 500,
  language: 'fr',
  recipient: { name: 'A B', email: 'a@b.fr', phone: null, address: { line: '1 rue A', postalCode: '75001', city: 'Paris', country: 'FR' } },
  relay: { id: '012345', name: 'R', address: 'A', postalCode: '75001', city: 'Paris' },
};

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

test('BO-R26: no carrier when labels are off, the fake one locally without settings, Mondial Relay with them', async () => {
  const local = { APP_ENV: 'local', DATABASE_URL: 'postgres://u@localhost/d', ADMIN_AUTH: 'mock' };
  assert.equal(createLabelCarrier(loadAdminConfig(local)), null);
  const fake = createLabelCarrier(loadAdminConfig({ ...local, ADMIN_LABELS: 'true' }));
  const signal = new AbortController().signal;
  assert.ok((await fake?.createShipment(labelRequest, signal))?.shipmentNumber.startsWith('FAKE'));
  const settings = {
    ...local,
    ADMIN_LABELS: 'true',
    MONDIAL_RELAY_ENSEIGNE: 'BDTEST13',
    MONDIAL_RELAY_MARQUE: '11',
    MONDIAL_RELAY_PRIVATE_KEY: 'PrivateK',
    MONDIAL_RELAY_SENDER_NAME: 'Picaron',
    MONDIAL_RELAY_SENDER_ADDRESS: '1 rue du Jeu',
    MONDIAL_RELAY_SENDER_POSTAL_CODE: '75001',
    MONDIAL_RELAY_SENDER_CITY: 'Paris',
  };
  // The settings alone never turn labels on (BO-R26).
  for (const appEnv of ['staging', 'production']) {
    const deployedOff = loadAdminConfig({
      ...settings,
      ADMIN_LABELS: 'false',
      APP_ENV: appEnv,
      ADMIN_AUTH: undefined,
      ACCESS_TEAM_DOMAIN: 'picaron.cloudflareaccess.com',
      ACCESS_AUD: 'aud',
      ADMIN_ALLOWED_ORIGIN: 'https://admin.picaron.fr',
      MONDIAL_RELAY_ENSEIGNE: 'REALBRAND',
    });
    assert.equal(deployedOff.labelsEnabled, false, appEnv);
    assert.equal(createLabelCarrier(deployedOff), null, appEnv);
  }
  const real = createLabelCarrier(loadAdminConfig(settings));
  assert.equal(real?.carrier, 'mondial_relay');
  // The real one asks Mondial Relay (not called here: the relay number is refused before any call).
  await assert.rejects(real!.createShipment({ ...labelRequest, relay: { ...labelRequest.relay, id: 'x' } }, signal), /malformed/);
});
