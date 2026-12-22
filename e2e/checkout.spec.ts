// Scenarios A (Mondial Relay), B (Colissimo) and Colissimo Europe from
// shop update plan/LOCAL-TEST-GUIDE.md, run in the offline test mode.

import { expect, test, type Locator, type Page } from '@playwright/test';

const ADDRESS = {
  lastName: 'Dupont',
  firstName: 'Jean',
  address: '10 rue de la Paix',
  postalCode: '69001',
  city: 'Lyon',
  email: 'jean.e2e@exemple.fr',
  phone: '0612345678',
};

// "Colissimo" alone must not match the "Colissimo Europe" button.
const METHOD_BUTTONS = {
  'Mondial Relay': /^Mondial Relay/,
  Colissimo: /^Colissimo(?! Europe)/,
  'Colissimo Europe': /^Colissimo Europe/,
};

async function addBoucaniersAndChoose(page: Page, method: 'Mondial Relay' | 'Colissimo') {
  await page.goto('/fr/boutique');
  await page.getByRole('button', { name: 'Ajouter le jeu au panier' }).click();
  await page.goto('/fr/panier');
  await expect(page.getByTestId('cart-shipping')).toContainText('Choisissez un mode de livraison');
  // Each carrier shows its fee before it is chosen (lib/shipping.ts).
  await expect(page.getByTestId('shipping-fee-mondial_relay')).toContainText('7,99');
  await expect(page.getByTestId('shipping-fee-colissimo')).toContainText('11,09');
  await expect(page.getByTestId('shipping-fee-colissimo_europe')).toContainText('23,39');
  await page.getByRole('button', { name: METHOD_BUTTONS[method] }).click();
  // One game: 69 € + the chosen carrier's game fee.
  const [fee, total] = method === 'Mondial Relay' ? ['7,99', '76,99'] : ['11,09', '80,09'];
  await expect(page.getByTestId('cart-shipping')).toContainText(fee);
  await expect(page.getByTestId('cart-total')).toContainText(total);
  await page.getByRole('button', { name: 'Passer commande' }).click();
  await expect(page).toHaveURL(/\/fr\/commande\/adresse$/);
}

async function fillAddress(page: Page, prefix: 'billing' | 'delivery', overrides: Partial<typeof ADDRESS> = {}) {
  const values = { ...ADDRESS, ...overrides };
  for (const [key, value] of Object.entries(values)) {
    await page.locator(`#${prefix}-${key}`).fill(value);
  }
}

async function continueToPayment(page: Page) {
  await page.getByRole('button', { name: 'Continuer vers le paiement' }).click();
  await expect(page).toHaveURL(/\/fr\/commande\/paiement\?order=/);
  await expect(page.getByTestId('mock-payment-form')).toBeVisible();
  return new URL(page.url()).searchParams.get('order')!;
}

async function orderStatus(page: Page, publicId: string) {
  const response = await page.request.get(`/api/orders/${publicId}`);
  return (await response.json()).status as string;
}

async function expectMailpitEmail(page: Page, publicId: string) {
  if (!process.env.E2E_MAILPIT) return;
  // The email gives the order number (PIC-000042), not the public id of the order page.
  const { reference } = await (await page.request.get(`/api/orders/${publicId}`)).json();
  const query = encodeURIComponent(`subject:"${reference}"`);
  const response = await page.request.get(`http://localhost:8025/api/v1/search?query=${query}`);
  const { messages_count } = await response.json();
  expect(messages_count).toBe(1);
}

