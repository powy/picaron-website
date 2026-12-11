// Cloudflare Access token check (BO-R3), with Node's crypto only.

import type { KeyObject } from 'node:crypto';

/** The team's public key with this id, or null when the team has no such key. */
export type FindAccessKey = (keyId: string) => Promise<KeyObject | null>;

export interface AccessTokenExpectations {
  /** https://<team>.cloudflareaccess.com */
  issuer: string;
  audience: string;
  findKey: FindAccessKey;
  now: () => Date;
}

/**
 * The partner's email when the token is signed (RS256) by one of the team's
 * keys, for this issuer and audience, and still valid; null otherwise.
 * Throws only when the keys cannot be obtained.
 */
export async function verifyAccessToken(token: string, expected: AccessTokenExpectations): Promise<string | null> {
  void token;
  void expected;
  throw new Error('not implemented');
}

export interface AccessKeysOptions {
  /** https://<team>.cloudflareaccess.com */
  issuer: string;
  fetch?: typeof fetch;
  now?: () => Date;
}

/**
 * The team's public keys, from <issuer>/cdn-cgi/access/certs. Cached for an
 * hour; an unknown key id fetches them again (key rotation), at most once a
 * minute. Throws when they cannot be fetched and the key is not cached.
 */
export function createAccessKeys(options: AccessKeysOptions): FindAccessKey {
  void options;
  throw new Error('not implemented');
}
