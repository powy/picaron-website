// The back-office screens, read-only: the built admin site, its relay and the
// admin API with the mock login (playwright.config.ts), against real orders in
// the local database. Every order made here carries a unique marker in the
// customer name, so searching for it isolates them from other rows.

import { expect, test, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Pool } from 'pg';

const BACKOFFICE = 'http://127.0.0.1:3103';
const DATABASE_URL = process.env.DATABASE_URL ?? 'postgres://picaron:picaron@localhost:5433/picaron_commandes';

const marker = `Zz${randomBytes(6).toString('hex')}`;
const pool = new Pool({ connectionString: DATABASE_URL });
const createdIds: number[] = [];

interface Seed {
  firstName: string;
  status: string;
  createdAt: string;
  method?: 'mondial_relay' | 'colissimo';
  tracking?: string;
  paymentIntent?: string;
  name?: string;
}

async function seed({
  firstName,
  status,
  createdAt,
  method = 'mondial_relay',
  tracking,
  paymentIntent,
  name,
}: Seed): Promise<number> {
  const relay = method === 'mondial_relay';
  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO commandes (statut, lignes_produits, montant_total, frais_livraison, mode_livraison, email_client, telephone_client,
       adresse_nom, adresse_ligne1, adresse_code_postal, adresse_ville, adresse_pays,
       point_relais_id, point_relais_nom, point_relais_adresse, point_relais_code_postal, point_relais_ville,
       livraison_nom, livraison_ligne1, livraison_code_postal, livraison_ville, livraison_pays,
       numero_suivi, stripe_payment_intent_id, date_creation)
     VALUES ($1, '[{"produit":"boucaniers","quantite":1,"prix_unitaire_centimes":6900}]', 76.99, 7.99, $2,
       'client.e2e@exemple.fr', '0612345678', $3, '10 rue de la Paix', '75002', 'Paris', 'FR',
       $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
     RETURNING id`,
    [
      status,
      method,
      name ?? `${firstName} ${marker}`,
      ...(relay ? ['FR-012345', 'Tabac des Pirates', '3 quai des Brumes', '69001', 'Lyon'] : Array(5).fill(null)),
      ...(relay ? Array(5).fill(null) : [`${firstName} ${marker}`, '8 rue du Port', '13002', 'Marseille', 'FR']),
      tracking ?? null,
      paymentIntent ?? null,
      createdAt,
    ]
  );
  createdIds.push(rows[0].id);
  return rows[0].id;
}

const ids: Record<string, number> = {};
const reference = (id: number) => `PIC-${String(id).padStart(6, '0')}`;

test.beforeAll(async () => {
  ids.newPaid = await seed({ firstName: 'Bruno', status: 'paid', method: 'colissimo', createdAt: '2026-11-20T10:00:00Z' });
  ids.oldPaid = await seed({
    firstName: 'Alice',
    status: 'paid',
    createdAt: '2026-11-01T10:00:00Z',
    paymentIntent: `pi_${marker}`,
  });
  ids.shipped = await seed({
    firstName: 'Chloé',
    status: 'shipped',
    createdAt: '2026-11-10T10:00:00Z',
    tracking: `TRK${marker}`,
  });
  await pool.query(
    `UPDATE commandes SET date_expedition = '2026-11-12T08:00:00Z',
       email_confirmation_envoye_le = '2026-11-10T10:01:00Z', langue = 'en' WHERE id = $1`,
    [ids.shipped]
  );
  await pool.query(
    `INSERT INTO historique_commandes (commande_id, associe_email, action, details, date_creation)
     VALUES ($1, 'marie@picaron.fr', 'shipped', $2, '2026-11-12T08:00:00Z')`,
    [ids.shipped, JSON.stringify({ trackingNumber: `TRK${marker}` })]
  );
});

test.afterAll(async () => {
  await pool.query('DELETE FROM historique_commandes WHERE commande_id = ANY($1::int[])', [createdIds]);
  await pool.query('DELETE FROM commandes WHERE id = ANY($1::int[])', [createdIds]);
  await pool.end();
});

const rows = (page: Page) => page.getByTestId('order-row');
const row = (page: Page, id: number) => rows(page).filter({ hasText: reference(id) });

test('BO-R7, BO-R6: the list opens on the orders to ship, oldest first', async ({ page }) => {
  await page.goto(`${BACKOFFICE}/?q=${marker}`);
  await expect(page.getByRole('heading', { name: 'Commandes' })).toBeVisible();
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).nth(0)).toContainText(reference(ids.oldPaid));
  await expect(rows(page).nth(1)).toContainText(reference(ids.newPaid));
  for (const text of ['01/11/2026', `Alice ${marker}`, '1 × Boucaniers', '76,99', 'Mondial Relay', 'Payée']) {
    await expect(row(page, ids.oldPaid)).toContainText(text);
  }
  await expect(page.getByRole('button', { name: 'À expédier (2)' })).toHaveAttribute('aria-pressed', 'true');
});

test('BO-R10, BO-R8: each status shows its count, and the filters combine', async ({ page }) => {
  await page.goto(`${BACKOFFICE}/?q=${marker}`);
  await expect(page.getByRole('button', { name: 'Expédiées (1)' })).toBeVisible();
  await page.getByRole('button', { name: 'Toutes (3)' }).click();
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).nth(0)).toContainText(reference(ids.newPaid));
  await expect(row(page, ids.shipped)).toContainText(`TRK${marker}`);

  await page.getByLabel('Livraison').selectOption({ label: 'Mondial Relay' });
  await expect(rows(page)).toHaveCount(2);
  await page.getByLabel('Du', { exact: true }).fill('2026-11-05');
  await page.getByLabel('Au', { exact: true }).fill('2026-11-15');
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText(reference(ids.shipped));

  // The filters are in the address: reloading keeps them.
  await page.reload();
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByLabel('Livraison')).toHaveValue('mondial_relay');
});

test('BO-R9: a search from "to ship" finds a shipped order by its tracking number', async ({ page }) => {
  await page.goto(BACKOFFICE);
  await page.getByRole('searchbox').fill(`TRK${marker}`);
  await page.getByRole('button', { name: 'Rechercher' }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText(reference(ids.shipped));

  await page.getByRole('searchbox').fill(`nobody-${marker}`);
  await page.getByRole('searchbox').press('Enter');
  await expect(page.getByText('Aucune commande')).toBeVisible();
});

test('BO-R10: the list is paged, 50 orders per page', async ({ page }) => {
  const batch = `${marker}page`;
  for (let index = 0; index < 51; index++) {
    await seed({
      firstName: 'Page',
      name: `${batch} ${index}`,
      status: 'failed',
      createdAt: new Date(Date.UTC(2026, 9, 1, 0, index)).toISOString(),
    });
  }
  await page.goto(`${BACKOFFICE}/?status=all&q=${batch}`);
  await expect(rows(page)).toHaveCount(50);
  await expect(page.getByText('Page 1 sur 2')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Précédent' })).toBeDisabled();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByText('Page 2 sur 2')).toBeVisible();
});

test('BO-R11, BO-R12: the detail of an order shows everything and links to the payment', async ({ page }) => {
  await page.goto(`${BACKOFFICE}/?q=${marker}`);
  await row(page, ids.oldPaid).getByRole('link', { name: reference(ids.oldPaid) }).click();

  await expect(page.getByRole('heading', { name: reference(ids.oldPaid) })).toBeVisible();
  const detail = page.getByRole('main');
  for (const text of [
    'Payée',
    `Alice ${marker}`,
    '1 × Boucaniers',
    '69,00', // unit price
    '7,99', // shipping fee
    '76,99', // total
    'client.e2e@exemple.fr',
    '0612345678',
    'Français',
    '10 rue de la Paix',
    'Point relais',
    'FR-012345',
    'Tabac des Pirates',
    '3 quai des Brumes',
    '01/11/2026 11:00',
  ]) {
    await expect(detail).toContainText(text);
  }
  await expect(page.getByTestId('confirmation-email')).toContainText('Non envoyé');
  await expect(page.getByRole('link', { name: 'Voir le paiement dans Stripe' })).toHaveAttribute(
    'href',
    `https://dashboard.stripe.com/test/payments/pi_${marker}`
  );
  await expect(detail).toContainText('Aucune action');

  // Back to the list as it was.
  await page.getByRole('link', { name: 'Retour aux commandes' }).click();
  await expect(rows(page)).toHaveCount(2);
});

