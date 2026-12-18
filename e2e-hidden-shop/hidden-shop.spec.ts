// The v3 shop at its hidden address, next to the live Stripe shop: customers
// see no difference, nothing points to the hidden shop, and a whole purchase
// can be made from it. Offline test mode, as in e2e/checkout.spec.ts.
// FLAG-CLEANUP(hidden-cart): remove this folder once the v3 shop is on /boutique.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const HIDDEN_SHOP = '/fr/boutique-v3';
const LIVE_PAYMENT_LINKS = [
  'https://buy.stripe.com/dRmdR8fVY9T31pw45W67S01',
  'https://buy.stripe.com/6oUfZgh028OZ0ls45W67S02',
  'https://buy.stripe.com/eVqdR84dg2qB0ls6e467S04',
];

async function addGameAndOpenCart(page: Page) {
  await page.goto(HIDDEN_SHOP);
  await page.getByRole('button', { name: 'Ajouter le jeu au panier' }).click();
  await page.getByRole('link', { name: 'Voir le panier et commander' }).click();
  await expect(page).toHaveURL(/\/fr\/panier$/);
}

async function orderToPaymentStep(page: Page) {
  await addGameAndOpenCart(page);
  await page.getByRole('button', { name: /^Colissimo(?! Europe)/ }).click();
  await page.getByRole('button', { name: 'Passer commande' }).click();
  const address = {
    lastName: 'Dupont',
    firstName: 'Jean',
    address: '10 rue de la Paix',
    postalCode: '69001',
    city: 'Lyon',
    email: 'jean.e2e@exemple.fr',
    phone: '0612345678',
  };
  for (const [field, value] of Object.entries(address)) {
    await page.locator(`#delivery-${field}`).fill(value);
  }
  await page.getByRole('button', { name: 'Continuer vers le paiement' }).click();
  await expect(page.getByTestId('mock-payment-form')).toBeVisible();
}

