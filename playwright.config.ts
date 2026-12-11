// End-to-end tests of the purchase flow in OFFLINE test mode: mock relay
// picker, mock payment, real order API + real Postgres. Deterministic, no
// Stripe/Mondial Relay/internet needed. The back-office runs beside it, with
// the mock login.
//
// Prerequisites: a database at DATABASE_URL with the schema applied
// (npm run db:local:up && npm run db:setup). Then: npm run test:e2e
// With E2E_MAILPIT=1 the confirmation emails go to Mailpit and are checked
// there; otherwise they are printed by the server (EMAIL_TRANSPORT=console).

import { defineConfig, devices } from '@playwright/test';

const PORT = 3100;
// The back-office (e2e/backoffice.spec.ts): its admin API and its screens.
const ADMIN_API_PORT = 3102;
const BACKOFFICE_PORT = 3103;
const DATABASE_URL = process.env.DATABASE_URL ?? 'postgres://picaron:picaron@localhost:5433/picaron_commandes';
const useMailpit = Boolean(process.env.E2E_MAILPIT);

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      // The real static build rather than `next dev`: Next.js allows only one
      // dev server per project folder, so this never clashes with the
      // developer's own `npm run dev` — and it tests the files that get deployed.
      command: 'npm run build && npm start',
      url: `http://localhost:${PORT}/api/health`,
      timeout: 300_000,
      reuseExistingServer: false,
      // Real environment variables win over .env.local: this forces the
      // offline profile whatever the developer's .env.local says.
      env: {
        API_PORT: String(PORT),
        APP_ENV: 'local',
        NEXT_PUBLIC_APP_ENV: 'local',
        // These tests cover the v3 shop and its cart (lib/shop-mode.ts).
        NEXT_PUBLIC_SHOP_MODE: 'cart',
        PAYMENT_PROVIDER: 'mock',
        NEXT_PUBLIC_RELAY_PICKER: 'mock',
        NEXT_PUBLIC_API_BASE_URL: '',
        EMAIL_TRANSPORT: useMailpit ? 'smtp' : 'console',
        SITE_URL: `http://localhost:${PORT}`,
        DATABASE_URL,
      },
    },
    {
      // The admin API with the mock login (BO-R5).
      command: 'node --import tsx scripts/local-admin-server.ts',
      url: `http://127.0.0.1:${ADMIN_API_PORT}/admin/orders`,
      reuseExistingServer: false,
      env: {
        ADMIN_API_PORT: String(ADMIN_API_PORT),
        APP_ENV: 'local',
        ADMIN_AUTH: 'mock',
        ADMIN_ALLOWED_ORIGIN: '',
        // The labels, made by the fake carrier (BO-S5).
        ADMIN_LABELS: 'true',
        // The shipped email goes where the shop's emails go.
        EMAIL_TRANSPORT: useMailpit ? 'smtp' : 'console',
        DATABASE_URL,
      },
    },
    {
      // The built back-office screens, with the relay in front of the admin API.
      command: 'npm run build:admin && node --import tsx scripts/local-backoffice.ts admin/out',
      url: `http://127.0.0.1:${BACKOFFICE_PORT}`,
      timeout: 300_000,
      reuseExistingServer: false,
      env: {
        BACKOFFICE_PORT: String(BACKOFFICE_PORT),
        ADMIN_API_URL: `http://127.0.0.1:${ADMIN_API_PORT}`,
      },
    },
  ],
});
