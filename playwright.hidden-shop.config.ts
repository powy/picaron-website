// The site as it is while the v3 shop is tested next to the live one:
// NEXT_PUBLIC_SHOP_MODE=hidden-cart (lib/shop-mode.ts). The mode is fixed at
// build time, so these tests need their own build; everything else is the
// offline profile of playwright.config.ts. Run by npm run test:e2e.
// FLAG-CLEANUP(hidden-cart): remove this file, e2e-hidden-shop/ and the second
// half of test:e2e in package.json.

import { defineConfig } from '@playwright/test';
import baseConfig from './playwright.config';

const [siteServer] = [baseConfig.webServer ?? []].flat();

export default defineConfig({
  ...baseConfig,
  testDir: './e2e-hidden-shop',
  webServer: {
    ...siteServer,
    env: { ...siteServer.env, NEXT_PUBLIC_SHOP_MODE: 'hidden-cart' },
  },
});
