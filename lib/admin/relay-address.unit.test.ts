import { test } from 'node:test';
import assert from 'node:assert/strict';
import { relayToAdminApi } from './relay';

async function statusFor(apiUrl: string) {
  const calls: string[] = [];
  const fetchApi = (async (url: string | URL | Request) => {
    calls.push(String(url));
    return Response.json({});
  }) as typeof fetch;
  const request = new Request('https://admin.picaron.fr/api/orders');
  const { status } = await relayToAdminApi(request, { ADMIN_API_URL: apiUrl }, fetchApi);
  return { status, called: calls.length > 0 };
}

test('BO-R4: the token is never sent unencrypted to another machine', async () => {
  for (const apiUrl of ['http://admin-api.example', 'http://127.0.0.1.example', 'admin-api.example']) {
    assert.deepEqual(await statusFor(apiUrl), { status: 500, called: false }, apiUrl);
  }
});

test('BO-R4: plain http is accepted on this machine, for local work', async () => {
  for (const apiUrl of ['http://127.0.0.1:3002', 'http://localhost:3002']) {
    assert.deepEqual(await statusFor(apiUrl), { status: 200, called: true }, apiUrl);
  }
});