test.describe('the live shop does not change', () => {
  test('/fr/boutique sells through the Stripe Payment Links, without a cart', async ({ page }) => {
    await page.goto('/fr/boutique');
    for (const link of LIVE_PAYMENT_LINKS) {
      await expect(page.locator(`a[href="${link}"]`).first()).toBeVisible();
    }
    await expect(page.getByRole('button', { name: /au panier/ })).toHaveCount(0);
  });

  test('a customer back from Stripe sees the confirmation, without any order API call', async ({ page }) => {
    const apiCalls: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/api/')) apiCalls.push(request.url());
    });
    await page.goto('/fr/commande/succes?session_id=cs_live_abcdef');
    await expect(page.getByRole('heading', { name: 'Commande confirmée !' })).toBeVisible();
    await expect(page.getByText('Référence de commande: cs_live_...')).toBeVisible();
    expect(apiCalls).toEqual([]);
  });

  test('a customer who cancels on Stripe is sent back to the live shop', async ({ page }) => {
    await page.goto('/fr/commande/annulation');
    await expect(page.getByRole('heading', { name: 'Commande annulée' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Retourner à la boutique' })).toHaveAttribute('href', '/fr/boutique');
  });
});

test.describe('the live return pages are served as before', () => {
  for (const path of ['/fr/commande/succes', '/fr/commande/annulation']) {
    test(`${path} keeps its search engine rule`, async ({ request }) => {
      const html = await (await request.get(path)).text();
      expect(html.match(/<meta name="robots" content="([^"]*)"/)?.[1]).toBe('noindex, follow');
    });
  }

  test('the cancel page shows its text before any script runs', async ({ request }) => {
    const html = await (await request.get('/fr/commande/annulation')).text();
    expect(html.includes('<h1 class="title-page">Commande annulée</h1>')).toBe(true);
  });
});

test.describe('a purchase from the hidden shop', () => {
  test('goes from the product to the paid order, and back to the hidden shop', async ({ page }) => {
    await orderToPaymentStep(page);
    await page.getByRole('button', { name: 'Simuler un paiement accepté' }).click();
    await expect(page.getByTestId('order-status-paid')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Retour à la boutique' })).toHaveAttribute('href', HIDDEN_SHOP);
  });

  test('can be abandoned at the payment step, then resumed', async ({ page }) => {
    await orderToPaymentStep(page);
    await page.getByRole('link', { name: 'Abandonner le paiement' }).click();
    await expect(page.getByRole('link', { name: 'Retourner à la boutique' })).toHaveAttribute('href', HIDDEN_SHOP);
    await page.getByRole('link', { name: 'Reprendre le paiement' }).click();
    await expect(page.getByTestId('mock-payment-form')).toBeVisible();
  });

  test('keeps the visitor in the hidden shop from the cart', async ({ page }) => {
    await addGameAndOpenCart(page);
    await page.getByRole('link', { name: 'Continuer mes achats' }).click();
    await expect(page).toHaveURL(new RegExp(`${HIDDEN_SHOP}$`));
  });

  test('shows no cart in the menu, whose shop link stays the live shop', async ({ page }) => {
    await addGameAndOpenCart(page);
    const menu = page.locator('nav');
    await expect(menu.getByTestId('nav-cart-badge')).toHaveCount(0);
    await expect(menu.locator('a[href="/fr/panier"]')).toHaveCount(0);
    await expect(menu.locator('a[href="/fr/boutique"]').first()).toBeVisible();
    await expect(menu.locator(`a[href="${HIDDEN_SHOP}"]`)).toHaveCount(0);
  });
});

test.describe('the hidden shop cannot be found', () => {
  for (const path of [HIDDEN_SHOP, '/fr/panier', '/fr/commande/adresse', '/fr/commande/paiement']) {
    test(`${path} asks search engines not to index it nor follow its links`, async ({ page }) => {
      const response = await page.request.get(path);
      expect(response.status()).toBe(200);
      const robotsRule = (await response.text()).match(/<meta name="robots" content="([^"]*)"/)?.[1];
      expect(robotsRule).toBe('noindex, nofollow');
    });
  }

  test('it gives search engines no product data, which would compete with the live shop', async ({ page }) => {
    const response = await page.goto(HIDDEN_SHOP);
    expect(response?.status()).toBe(200);
    await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(0);
  });

  // The last two are where the live shop's customers come back from Stripe.
  for (const path of [
    '/fr/boutique',
    '/fr/boucaniers/presentation',
    '/fr/commande/succes',
    '/fr/commande/annulation',
  ]) {
    test(`${path} and its scripts do not contain its address`, async ({ request }) => {
      const html = await (await request.get(path)).text();
      expect(html.includes('boutique-v3')).toBe(false);
      const scripts = [...new Set(html.match(/\/_next\/static\/[^"\\]+\.js/g))];
      expect(scripts.length).toBeGreaterThan(0);
      for (const script of scripts) {
        const response = await request.get(script);
        expect(response.status()).toBe(200);
        expect((await response.text()).includes('boutique-v3'), script).toBe(false);
      }
    });
  }

  test('no build file lists every page of the site', () => {
    const buildFiles = readdirSync('out/_next/static', { recursive: true }) as string[];
    expect(buildFiles.filter((name) => name.endsWith('Manifest.js'))).toEqual([]);
  });

  test('only the cart and checkout pages mention its address', () => {
    const publicText = (readdirSync('out', { recursive: true }) as string[]).filter(
      (file) => /\.(html|xml)$/.test(file) || ['robots.txt', '_redirects', '_headers'].includes(file)
    );
    expect(publicText).toContain('sitemap.xml');
    const mentions = publicText
      .filter((file) => readFileSync(join('out', file), 'utf8').includes('boutique-v3'))
      // Windows lists fr\panier.html: compare with forward slashes.
      .filter((file) => !/^(fr|en)\/(boutique-v3|panier|commande\/[\w-]+)\.html$/.test(file.replaceAll('\\', '/')));
    expect(mentions).toEqual([]);
  });
});
