// Settings of the admin function. Separate from ../config.ts on purpose: the
// admin function holds no Stripe key, and the public function no admin setting
// (BO-R2).

import type { AppEnv } from '../config';

export type AdminAuth =
  | { mode: 'access'; teamDomain: string; audience: string }
  /** Local work and tests only: every request is this partner (BO-R5). */
  | { mode: 'mock'; partnerEmail: string };

export const MOCK_PARTNER_EMAIL = 'associe@picaron.test';

export interface AdminConfig {
  appEnv: AppEnv;
  databaseUrl: string;
  databasePoolMax: number;
  auth: AdminAuth;
  /** The back-office's own address. A request from another origin is refused. Required outside local. */
  allowedOrigin: string | null;
}

export function loadAdminConfig(env: Record<string, string | undefined> = process.env): AdminConfig {
  void env;
  throw new Error('not implemented');
}
