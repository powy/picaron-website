// Everything the admin API decides before reading the database: who may call,
// which routes exist, what is logged.

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { route } from '../http/router';
import type { Db } from '../db';
import { loadAdminConfig, MOCK_PARTNER_EMAIL } from './config';
import { createAuthenticate, type AdminContext } from './context';
import { routeAdmin } from './router';

const DATABASE_URL = 'postgres://picaron:picaron@localhost:5433/picaron_commandes';
const mockConfig = loadAdminConfig({ APP_ENV: 'local', DATABASE_URL, ADMIN_AUTH: 'mock' });
const accessConfig = loadAdminConfig({
  APP_ENV: 'staging',
  DATABASE_URL,
  ACCESS_TEAM_DOMAIN: 'picaron.cloudflareaccess.com',
  ACCESS_AUD: 'aud',
  ADMIN_ALLOWED_ORIGIN: 'https://admin-staging.picaron.fr',
});

const untouchableDb = {
  query: () => assert.fail('the database must not be read'),
} as unknown as Db;

const context = (overrides: Partial<AdminContext> = {}): (() => AdminContext) => {
  const config = overrides.config ?? accessConfig;
  return () => ({ config, pool: untouchableDb, authenticate: createAuthenticate(config), ...overrides });
};
const signedIn = context({ authenticate: async (token) => (token === 'good' ? 'marie@picaron.fr' : null) });

const get = (path: string, headers: Record<string, string> = {}) => ({ method: 'GET', path, headers, body: '' });
const withToken = { 'Cf-Access-Jwt-Assertion': 'good' };
const codeOf = (body: unknown) => (body as { error: { code: string } }).error.code;

test('BO-R3: every route answers 401 without a token, before reading the database', async () => {
  for (const request of [
    get('/admin/orders'),
    get('/admin/orders/1'),
    get('/admin/unknown'),
    get('/'),
    { ...get('/admin/orders'), method: 'POST' },
    { ...get('/admin/orders'), method: 'OPTIONS' },
  ]) {
    const response = await routeAdmin(request, context());
    assert.equal(response.status, 401, `${request.method} ${request.path}`);
    assert.equal(codeOf(response.body), 'unauthorized');
  }
});

test('BO-R3: a token that does not check out is a 401', async () => {
  const response = await routeAdmin(get('/admin/orders', { 'cf-access-jwt-assertion': 'bad' }), signedIn);
  assert.equal(response.status, 401);
});

test('BO-R3: the token header is found whatever its case', async () => {
  for (const name of ['Cf-Access-Jwt-Assertion', 'cf-access-jwt-assertion']) {
    const response = await routeAdmin(get('/admin/unknown', { [name]: 'good' }), signedIn);
    assert.equal(response.status, 404, name);
  }
});

test('BO-R5: with the mock login no token is needed', async () => {
  const authenticate = createAuthenticate(mockConfig);
  assert.equal(await authenticate(undefined), MOCK_PARTNER_EMAIL);
  const response = await routeAdmin(get('/admin/unknown'), context({ config: mockConfig }));
  assert.equal(response.status, 404);
});

test('BO-R3: a request from another origin is refused even with a valid token', async () => {
  const from = (origin: string) => routeAdmin(get('/admin/unknown', { ...withToken, Origin: origin }), signedIn);
  const foreign = await from('https://intrus.fr');
  assert.equal(foreign.status, 403);
  assert.equal(codeOf(foreign.body), 'forbidden_origin');
  assert.equal((await from('https://admin-staging.picaron.fr')).status, 404);
});

test('BO-R2: the admin API has no other write and nothing outside /admin/', async () => {
  for (const request of [
    get('/orders', withToken),
    get('/api/health', withToken),
    { ...get('/admin/orders', withToken), method: 'POST' },
    { ...get('/admin/orders/1', withToken), method: 'DELETE' },
    get('/admin/orders/1/anything', withToken),
  ]) {
    assert.equal((await routeAdmin(request, signedIn)).status, 404, `${request.method} ${request.path}`);
  }
});