test('BO-R11: a Colissimo order shows its delivery address', async ({ page }) => {
  await page.goto(`${BACKOFFICE}/commande?id=${ids.newPaid}`);
  const detail = page.getByRole('main');
  await expect(detail).toContainText('Adresse de livraison');
  await expect(detail).toContainText('8 rue du Port');
  await expect(detail).toContainText('Marseille');
});

test('BO-R11, BO-R12: a shipped order shows its dates, and no Stripe link without a payment', async ({ page }) => {
  await page.goto(`${BACKOFFICE}/commande?id=${ids.shipped}`);
  const detail = page.getByRole('main');
  for (const text of ['Expédiée', `TRK${marker}`, '12/11/2026 09:00', 'Anglais']) {
    await expect(detail).toContainText(text);
  }
  await expect(page.getByTestId('confirmation-email')).toContainText('Envoyé le 10/11/2026 11:01');
  await expect(page.getByRole('link', { name: 'Voir le paiement dans Stripe' })).toHaveCount(0);
});

test('BO-R13: the detail shows the history with who did each action', async ({ page }) => {
  await page.goto(`${BACKOFFICE}/commande?id=${ids.shipped}`);
  const history = page.getByTestId('history');
  for (const text of ['Marquée expédiée', 'marie@picaron.fr', '12/11/2026 09:00']) {
    await expect(history).toContainText(text);
  }
});

