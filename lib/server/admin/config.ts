// Settings of the admin function. Separate from ../config.ts on purpose: the
// admin function holds no Stripe key, and the public function no admin setting
// (BO-R2).

import { APP_ENVS, ConfigError, type AppEnv } from '../config';
import type { MailerConfig } from '../email/mailer';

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
  /**
   * How to email a customer (EMAIL_TRANSPORT, SMTP_*, EMAIL_FROM, as for the
   * shop), or null when no customer can be reached: EMAIL_TRANSPORT=emailjs, which
   * only writes to the team, or smtp without SMTP_HOST outside local.
   */
  customerMail: MailerConfig | null;
  /**
   * BO-R26: ADMIN_LABELS. Off by default. Outside local it needs the Mondial
   * Relay settings; locally, without them, the fake carrier makes the labels.
   */
  labelsEnabled: boolean;
  /** The Mondial Relay contract's values, or null (then only the fake carrier can exist, locally). */
  mondialRelay: MondialRelayConfig | null;
}

export interface MondialRelayConfig {
  /** Code enseigne (BDTEST13 in the public sandbox). */
  enseigne: string;
  /** Code marque. Required with the others; WSI2_CreationEtiquette itself takes no brand field. */
  marque: string;
  /** Secret: signs every request. Never logged. */
  privateKey: string;
  /** BO-Q3: the one sender address printed on the labels. */
  sender: { name: string; address: string; postalCode: string; city: string; country: string; phone: string | null };
}

type Env = Record<string, string | undefined>;

// The keys that decide who gets in are fetched from this host, so nothing else
// than an Access team domain is accepted.
const TEAM_DOMAIN = /^[a-z0-9-]+\.cloudflareaccess\.com$/;

function required(env: Env, key: string): string {
  const value = env[key]?.trim();
  if (!value) throw new ConfigError(`la variable ${key} est obligatoire`);
  return value;
}

function parseAppEnv(env: Env): AppEnv {
  const value = required(env, 'APP_ENV');
  const appEnv = APP_ENVS.find((known) => known === value);
  if (!appEnv) throw new ConfigError(`APP_ENV="${value}" n'est pas une valeur autorisée (${APP_ENVS.join(' | ')})`);
  return appEnv;
}

function parseAuth(env: Env, appEnv: AppEnv): AdminAuth {
  const mode = env.ADMIN_AUTH?.trim() || 'access';
  if (mode === 'mock') {
    if (appEnv !== 'local') throw new ConfigError(`ADMIN_AUTH=mock est interdit hors local (APP_ENV=${appEnv})`);
    return { mode: 'mock', partnerEmail: MOCK_PARTNER_EMAIL };
  }
  if (mode !== 'access') throw new ConfigError(`ADMIN_AUTH="${mode}" n'est pas une valeur autorisée (access | mock)`);
  const teamDomain = required(env, 'ACCESS_TEAM_DOMAIN')
    .toLowerCase()
    .replace(/^https:\/\//, '')
    .replace(/\/$/, '');
  if (!TEAM_DOMAIN.test(teamDomain)) {
    throw new ConfigError('ACCESS_TEAM_DOMAIN doit être de la forme <equipe>.cloudflareaccess.com');
  }
  return { mode: 'access', teamDomain, audience: required(env, 'ACCESS_AUD') };
}

const MONDIAL_RELAY_KEYS = [
  'MONDIAL_RELAY_ENSEIGNE',
  'MONDIAL_RELAY_MARQUE',
  'MONDIAL_RELAY_PRIVATE_KEY',
  'MONDIAL_RELAY_SENDER_NAME',
  'MONDIAL_RELAY_SENDER_ADDRESS',
  'MONDIAL_RELAY_SENDER_POSTAL_CODE',
  'MONDIAL_RELAY_SENDER_CITY',
] as const;

/**
 * BO-Q1, BO-Q3: the Mondial Relay settings, or null when none is given. Some but
 * not all is an error: a half-set carrier must not fall back to the fake one.
 * The test brand code (BDTEST…) is refused in production.
 */
function parseMondialRelay(env: Env, appEnv: AppEnv): MondialRelayConfig | null {
  const given = [...MONDIAL_RELAY_KEYS, 'MONDIAL_RELAY_SENDER_COUNTRY', 'MONDIAL_RELAY_SENDER_PHONE'].filter((key) =>
    env[key]?.trim()
  );
  if (given.length === 0) return null;
  const [enseigne, marque, privateKey, name, address, postalCode, city] = MONDIAL_RELAY_KEYS.map((key) => required(env, key));
  if (appEnv === 'production' && /^BDTEST/i.test(enseigne)) {
    throw new ConfigError('MONDIAL_RELAY_ENSEIGNE: le code enseigne de test (BDTEST…) est interdit en production');
  }
  const country = (env.MONDIAL_RELAY_SENDER_COUNTRY?.trim() || 'FR').toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) throw new ConfigError('MONDIAL_RELAY_SENDER_COUNTRY doit être un code pays à 2 lettres');
  return {
    enseigne,
    marque,
    privateKey,
    sender: { name, address, postalCode, city, country, phone: env.MONDIAL_RELAY_SENDER_PHONE?.trim() || null },
  };
}