test('A — Mondial Relay: successful payment', async ({ page }) => {
  await addBoucaniersAndChoose(page, 'Mondial Relay');
  await expect(page.getByRole('heading', { name: 'Adresse de facturation' })).toBeVisible();

  await fillAddress(page, 'billing');
  const submit = page.getByRole('button', { name: 'Continuer vers le paiement' });
  await submit.click(); // no relay point yet: blocked, with a message
  await expect(page.getByText('Choisissez un point relais pour continuer.')).toBeVisible();
  await expect(page).toHaveURL(/\/fr\/commande\/adresse$/);

  await page.getByRole('button', { name: 'Rechercher' }).click();
  await page.getByRole('button', { name: 'Choisir ce point relais' }).first().click();
  await expect(page.getByText(/Point relais sélectionné/)).toBeVisible();

  const publicId = await continueToPayment(page);
  expect(await orderStatus(page, publicId)).toBe('pending');

  await page.getByRole('button', { name: 'Simuler un paiement accepté' }).click();
  await expect(page).toHaveURL(/\/fr\/commande\/succes\?order=/);
  await expect(page.getByTestId('order-status-paid')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Commande confirmée !' })).toBeVisible();
  await expect(page.getByText(/Point relais Mondial Relay/)).toBeVisible();
  expect(await orderStatus(page, publicId)).toBe('paid');
  await expectMailpitEmail(page, publicId);

  // The cart is emptied once the order is paid: products at 0, no checkout.
  await page.goto('/fr/panier');
  await expect(page.getByTestId('cart-total')).toContainText('0,00');
  await expect(page.getByRole('button', { name: 'Passer commande' })).toBeDisabled();
});

test('B — Colissimo: declined, insufficient funds, then retry succeeds', async ({ page }) => {
  await addBoucaniersAndChoose(page, 'Colissimo');
  await expect(page.getByRole('heading', { name: 'Adresse de livraison' }).first()).toBeVisible();

  await fillAddress(page, 'delivery');
  await page.getByLabel('Adresse de facturation différente').check();
  await fillAddress(page, 'billing', { city: 'Marseille', postalCode: '13001' });

  const publicId = await continueToPayment(page);

  await page.getByRole('button', { name: 'Simuler une carte refusée' }).click();
  await expect(page.getByTestId('payment-error')).toHaveText(/carte a été refusée/);
  expect(await orderStatus(page, publicId)).toBe('failed');

  await page.getByRole('button', { name: 'Simuler des fonds insuffisants' }).click();
  await expect(page.getByTestId('payment-error')).toHaveText(/Fonds insuffisants/);

  await page.getByRole('button', { name: 'Simuler un paiement accepté' }).click();
  await expect(page.getByTestId('order-status-paid')).toBeVisible();
  await expect(page.getByText(/Livraison à domicile Colissimo/)).toBeVisible();
  await expect(page.getByText(/69001 Lyon/)).toBeVisible();
  expect(await orderStatus(page, publicId)).toBe('paid');
  await expectMailpitEmail(page, publicId);
});

test('Abandon: the order stays pending and the payment can be resumed', async ({ page }) => {
  await addBoucaniersAndChoose(page, 'Colissimo');
  await fillAddress(page, 'delivery');
  const publicId = await continueToPayment(page);

  await page.getByRole('link', { name: 'Abandonner le paiement' }).click();
  await expect(page).toHaveURL(/\/fr\/commande\/annulation\?order=/);
  expect(await orderStatus(page, publicId)).toBe('pending');

  await page.getByRole('link', { name: 'Reprendre le paiement' }).click();
  await expect(page.getByTestId('mock-payment-form')).toBeVisible();
  await page.getByRole('button', { name: 'Simuler un paiement accepté' }).click();
  await expect(page.getByTestId('order-status-paid')).toBeVisible();
});

test('English: the whole purchase stays in English', async ({ page }) => {
  await page.goto('/en/boutique');
  await page.getByRole('button', { name: 'Add the game to cart' }).click();
  await page.goto('/en/panier');
  await page.getByRole('button', { name: METHOD_BUTTONS.Colissimo }).click();
  await page.getByRole('button', { name: 'Proceed to checkout' }).click();
  await expect(page).toHaveURL(/\/en\/commande\/adresse/);

  await fillAddress(page, 'delivery');
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(page).toHaveURL(/\/en\/commande\/paiement\?order=/);
  const publicId = new URL(page.url()).searchParams.get('order')!;

  await page.getByRole('button', { name: 'Simulate a successful payment' }).click();
  await expect(page).toHaveURL(/\/en\/commande\/succes\?order=/);
  await expect(page.getByRole('heading', { name: 'Order confirmed!' })).toBeVisible();
  await expect(page.getByText(/Colissimo home delivery/)).toBeVisible();
  expect(await orderStatus(page, publicId)).toBe('paid');
  await expectMailpitEmail(page, publicId);
});

test('the shipping fee follows the carrier and the free novel', async ({ page }) => {
  await page.goto('/fr/boutique');
  // "Game and novel" puts one of each in the cart (one button per product sheet).
  await page.getByRole('button', { name: 'Ajouter le jeu et la nouvelle au panier' }).first().click();
  await page.goto('/fr/panier');
  // One game and one novel: the novel ships free with the game.
  await expect(page.getByTestId('cart-free-novels')).toContainText('1 nouvelle livrée gratuitement');
  await page.getByRole('button', { name: METHOD_BUTTONS['Mondial Relay'] }).click();
  await expect(page.getByTestId('cart-shipping')).toContainText('7,99');
  await page.getByRole('button', { name: METHOD_BUTTONS.Colissimo }).click();
  await expect(page.getByTestId('cart-shipping')).toContainText('11,09');
  await expect(page.getByTestId('cart-total')).toContainText('90,09');

  // A second novel pays the novel fee: Colissimo 11,09 + 5,79, Mondial Relay 7,99 + 4,15.
  await page.getByRole('button', { name: 'Augmenter la quantité' }).last().click();
  await expect(page.getByTestId('cart-shipping')).toContainText('16,88');
  await expect(page.getByTestId('shipping-fee-mondial_relay')).toContainText('12,14');
});

test('the address page shows an error when the API rejects the order', async ({ page }) => {
  await addBoucaniersAndChoose(page, 'Colissimo');
  await fillAddress(page, 'delivery');
  await page.route('**/api/orders', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"code":"internal_error"}}' })
  );
  await page.getByRole('button', { name: 'Continuer vers le paiement' }).click();
  await expect(page.getByText(/La commande n.a pas pu être créée/)).toBeVisible();
  await expect(page).toHaveURL(/\/fr\/commande\/adresse$/);
});

