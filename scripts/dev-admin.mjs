// `npm run dev:admin` — the back-office screens and the admin API they call, with
// the mock login (BO-R5). Needs APP_ENV=local and DATABASE_URL in .env.local or
// the environment.

import { runTogether } from './run-together.mjs'

const ADMIN_API_PORT = process.env.ADMIN_API_PORT ?? '3002'

runTogether('dev:admin', [
  { label: 'admin API', command: 'npm run admin:api', env: { ADMIN_API_PORT, ADMIN_AUTH: 'mock', ADMIN_LABELS: process.env.ADMIN_LABELS ?? 'true' } },
  // This machine only (-H): with the mock login, whoever reaches it sees every order.
  { label: 'next dev', command: 'npx next dev admin -H 127.0.0.1 -p 3003', env: { ADMIN_API_PORT } },
])
