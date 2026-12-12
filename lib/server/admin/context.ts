// Wires the admin function's dependencies from the environment once per process.

import { getPool, type Db } from '../db';
import { createMailer, type SendEmail } from '../email/mailer';
import { createAccessKeys, verifyAccessToken } from './access-token';
import { loadAdminConfig, type AdminConfig } from './config';
import { createFakeLabelCarrier } from './fake-label-carrier';
import type { LabelCarrier } from './label-carrier';
import { createMondialRelayCarrier } from './mondial-relay-carrier';

/** The partner's email, or null when the request carries no valid proof of identity. */
export type Authenticate = (accessToken: string | undefined) => Promise<string | null>;

export interface AdminContext {
  config: AdminConfig;
  pool: Db;
  authenticate: Authenticate;
  /** Emails a customer. Absent or null: no customer can be reached (config.customerMail). */
  sendEmail?: SendEmail | null;
  /** Makes the labels. Absent or null: none (ADMIN_LABELS is off). */
  labelCarrier?: LabelCarrier | null;
}

/** The Access token check, or the mock login when the configuration says so (local only). */
export function createAuthenticate(
  config: AdminConfig,
  deps: { fetch?: typeof fetch; now?: () => Date } = {}
): Authenticate {
  const { auth } = config;
  if (auth.mode === 'mock') return async () => auth.partnerEmail;

  const issuer = `https://${auth.teamDomain}`;
  const now = deps.now ?? (() => new Date());
  const findKey = createAccessKeys({ issuer, fetch: deps.fetch, now });
  return async (token) =>
    token ? verifyAccessToken(token, { issuer, audience: auth.audience, findKey, now }) : null;
}

let cached: AdminContext | null = null;

export function getAdminContext(): AdminContext {
  if (cached) return cached;
  const config = loadAdminConfig();
  cached = {
    config,
    pool: getPool(config.databaseUrl, config.databasePoolMax),
    authenticate: createAuthenticate(config),
    sendEmail: config.customerMail ? createMailer(config.customerMail) : null,
    // FLAG-CLEANUP(admin-labels): remove the flag once labels are validated in production (BO-S5)
    labelCarrier: createLabelCarrier(config),
  };
  return cached;
}

/** Mondial Relay when its settings are there; else the fake one (local only: config.ts refuses it elsewhere). */
export function createLabelCarrier(config: AdminConfig): LabelCarrier | null {
  if (!config.labelsEnabled) return null;
  return config.mondialRelay ? createMondialRelayCarrier(config.mondialRelay) : createFakeLabelCarrier();
}
