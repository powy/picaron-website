// The back-office screens: a static site of their own, apart from the public one
// (BO-R1). `npm run build:admin` writes it to admin/out/.

import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The screens import the shared types and helpers of ../lib.
const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

/** @type {import('next').NextConfig} */
const nextConfig = { turbopack: { root: repositoryRoot } };

// In `next dev` there is no Cloudflare relay: /api goes straight to the local
// admin API (npm run dev:admin).
/** @type {import('next').NextConfig} */
const devConfig = {
  ...nextConfig,
  async rewrites() {
    const apiPort = process.env.ADMIN_API_PORT ?? '3002';
    return [{ source: '/api/:path*', destination: `http://127.0.0.1:${apiPort}/admin/:path*` }];
  },
};

export default function config(phase) {
  return phase === PHASE_DEVELOPMENT_SERVER ? devConfig : { ...nextConfig, output: 'export' };
}