test('BO-R11: an order that does not exist says so', async ({ page }) => {
  await page.goto(`${BACKOFFICE}/commande?id=2147483647`);
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Commande introuvable');
});

test('BO-R4: the browser only talks to the back-office address', async ({ page }) => {
  const origins = new Set<string>();
  page.on('request', (request) => origins.add(new URL(request.url()).origin));
  await page.goto(`${BACKOFFICE}/commande?id=${ids.shipped}`);
  await expect(page.getByRole('heading', { name: reference(ids.shipped) })).toBeVisible();
  expect([...origins]).toEqual([BACKOFFICE]);
});

test('BO-R4: when the API refuses, the screen says so instead of an empty list', async ({ page }) => {
  await page.route('**/api/orders*', (route) =>
    route.fulfill({ status: 401, json: { error: { code: 'unauthorized', message: 'Unauthorized' } } })
  );
  await page.goto(BACKOFFICE);
  await expect(page.getByRole('main').getByRole('alert')).toContainText('Accès refusé');
  await expect(page.getByText('Aucune commande')).toBeHidden();
});

function filesContaining(dir: string, text: string): string[] {
  return readdirSync(dir, { recursive: true })
    .map((file) => join(dir, String(file)))
    .filter((file) => statSync(file).isFile() && readFileSync(file).includes(text));
}

test('BO-R1: the public build holds no back-office file', async ({ request }) => {
  // The title of the back-office, and the address of its API.
  const root = join(__dirname, '..');
  const publicBuild = join(root, 'out');
  expect(filesContaining(join(root, 'admin', 'out'), 'Back-office Picaron')).not.toEqual([]);
  expect(filesContaining(publicBuild, 'Back-office Picaron')).toEqual([]);
  expect(filesContaining(publicBuild, '/api/orders?status=')).toEqual([]);
  expect(filesContaining(publicBuild, 'Retour aux commandes')).toEqual([]);
  expect((await request.get('/commande?id=1')).status()).toBe(404);
});