test('France zone: notice on the shop pages, overseas and foreign addresses blocked on "next"', async ({ page }) => {
  await page.goto('/fr/boutique');
  const notice = page.getByTestId('delivery-zone-notice').first();
  await expect(notice).toContainText('Nous livrons en France métropolitaine et dans l\'Union européenne');
  await expect(notice.getByRole('link', { name: 'contactez-nous' })).toHaveAttribute('href', '/fr/contact');
  // The detail of the areas served and not served is in the CGV (article 8).
  await expect(notice.getByRole('link', { name: 'détail des zones' })).toHaveAttribute('href', '/fr/cgv#livraison');
  // Same size as the CGV line above it (it used to be smaller).
  const fontSize = (locator: Locator) => locator.evaluate((element) => getComputedStyle(element).fontSize);
  expect(await fontSize(notice)).toBe(await fontSize(page.getByText(/En commandant, vous acceptez nos/).first()));

  // In the cart, the delivery lines and their links have one size.
  await page.goto('/fr/panier');
  expect(await fontSize(page.getByTestId('delivery-zone-notice'))).toBe(
    await fontSize(page.getByText('Votre commande est préparée sous 15 jours environ'))
  );
  expect(await fontSize(page.getByTestId('delivery-zone-notice').getByRole('link').first())).toBe(
    await fontSize(page.getByTestId('delivery-zone-notice'))
  );

  await addBoucaniersAndChoose(page, 'Colissimo');
  await expect(page.getByTestId('delivery-zone-notice')).toContainText('France métropolitaine (Corse comprise) et à Monaco');
  const submit = page.getByRole('button', { name: 'Continuer vers le paiement' });

  await fillAddress(page, 'delivery', { postalCode: '97400', city: 'Saint-Denis' });
  await page.locator('#delivery-postalCode').blur();
  await expect(page.getByText('Ce mode de livraison est réservé à la France métropolitaine et à Monaco (outre-mer non desservi).')).toBeVisible();
  await expect(page.getByTestId('delivery-zone-alert')).toHaveCount(0);
  // "Next" is refused: the zone notice is repeated as an alert at the top, with the contact link.
  await submit.click();
  const alert = page.getByTestId('delivery-zone-alert');
  await expect(alert).toBeVisible();
  await expect(alert.getByRole('link', { name: 'contactez-nous' })).toHaveAttribute('href', '/fr/contact');
  // The alert repeats the notice at the same size.
  expect(await fontSize(alert)).toBe(await fontSize(page.getByTestId('delivery-zone-notice')));
  await expect(page).toHaveURL(/\/fr\/commande\/adresse$/);

  // Another country is refused too; Monaco is accepted.
  await page.locator('#delivery-postalCode').fill('1000');
  await page.locator('#delivery-country').selectOption({ label: 'Autre pays…' });
  await expect(alert).toBeVisible();
  await page.locator('#delivery-country').selectOption('MC');
  await page.locator('#delivery-postalCode').fill('98000');
  await expect(alert).toHaveCount(0);

  // Corsica is mainland France for delivery: no error.
  await page.locator('#delivery-country').selectOption('FR');
  await page.locator('#delivery-postalCode').fill('20000');
  await expect(page.getByText('Ce mode de livraison est réservé à la France métropolitaine et à Monaco (outre-mer non desservi).')).toHaveCount(0);
  await continueToPayment(page);
});

