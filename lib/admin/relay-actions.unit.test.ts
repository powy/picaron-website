// What the relay lets through for the actions (BO-D17: only what they need).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { relayToAdminApi } from './relay';

const ENV = { ADMIN_API_URL: 'https://admin-api.example' };
const SITE = 'https://admin.picaron.fr';

function fakeApi() {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchApi = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return Response.json({ ok: true });
  }) as typeof fetch;
  return { calls, fetchApi };
}

const post = (path: string, body = '{}') =>
  new Request(`${SITE}${path}`, {
    method: 'POST',
    body,
    headers: {
      'Content-Type': 'application/json',
      'Cf-Access-Jwt-Assertion': 'the-token',
      Origin: SITE,
      Cookie: 'CF_Authorization=secret',
    },
  });

test('BO-R4, BO-R14, BO-R22: the five actions are forwarded with their body, still without cookies', async () => {
  const api = fakeApi();
  for (const action of ['ship', 'cancel', 'tracking', 'shipping-email', 'label']) {
    const response = await relayToAdminApi(post(`/api/orders/12/${action}`, `{"a":"${action}"}`), ENV, api.fetchApi);
    assert.equal(response.status, 200, action);
    const { url, init } = api.calls.at(-1)!;
    assert.equal(url, `https://admin-api.example/admin/orders/12/${action}`);
    assert.equal(init.method, 'POST');
    assert.equal(init.body, `{"a":"${action}"}`);
    assert.equal(init.redirect, 'manual');
    assert.deepEqual(Object.fromEntries(new Headers(init.headers)), {
      'content-type': 'application/json',
      'cf-access-jwt-assertion': 'the-token',
      origin: SITE,
    });
  }
});

test('BO-R4: nothing else can be posted, and no other method', async () => {
  const api = fakeApi();
  const refused = [
    post('/api/orders'),
    post('/api/orders/12'),
    post('/api/orders/12/delete'),
    post('/api/orders/12/ship/more'),
    post('/api/orders/abc/ship'),
    new Request(`${SITE}/api/orders/12/ship`, { method: 'PUT', body: '{}' }),
    new Request(`${SITE}/api/orders/12/ship`, { method: 'DELETE' }),
  ];
  for (const request of refused) {
    const response = await relayToAdminApi(request, ENV, api.fetchApi);
    assert.equal(response.status, 405, `${request.method} ${request.url}`);
  }
  assert.equal(api.calls.length, 0);
});
