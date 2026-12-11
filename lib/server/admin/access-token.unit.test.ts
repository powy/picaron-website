import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, generateKeyPairSync } from 'node:crypto';
import { createAccessKeys, verifyAccessToken, type AccessTokenExpectations } from './access-token';
import { AUDIENCE, ISSUER, KEY_ID, NOW, publicKey, signToken } from './test-tokens';

const expected: AccessTokenExpectations = {
  issuer: ISSUER,
  audience: AUDIENCE,
  findKey: async (keyId) => (keyId === KEY_ID ? publicKey : null),
  now: () => NOW,
};
const verify = (token: string) => verifyAccessToken(token, expected);
const nowSeconds = Math.floor(NOW.getTime() / 1000);
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

test('BO-R3: a valid token gives the partner email', async () => {
  assert.equal(await verify(signToken()), 'marie@picaron.fr');
  assert.equal(await verify(signToken({ aud: AUDIENCE })), 'marie@picaron.fr');
});

test('BO-R3: a token signed by another key is refused', async () => {
  const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
  assert.equal(await verify(signToken({}, { key: other.privateKey })), null);
});

test('BO-R3: a token whose content was changed after signing is refused', async () => {
  const [header, , signature] = signToken().split('.');
  const forged = encode({ iss: ISSUER, aud: [AUDIENCE], email: 'intrus@exemple.fr', exp: nowSeconds + 3600 });
  assert.equal(await verify(`${header}.${forged}.${signature}`), null);
});

test('BO-R3: only RS256 is accepted (no unsigned token, no HMAC with the public key)', async () => {
  const [, claims] = signToken().split('.');
  assert.equal(await verify(`${encode({ alg: 'none', kid: KEY_ID })}.${claims}.`), null);
  const body = `${encode({ alg: 'HS256', kid: KEY_ID })}.${claims}`;
  const secret = publicKey.export({ type: 'spki', format: 'pem' });
  assert.equal(await verify(`${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`), null);
});

test('BO-R3: an unknown key id is refused', async () => {
  assert.equal(await verify(signToken({}, { header: { kid: 'key-2' } })), null);
  assert.equal(await verify(signToken({}, { header: { kid: undefined } })), null);
});

test('BO-R3: a wrong audience or issuer is refused', async () => {
  assert.equal(await verify(signToken({ aud: ['another-application'] })), null);
  assert.equal(await verify(signToken({ aud: undefined })), null);
  assert.equal(await verify(signToken({ iss: 'https://intrus.cloudflareaccess.com' })), null);
});

test('BO-R3: an expired, not yet valid or never expiring token is refused', async () => {
  assert.equal(await verify(signToken({ exp: nowSeconds - 1 })), null);
  assert.equal(await verify(signToken({ exp: nowSeconds })), null);
  assert.equal(await verify(signToken({ exp: undefined })), null);
  assert.equal(await verify(signToken({ nbf: nowSeconds + 300 })), null);
});

test('BO-R3: a token without an email (service token) is refused', async () => {
  assert.equal(await verify(signToken({ email: undefined })), null);
  assert.equal(await verify(signToken({ email: '' })), null);
});

test('BO-R3: text that is not a token is refused without looking for a key', async () => {
  const neverAsked = {
    ...expected,
    findKey: async () => assert.fail('no key should be looked up'),
  };
  for (const garbage of ['', 'abc', 'a.b', 'a.b.c', 'a.b.c.d', `${encode(null)}.${encode(null)}.x`]) {
    assert.equal(await verifyAccessToken(garbage, neverAsked), null, JSON.stringify(garbage));
  }
});

function fakeCerts(keyIds: () => string[]) {
  const urls: string[] = [];
  let failing = false;
  const fetch = (async (url: string | URL | Request) => {
    urls.push(String(url));
    if (failing) return new Response('down', { status: 503 });
    const jwk = publicKey.export({ format: 'jwk' });
    return Response.json({ keys: keyIds().map((kid) => ({ ...jwk, kid })) });
  }) as typeof globalThis.fetch;
  return { fetch, urls, fail: () => (failing = true) };
}

test('BO-R3: the keys come from the Access team and are cached', async () => {
  const certs = fakeCerts(() => [KEY_ID]);
  const findKey = createAccessKeys({ issuer: ISSUER, fetch: certs.fetch, now: () => NOW });
  assert.equal(await verifyAccessToken(signToken(), { ...expected, findKey }), 'marie@picaron.fr');
  await findKey(KEY_ID);
  assert.deepEqual(certs.urls, [`${ISSUER}/cdn-cgi/access/certs`]);
});

test('BO-R3: a rotated key is fetched, but unknown ids cannot trigger more than one fetch a minute', async () => {
  let published = [KEY_ID];
  let now = NOW.getTime();
  const certs = fakeCerts(() => published);
  const findKey = createAccessKeys({ issuer: ISSUER, fetch: certs.fetch, now: () => new Date(now) });
  await findKey(KEY_ID);

  published = [KEY_ID, 'key-2'];
  assert.equal(await findKey('key-2'), null);
  assert.equal(await findKey('key-3'), null);
  assert.equal(certs.urls.length, 1);

  now += 61_000;
  assert.ok(await findKey('key-2'));
  assert.equal(certs.urls.length, 2);
});

test('BO-R3: a key withdrawn by the team stops being accepted after an hour', async () => {
  let published = [KEY_ID];
  let now = NOW.getTime();
  const certs = fakeCerts(() => published);
  const findKey = createAccessKeys({ issuer: ISSUER, fetch: certs.fetch, now: () => new Date(now) });
  assert.ok(await findKey(KEY_ID));
  published = [];
  now += 61 * 60_000;
  assert.equal(await findKey(KEY_ID), null);
});

test('BO-R3: when the keys cannot be fetched, a cached key still works and nothing else is accepted', async () => {
  let now = NOW.getTime();
  const certs = fakeCerts(() => [KEY_ID]);
  const findKey = createAccessKeys({ issuer: ISSUER, fetch: certs.fetch, now: () => new Date(now) });
  await findKey(KEY_ID);
  certs.fail();
  now += 61 * 60_000;
  assert.ok(await findKey(KEY_ID));

  const cold = createAccessKeys({ issuer: ISSUER, fetch: certs.fetch, now: () => new Date(now) });
  await assert.rejects(cold(KEY_ID));
});