test('BO-R11: an order id that cannot exist is a 404 without a database read', async () => {
  for (const id of ['abc', '0', '-1', '1.5', '99999999999']) {
    const response = await routeAdmin(get(`/admin/orders/${id}`, withToken), signedIn);
    assert.equal(response.status, 404, id);
    assert.equal(codeOf(response.body), 'order_not_found');
  }
});

test('BO-R8: an invalid filter is a 400 naming it', async () => {
  const response = await routeAdmin(get('/admin/orders?status=lost', withToken), signedIn);
  assert.equal(response.status, 400);
  assert.deepEqual((response.body as { error: { details: unknown } }).error.details, { status: 'invalid' });
});

test('BO-R3: no answer may be cached', async () => {
  for (const headers of [{}, withToken]) {
    const response = await routeAdmin(get('/admin/unknown', headers), signedIn);
    assert.equal(response.headers['Cache-Control'], 'no-store');
  }
});

test('BO-R3: a failing request logs neither customer data nor the token, and answers without details', async () => {
  const logged: unknown[] = [];
  const consoleError = mock.method(console, 'error', (...args: unknown[]) => logged.push(...args));
  const brokenDb = {
    query: async () => {
      throw Object.assign(new Error('invalid value "jean.dupont@exemple.fr"'), { code: '22P02' });
    },
  } as unknown as Db;
  try {
    const response = await routeAdmin(
      get('/admin/orders?q=jean.dupont@exemple.fr', withToken),
      context({ pool: brokenDb, authenticate: async () => 'marie@picaron.fr' })
    );
    assert.equal(response.status, 500);
    assert.deepEqual(response.body, { error: { code: 'internal_error', message: 'Internal error' } });
  } finally {
    consoleError.mock.restore();
  }
  const output = logged.map(String).join('\n');
  assert.match(output, /22P02/);
  assert.doesNotMatch(output, /dupont|marie|good/);
});

test('BO-R2: the public order API has no admin route', async () => {
  const publicContext = () => ({ config: { allowedOrigins: [] } }) as never;
  for (const path of ['/admin/orders', '/api/admin/orders', '/admin/orders/1']) {
    assert.equal((await route(get(path), publicContext)).status, 404, path);
  }
});

async function bundledFiles(entryPoint: string): Promise<string[]> {
  const result = await build({
    entryPoints: [entryPoint],
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    metafile: true,
    external: ['pg-native'],
    logLevel: 'silent',
  });
  return Object.keys(result.metafile.inputs);
}

test('BO-R2: the public function bundles no admin code, the admin function no payment code', async () => {
  const api = await bundledFiles('functions/api/handler.ts');
  assert.deepEqual(api.filter((file) => /(^|\/)admin\//.test(file)), []);
  const admin = await bundledFiles('functions/admin/handler.ts');
  assert.ok(admin.includes('lib/server/admin/router.ts'));
  assert.deepEqual(admin.filter((file) => /payments\/|node_modules\/stripe\//.test(file)), []);
});

test('BO-R2: the Scaleway handler passes the query string on and answers JSON', async () => {
  const saved = { ...process.env };
  Object.assign(process.env, { APP_ENV: 'local', DATABASE_URL, ADMIN_AUTH: 'mock' });
  try {
    const { handle } = await import('../../../functions/admin/handler');
    // An invalid filter is answered before any database read, and only shows if the query string arrived.
    const result = await handle({ httpMethod: 'GET', path: '/admin/orders', queryStringParameters: { status: 'lost' } });
    assert.equal(result.statusCode, 400);
    assert.equal(result.headers['Content-Type'], 'application/json');
    assert.deepEqual(JSON.parse(result.body).error.details, { status: 'invalid' });
  } finally {
    process.env = saved;
  }
});
