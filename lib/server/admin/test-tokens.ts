// Cloudflare Access look-alike tokens, signed with a throwaway key, for tests.

import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';

export const ISSUER = 'https://picaron.cloudflareaccess.com';
export const AUDIENCE = 'aud-of-the-back-office';
export const KEY_ID = 'key-1';
export const NOW = new Date('2026-12-15T10:00:00Z');

export const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const seconds = (date: Date) => Math.floor(date.getTime() / 1000);

export function signToken(
  claims: Record<string, unknown> = {},
  { header = {}, key = privateKey }: { header?: Record<string, unknown>; key?: KeyObject } = {}
): string {
  const body = `${encode({ alg: 'RS256', kid: KEY_ID, ...header })}.${encode({
    iss: ISSUER,
    aud: [AUDIENCE],
    email: 'marie@picaron.fr',
    exp: seconds(NOW) + 3600,
    nbf: seconds(NOW) - 60,
    ...claims,
  })}`;
  return `${body}.${sign('RSA-SHA256', Buffer.from(body), key).toString('base64url')}`;
}
