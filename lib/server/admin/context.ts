// Wires the admin function's dependencies from the environment once per process.

import type { Db } from '../db';
import type { AdminConfig } from './config';

/** The partner's email, or null when the request carries no valid proof of identity. */
export type Authenticate = (accessToken: string | undefined) => Promise<string | null>;

export interface AdminContext {
  config: AdminConfig;
  pool: Db;
  authenticate: Authenticate;
}

export function createAuthenticate(
  config: AdminConfig,
  deps: { fetch?: typeof fetch; now?: () => Date } = {}
): Authenticate {
  void config;
  void deps;
  throw new Error('not implemented');
}

export function getAdminContext(): AdminContext {
  throw new Error('not implemented');
}
