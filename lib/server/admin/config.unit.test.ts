import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConfigError } from '../config';
import { loadAdminConfig, MOCK_PARTNER_EMAIL } from './config';

const DATABASE_URL = 'postgres://picaron:picaron@localhost:5433/picaron_commandes';
const deployed = {
  APP_ENV: 'staging',
  DATABASE_URL,
  ACCESS_TEAM_DOMAIN: 'picaron.cloudflareaccess.com',
  ACCESS_AUD: 'aud-of-the-back-office',
  ADMIN_ALLOWED_ORIGIN: 'https://admin-staging.picaron.fr',
};

test('BO-R3: a deployed admin function checks Access tokens by default', () => {
  const config = loadAdminConfig(deployed);
  assert.deepEqual(config.auth, {
    mode: 'access',
    teamDomain: 'picaron.cloudflareaccess.com',
    audience: 'aud-of-the-back-office',
  });
  assert.equal(config.allowedOrigin, 'https://admin-staging.picaron.fr');
});

test('BO-R3: the team domain may be given as a URL, and must be an Access team', () => {
  const config = loadAdminConfig({ ...deployed, ACCESS_TEAM_DOMAIN: 'https://picaron.cloudflareaccess.com/' });
  assert.equal(config.auth.mode === 'access' && config.auth.teamDomain, 'picaron.cloudflareaccess.com');
  for (const domain of ['exemple.fr', 'picaron.cloudflareaccess.com.intrus.fr', 'intrus.fr/.cloudflareaccess.com']) {
    assert.throws(() => loadAdminConfig({ ...deployed, ACCESS_TEAM_DOMAIN: domain }), /ACCESS_TEAM_DOMAIN/, domain);
  }
});

test('BO-R3: without its Access settings or its origin, a deployed function refuses to start', () => {
  for (const key of ['ACCESS_TEAM_DOMAIN', 'ACCESS_AUD', 'ADMIN_ALLOWED_ORIGIN', 'DATABASE_URL', 'APP_ENV']) {
    assert.throws(() => loadAdminConfig({ ...deployed, [key]: '' }), new RegExp(key), key);
  }
});

test('BO-R5: locally, ADMIN_AUTH=mock logs in a fixed partner', () => {
  const config = loadAdminConfig({ APP_ENV: 'local', DATABASE_URL, ADMIN_AUTH: 'mock' });
  assert.deepEqual(config.auth, { mode: 'mock', partnerEmail: MOCK_PARTNER_EMAIL });
  assert.equal(config.allowedOrigin, null);
});

test('BO-R5: the mock login is refused outside the local environment', () => {
  for (const appEnv of ['staging', 'production']) {
    assert.throws(
      () => loadAdminConfig({ ...deployed, APP_ENV: appEnv, ADMIN_AUTH: 'mock' }),
      (error) => error instanceof ConfigError && /ADMIN_AUTH=mock/.test(error.message),
      appEnv
    );
  }
});

test('BO-R5: the mock login is never the default, even locally', () => {
  assert.throws(() => loadAdminConfig({ APP_ENV: 'local', DATABASE_URL }), /ACCESS_TEAM_DOMAIN|ACCESS_AUD/);
  assert.throws(() => loadAdminConfig({ ...deployed, ADMIN_AUTH: 'none' }), /ADMIN_AUTH/);
});

test('BO-R2: the admin function needs no Stripe setting', () => {
  assert.doesNotThrow(() => loadAdminConfig(deployed));
});

test('BO-R26: labels are off by default, and on only when ADMIN_LABELS says so', () => {
  assert.equal(loadAdminConfig(deployed).labelsEnabled, false);
  assert.equal(loadAdminConfig({ ...deployed, ADMIN_LABELS: 'false' }).labelsEnabled, false);
  const local = { APP_ENV: 'local', DATABASE_URL, ADMIN_AUTH: 'mock' };
  assert.equal(loadAdminConfig(local).labelsEnabled, false);
  assert.equal(loadAdminConfig({ ...local, ADMIN_LABELS: 'true' }).labelsEnabled, true);
});

test('BO-R26: any other value of ADMIN_LABELS is refused, not read as off', () => {
  // Locally too, where only the value itself can be the reason.
  const local = { APP_ENV: 'local', DATABASE_URL, ADMIN_AUTH: 'mock' };
  for (const value of ['yes', '1', 'on', 'TRUE']) {
    assert.throws(() => loadAdminConfig({ ...local, ADMIN_LABELS: value }), /ADMIN_LABELS/, `local ${value}`);
    assert.throws(() => loadAdminConfig({ ...deployed, ADMIN_LABELS: value }), /ADMIN_LABELS/, value);
  }
});

const mondialRelay = {
  MONDIAL_RELAY_ENSEIGNE: 'BDTEST13',
  MONDIAL_RELAY_MARQUE: '11',
  MONDIAL_RELAY_PRIVATE_KEY: 'PrivateK',
  MONDIAL_RELAY_SENDER_NAME: 'Picaron',
  MONDIAL_RELAY_SENDER_ADDRESS: '1 rue du Jeu',
  MONDIAL_RELAY_SENDER_POSTAL_CODE: '75001',
  MONDIAL_RELAY_SENDER_CITY: 'Paris',
};

test('BO-Q1: outside local, labels cannot be turned on without the Mondial Relay settings', () => {
  for (const appEnv of ['staging', 'production']) {
    assert.throws(
      () => loadAdminConfig({ ...deployed, APP_ENV: appEnv, ADMIN_LABELS: 'true' }),
      (error) => error instanceof ConfigError && /ADMIN_LABELS/.test(error.message),
      appEnv
    );
    const config = loadAdminConfig({ ...deployed, ...mondialRelay, APP_ENV: appEnv, ADMIN_LABELS: 'true', MONDIAL_RELAY_ENSEIGNE: 'REALBRAND' });
    assert.equal(config.labelsEnabled, true, appEnv);
    assert.equal(config.mondialRelay?.enseigne, 'REALBRAND');
  }
});

test('BO-Q1: the Mondial Relay settings are all given or none, and the test brand never reaches production', () => {
  assert.equal(loadAdminConfig(deployed).mondialRelay, null);
  for (const key of Object.keys(mondialRelay)) {
    const rest = Object.fromEntries(Object.entries(mondialRelay).filter(([name]) => name !== key));
    assert.throws(() => loadAdminConfig({ ...deployed, ...rest }), (error) => error instanceof ConfigError && error.message.includes(key), key);
  }
  assert.doesNotThrow(() => loadAdminConfig({ ...deployed, ...mondialRelay }), 'staging may use the sandbox account');
  assert.throws(
    () => loadAdminConfig({ ...deployed, ...mondialRelay, APP_ENV: 'production' }),
    (error) => error instanceof ConfigError && /BDTEST/.test(error.message)
  );
});

test('BO-Q3: the sender address is a setting, the country defaults to FR, and the private key is kept as given', () => {
  const config = loadAdminConfig({ ...deployed, ...mondialRelay, MONDIAL_RELAY_SENDER_PHONE: '0102030405' });
  assert.deepEqual(config.mondialRelay?.sender, {
    name: 'Picaron', address: '1 rue du Jeu', postalCode: '75001', city: 'Paris', country: 'FR', phone: '0102030405',
  });
  assert.equal(config.mondialRelay?.privateKey, 'PrivateK');
  assert.throws(() => loadAdminConfig({ ...deployed, ...mondialRelay, MONDIAL_RELAY_SENDER_COUNTRY: 'France' }), /SENDER_COUNTRY/);
});
