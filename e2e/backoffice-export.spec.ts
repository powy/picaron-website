// The CSV export from the back-office screens, through the relay and the admin
// API, against real orders in the local database. Every order made here carries a
// unique marker in the customer name, so searching for it isolates them.

import { expect, test, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Pool } from 'pg';

const BACKOFFICE = 'http://127.0.0.1:3103';
const DATABASE_URL = process.env.DATABASE_URL ?? 'postgres://picaron:picaron@localhost:5433/picaron_commandes';

const marker = `Zz${randomBytes(6).toString('hex')}`;
const pool = new Pool({ connectionString: DATABASE_URL });
const createdIds: number[] = [];

async function seed(name: string, status: string, createdAt: string): Promise<number> {
  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO commandes (statut, lignes_produits, montant_total, frais_livraison, mode_livraison, email_client,
       adresse_nom, adresse_ligne1, adresse_code_postal, adresse_ville, adresse_pays,
       point_relais_id, point_relais_nom, point_relais_adresse, point_relais_code_postal, point_relais_ville,
       date_creation)
     VALUES ($1, '[{"produit":"boucaniers","quantite":1,"prix_unitaire_centimes":6900}]', 76.99, 7.99, 'mondial_relay',
       'client.e2e@exemple.fr', $2, '10 rue de la Paix', '75002', 'Paris', 'FR',
       'FR-012345', 'Tabac des Pirates', '3 quai des Brumes', '69001', 'Lyon', $3)
     RETURNING id`,
    [status, name, createdAt]
  );
  createdIds.push(rows[0].id);
  return rows[0].id;
}

const ids: Record<string, number> = {};
const reference = (id: number) => `PIC-${String(id).padStart(6, '0')}`;

test.beforeAll(async () => {
  ids.paid = await seed(`=Alice ${marker}`, 'paid', '2026-11-01T10:00:00Z');
  ids.cancelled = await seed(`Bruno ${marker}`, 'cancelled', '2026-11-02T10:00:00Z');
});

test.afterAll(async () => {
  await pool.query('DELETE FROM commandes WHERE id = ANY($1::int[])', [createdIds]);
  await pool.end();
});

const button = (page: Page) => page.getByRole('button', { name: 'Exporter en CSV' });

async function download(page: Page) {
  const [file] = await Promise.all([page.waitForEvent('download'), button(page).click()]);
  return { name: file.suggestedFilename(), bytes: readFileSync(await file.path()) };
}

test('BO-R21: the button downloads the orders of the current filters and search', async ({ page }) => {
  await page.goto(`${BACKOFFICE}/?q=${marker}`);
  await expect(page.getByTestId('order-row')).toHaveCount(1);

  const toShip = await download(page);
  expect(toShip.name).toMatch(/^commandes-\d{4}-\d{2}-\d{2}\.csv$/);
  // The byte order mark, as bytes: without it Excel misreads the accents.
  expect([...toShip.bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const lines = toShip.bytes.toString('utf8').split('\r\n');
  expect(lines).toHaveLength(3);
  expect(lines[0]).toContain('N° de commande;Date;Statut;');
  expect(lines[1]).toBe(
    `${reference(ids.paid)};01/11/2026 11:00;Payée;'=Alice ${marker};client.e2e@exemple.fr;` +
      '1 × Boucaniers;76,99;7,99;Mondial Relay;;'
  );

  await page.getByRole('button', { name: 'Toutes (2)' }).click();
  await expect(page.getByTestId('order-row')).toHaveCount(2);
  const all = (await download(page)).bytes.toString('utf8');
  expect(all).toContain(reference(ids.paid));
  expect(all).toContain(reference(ids.cancelled));

  await page.getByLabel('Du', { exact: true }).fill('2026-11-02');
  await expect(page.getByTestId('order-row')).toHaveCount(1);
  const since = (await download(page)).bytes.toString('utf8');
  expect(since).toContain(reference(ids.cancelled));
  expect(since).not.toContain(reference(ids.paid));
});

test('BO-R21: when the export fails, the screen says so and the button works again', async ({ page }) => {
  await page.route('**/api/orders/export*', (route) =>
    route.fulfill({ status: 500, json: { error: { code: 'internal_error', message: 'Internal error' } } })
  );
  await page.goto(`${BACKOFFICE}/?q=${marker}`);
  await button(page).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText("L'export a échoué");
  await expect(button(page)).toBeEnabled();

  await page.unroute('**/api/orders/export*');
  await download(page);
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
});