test('Colissimo Europe: its own address page, EU countries only, then a paid order', async ({ page }) => {
  await page.goto('/fr/boutique');
  await page.getByRole('button', { name: 'Ajouter le jeu au panier' }).click();
  await page.goto('/fr/panier');
  await page.getByRole('button', { name: METHOD_BUTTONS['Colissimo Europe'] }).click();
  await expect(page.getByTestId('cart-total')).toContainText('92,39'); // 69 € + 23,39 €
  await page.getByRole('button', { name: 'Passer commande' }).click();
  await expect(page).toHaveURL(/\/fr\/commande\/adresse-europe$/);
  await expect(page.getByTestId('delivery-zone-notice')).toContainText('Colissimo Europe livre dans les pays de l\'Union européenne autres que la France');

  const submit = page.getByRole('button', { name: 'Continuer vers le paiement' });
  // Switzerland is not in the European Union: not in the list, so "Other country".
  await expect(page.locator('#delivery-country option', { hasText: 'Suisse' })).toHaveCount(0);
  await expect(page.locator('#delivery-country option', { hasText: 'France' })).toHaveCount(0);
  await fillAddress(page, 'delivery', { postalCode: '8001', city: 'Zurich' });
  await page.locator('#delivery-country').selectOption({ label: 'Autre pays…' });
  await submit.click();
  await expect(page.getByTestId('delivery-zone-alert')).toContainText('Suisse');
  await expect(page).toHaveURL(/\/fr\/commande\/adresse-europe$/);

  // The Canary Islands are in Spain but outside the EU customs territory.
  await page.locator('#delivery-country').selectOption('ES');
  await page.locator('#delivery-postalCode').fill('35001');
  await submit.click();
  await expect(page.getByTestId('delivery-zone-alert')).toBeVisible();

  await page.locator('#delivery-country').selectOption('BE');
  await page.locator('#delivery-postalCode').fill('1000');
  await page.locator('#delivery-city').fill('Bruxelles');
  await expect(page.getByTestId('delivery-zone-alert')).toHaveCount(0);
  const publicId = await continueToPayment(page);
  await expect(page.getByText(/Livraison à domicile Colissimo Europe/)).toBeVisible();
  await expect(page.getByText(/Bruxelles, Belgique/)).toBeVisible();
  await page.getByRole('button', { name: 'Simuler un paiement accepté' }).click();
  await expect(page).toHaveURL(/\/fr\/commande\/succes/);
  expect(await orderStatus(page, publicId)).toBe('paid');
});
