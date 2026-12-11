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

/** Throws ConfigError on a missing or unsafe setting. */
export function loadAdminConfig(env: Env = process.env): AdminConfig {
  const appEnv = parseAppEnv(env);
  const allowedOrigin =
    appEnv === 'local' ? env.ADMIN_ALLOWED_ORIGIN?.trim() || null : required(env, 'ADMIN_ALLOWED_ORIGIN');
  return {
    appEnv,
    databaseUrl: required(env, 'DATABASE_URL'),
    databasePoolMax: Number(env.DATABASE_POOL_MAX ?? 5),
    auth: parseAuth(env, appEnv),
    allowedOrigin: allowedOrigin?.replace(/\/$/, '') ?? null,
    customerMail: null,
  };
}