// FLAG-CLEANUP(admin-labels): remove the flag once labels are validated in production (BO-S5)
function parseLabelsEnabled(env: Env, appEnv: AppEnv, mondialRelay: MondialRelayConfig | null): boolean {
  const value = env.ADMIN_LABELS?.trim() || 'false';
  if (value !== 'true' && value !== 'false') {
    throw new ConfigError(`ADMIN_LABELS="${value}" n'est pas une valeur autorisée (true | false)`);
  }
  // Locally the fake carrier serves when there is no Mondial Relay setting; elsewhere a fake label could reach a real parcel.
  if (value === 'true' && appEnv !== 'local' && !mondialRelay) {
    throw new ConfigError(
      `ADMIN_LABELS=true hors local (APP_ENV=${appEnv}) demande les réglages Mondial Relay (${MONDIAL_RELAY_KEYS.join(', ')})`
    );
  }
  return value === 'true';
}

const EMAIL_TRANSPORTS = ['smtp', 'console', 'emailjs'] as const;

/**
 * No missing setting is an error here: without email the partners can still read
 * and ship orders, and the screens say the email did not go out.
 */
function parseCustomerMail(env: Env, appEnv: AppEnv): MailerConfig | null {
  const value = env.EMAIL_TRANSPORT?.trim() || 'smtp';
  const transport = EMAIL_TRANSPORTS.find((known) => known === value);
  if (!transport) {
    throw new ConfigError(`EMAIL_TRANSPORT="${value}" n'est pas une valeur autorisée (${EMAIL_TRANSPORTS.join(' | ')})`);
  }
  if (transport === 'console' && appEnv === 'production') {
    throw new ConfigError('EMAIL_TRANSPORT=console est interdit en production');
  }
  // FIXME(email): the temporary emailjs transport cannot reach a customer.
  if (transport === 'emailjs') return null;
  const host = env.SMTP_HOST?.trim() || (appEnv === 'local' ? 'localhost' : null);
  if (transport === 'smtp' && !host) return null;
  return {
    emailTransport: transport,
    smtp: {
      host: host ?? 'localhost',
      port: Number(env.SMTP_PORT ?? 1025),
      secure: env.SMTP_SECURE === 'true',
      user: env.SMTP_USER?.trim() || null,
      pass: env.SMTP_PASS?.trim() || null,
    },
    emailjs: { serviceId: null, templateId: null, publicKey: null, privateKey: null },
    emailFrom: env.EMAIL_FROM?.trim() || 'Picaron <commandes@picaron.fr>',
  };
}

/** Throws ConfigError on a missing or unsafe setting. */
export function loadAdminConfig(env: Env = process.env): AdminConfig {
  const appEnv = parseAppEnv(env);
  const allowedOrigin =
    appEnv === 'local' ? env.ADMIN_ALLOWED_ORIGIN?.trim() || null : required(env, 'ADMIN_ALLOWED_ORIGIN');
  const mondialRelay = parseMondialRelay(env, appEnv);
  return {
    appEnv,
    databaseUrl: required(env, 'DATABASE_URL'),
    databasePoolMax: Number(env.DATABASE_POOL_MAX ?? 5),
    auth: parseAuth(env, appEnv),
    allowedOrigin: allowedOrigin?.replace(/\/$/, '') ?? null,
    customerMail: parseCustomerMail(env, appEnv),
    labelsEnabled: parseLabelsEnabled(env, appEnv, mondialRelay),
    mondialRelay,
  };
}
