import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../../admin/functions/api/[[path]]';
import { relayToAdminApi } from './relay';

const ENV = { ADMIN_API_URL: 'https://admin-api.example' };
const SITE = 'https://admin.picaron.fr';

/** A fake admin API that records what it receives. */
function fakeApi(response: () => Response = () => Response.json({ ok: true })) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchApi = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return response();
  }) as typeof fetch;
  return { calls, fetchApi };
}

const sent = (init: RequestInit) => Object.fromEntries(new Headers(init.headers));

test('BO-R4: /api/... is forwarded to /admin/... with its query string', async () => {
  const api = fakeApi();
  await relayToAdminApi(new Request(`${SITE}/api/orders?status=all&q=Jean+Dupont`), ENV, api.fetchApi);
  await relayToAdminApi(new Request(`${SITE}/api/orders/12`), { ADMIN_API_URL: `${ENV.ADMIN_API_URL}/` }, api.fetchApi);
  assert.deepEqual(
    api.calls.map((call) => call.url),
    ['https://admin-api.example/admin/orders?status=all&q=Jean+Dupont', 'https://admin-api.example/admin/orders/12']
  );
});

test('BO-R4: the Access token and the Origin are forwarded, the cookies are not', async () => {
  const api = fakeApi();
  const request = new Request(`${SITE}/api/orders`, {
    headers: {
      'Cf-Access-Jwt-Assertion': 'the-token',
      Origin: SITE,
      Cookie: 'CF_Authorization=secret',
      Authorization: 'Bearer other',
    },
  });
  await relayToAdminApi(request, ENV, api.fetchApi);
  const headers = sent(api.calls[0].init);
  assert.equal(headers['cf-access-jwt-assertion'], 'the-token');
  assert.equal(headers.origin, SITE);
  assert.equal(headers.cookie, undefined);
  assert.equal(headers.authorization, undefined);
});

test('BO-R4: without a token or an Origin, none is made up', async () => {
  const api = fakeApi();
  await relayToAdminApi(new Request(`${SITE}/api/orders`), ENV, api.fetchApi);
  const headers = sent(api.calls[0].init);
  assert.equal(headers['cf-access-jwt-assertion'], undefined);
  assert.equal(headers.origin, undefined);
});

test("BO-R4: the API's status and body come back, never cacheable", async () => {
  const body = { error: { code: 'unauthorized', message: 'Unauthorized' } };
  const api = fakeApi(() => Response.json(body, { status: 401, headers: { 'Set-Cookie': 'a=b' } }));
  const response = await relayToAdminApi(new Request(`${SITE}/api/orders`), ENV, api.fetchApi);
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), body);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.match(response.headers.get('content-type') ?? '', /^application\/json/);
  assert.equal(response.headers.get('set-cookie'), null);
});

async function expectError(response: Response, status: number, code: string) {
  assert.equal(response.status, status);
  assert.equal(((await response.json()) as { error: { code: string } }).error.code, code);
  assert.equal(response.headers.get('cache-control'), 'no-store');
}

test('BO-R4: outside the actions, only reading is relayed', async () => {
  const api = fakeApi();
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    const request = new Request(`${SITE}/api/orders/1`, { method });
    await expectError(await relayToAdminApi(request, ENV, api.fetchApi), 405, 'method_not_allowed');
  }
  assert.equal(api.calls.length, 0);
});

test('BO-R4: nothing outside /admin/ of the API can be reached', async () => {
  const api = fakeApi();
  for (const path of ['/api/../health', '/api/%2e%2e/health', '/api//evil.example/x', '/api/..%2f..%2fhealth']) {
    await relayToAdminApi(new Request(`${SITE}${path}`), ENV, api.fetchApi);
  }
  for (const { url } of api.calls) {
    const { host, pathname } = new URL(url);
    assert.equal(host, 'admin-api.example', url);
    assert.ok(pathname.startsWith('/admin/'), url);
  }
});

test('BO-R4: without the API address, the relay says it is misconfigured', async () => {
  const api = fakeApi();
  const response = await relayToAdminApi(new Request(`${SITE}/api/orders`), {}, api.fetchApi);
  await expectError(response, 500, 'server_misconfigured');
  assert.equal(api.calls.length, 0);
});

test('BO-R4: an unreachable API is a 502', async () => {
  const fetchApi = (async () => {
    throw new TypeError('fetch failed');
  }) as typeof fetch;
  await expectError(await relayToAdminApi(new Request(`${SITE}/api/orders`), ENV, fetchApi), 502, 'api_unreachable');
});

test('BO-R4: a redirect from the API is not followed, so the token goes nowhere else', async () => {
  const api = fakeApi(() => new Response(null, { status: 302, headers: { Location: 'https://elsewhere.example/' } }));
  const response = await relayToAdminApi(new Request(`${SITE}/api/orders`), ENV, api.fetchApi);
  assert.equal(api.calls[0].init.redirect, 'manual');
  await expectError(response, 502, 'api_unreachable');
});

test('BO-R4: an answer that is not JSON is a 502 in the API error shape', async () => {
  const api = fakeApi(() => new Response('<html>Bad gateway</html>', { status: 502, headers: { 'Content-Type': 'text/html' } }));
  await expectError(await relayToAdminApi(new Request(`${SITE}/api/orders`), ENV, api.fetchApi), 502, 'api_unreachable');
});

test('BO-R4: the Pages Function under /api/ is the relay, with the address from its settings', async () => {
  const response = await onRequest({ request: new Request(`${SITE}/api/orders`), env: {} });
  await expectError(response, 500, 'server_misconfigured');
});
