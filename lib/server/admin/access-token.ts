// Cloudflare Access token check (BO-R3), with Node's crypto only.

import { createPublicKey, verify, type JsonWebKey, type KeyObject } from 'node:crypto';

/** The team's public key with this id, or null when the team has no such key. */
export type FindAccessKey = (keyId: string) => Promise<KeyObject | null>;

export interface AccessTokenExpectations {
  /** https://<team>.cloudflareaccess.com */
  issuer: string;
  audience: string;
  findKey: FindAccessKey;
  now: () => Date;
}

// Access sets nbf to the time of issue: tolerate a server clock slightly behind.
const NOT_BEFORE_LEEWAY_SECONDS = 60;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function decodeJson(part: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
    return isRecord(value) ? value : null;
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

function emailFromClaims(
  claims: Record<string, unknown>,
  { issuer, audience }: AccessTokenExpectations,
  nowSeconds: number
): string | null {
  const { iss, aud, exp, nbf, email } = claims;
  if (iss !== issuer) return null;
  if (!(Array.isArray(aud) ? aud : [aud]).includes(audience)) return null;
  if (typeof exp !== 'number' || exp <= nowSeconds) return null;
  if (nbf !== undefined && (typeof nbf !== 'number' || nbf > nowSeconds + NOT_BEFORE_LEEWAY_SECONDS)) return null;
  // Service tokens have no email: they are not a partner.
  return typeof email === 'string' && email ? email : null;
}

/**
 * The partner's email when the token is signed (RS256) by one of the team's
 * keys, for this issuer and audience, and still valid; null otherwise.
 * Throws only when the keys cannot be obtained.
 */
export async function verifyAccessToken(token: string, expected: AccessTokenExpectations): Promise<string | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [encodedHeader, encodedClaims, signature] = parts;
  const header = decodeJson(encodedHeader);
  const claims = decodeJson(encodedClaims);
  // The algorithm is fixed here, never taken from the token.
  if (!header || !claims || header.alg !== 'RS256' || typeof header.kid !== 'string') return null;

  const key = await expected.findKey(header.kid);
  if (!key) return null;
  const signed = Buffer.from(`${encodedHeader}.${encodedClaims}`);
  if (!verify('RSA-SHA256', signed, key, Buffer.from(signature, 'base64url'))) return null;

  return emailFromClaims(claims, expected, Math.floor(expected.now().getTime() / 1000));
}

export interface AccessKeysOptions {
  /** https://<team>.cloudflareaccess.com */
  issuer: string;
  fetch?: typeof fetch;
  now?: () => Date;
}

export class AccessKeysError extends Error {
  readonly code = 'access_keys_unavailable';

  constructor(reason: string) {
    super(`Cloudflare Access keys unavailable: ${reason}`);
    this.name = 'AccessKeysError';
  }
}

const CACHE_MS = 60 * 60_000;
const MIN_FETCH_INTERVAL_MS = 60_000;
const FETCH_TIMEOUT_MS = 5_000;

async function fetchKeys(url: string, fetchImpl: typeof fetch): Promise<Map<string, KeyObject>> {
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!response.ok) throw new AccessKeysError(`HTTP ${response.status}`);
  const body: unknown = await response.json();
  if (!isRecord(body) || !Array.isArray(body.keys)) throw new AccessKeysError('unexpected answer');
  return new Map(
    body.keys
      .filter((jwk): jwk is JsonWebKey & { kid: string } => isRecord(jwk) && jwk.kty === 'RSA' && typeof jwk.kid === 'string')
      .map((jwk) => [jwk.kid, createPublicKey({ key: jwk, format: 'jwk' })])
  );
}

/**
 * The team's public keys, from <issuer>/cdn-cgi/access/certs. Cached for an
 * hour; an unknown key id fetches them again (key rotation), at most once a
 * minute. Throws when they cannot be fetched and the key is not cached.
 */
export function createAccessKeys(options: AccessKeysOptions): FindAccessKey {
  const url = `${options.issuer}/cdn-cgi/access/certs`;
  const fetchImpl = options.fetch ?? fetch;
  const now = options.now ?? (() => new Date());

  let keys = new Map<string, KeyObject>();
  let fetchedAt = -Infinity;
  let attemptedAt = -Infinity;
  let failure: unknown = null;
  let pending: Promise<void> | null = null;

  async function refresh(): Promise<void> {
    attemptedAt = now().getTime();
    try {
      keys = await fetchKeys(url, fetchImpl);
      fetchedAt = attemptedAt;
      failure = null;
    } catch (error) {
      failure = error;
      throw error;
    }
  }

  return async (keyId) => {
    const time = now().getTime();
    const cached = keys.get(keyId);
    if (cached && time - fetchedAt < CACHE_MS) return cached;

    if (pending || time - attemptedAt >= MIN_FETCH_INTERVAL_MS) {
      // Requests arriving during a fetch wait for it rather than being refused.
      pending ??= refresh().finally(() => {
        pending = null;
      });
      try {
        await pending;
      } catch (error) {
        if (!cached) throw error;
        return cached;
      }
    } else if (!cached && failure) {
      throw failure;
    }
    return keys.get(keyId) ?? null;
  };
}
