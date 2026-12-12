// The actions of the back-office, from the screens to the database
// (playwright.config.ts). Every order made here carries a unique marker.

import { expect, test } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Pool } from 'pg';
import { createFakeLabelCarrier } from '../lib/server/admin/fake-label-carrier';

const BACKOFFICE = 'http://127.0.0.1:3103';
const DATABASE_URL = process.env.DATABASE_URL ?? 'postgres://picaron:picaron@localhost:5433/picaron_commandes';
const PARTNER = 'associe@picaron.test';

const marker = `Zz${randomBytes(6).toString('hex')}`;
const pool = new Pool({ connectionString: DATABASE_URL });
const createdIds: number[] = [];

async function seed(status: string, { tracking = null as string | null, paymentIntent = null as string | null } = {}) {
  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO commandes (statut, lignes_produits, montant_total, frais_livraison, email_client, adresse_nom,
       adresse_ligne1, adresse_code_postal, adresse_ville, point_relais_id, point_relais_nom, point_relais_adresse,
       point_relais_code_postal, point_relais_ville, numero_suivi, stripe_payment_intent_id)
     VALUES ($1, '[{"produit":"boucaniers","quantite":1,"prix_unitaire_centimes":6900}]', 76.99, 7.99,
       'actions.e2e@exemple.fr', $2, '10 rue de la Paix', '75002', 'Paris', 'FR-012345', 'Tabac des Pirates',
       '3 quai des Brumes', '69001', 'Lyon', $3, $4)
     RETURNING id`,
    [status, `Client ${marker}`, tracking, paymentIntent]
  );
  createdIds.push(rows[0].id);
  return rows[0].id;
}

test.afterAll(async () => {
  await pool.query('DELETE FROM historique_commandes WHERE commande_id = ANY($1::int[])', [createdIds]);
  await pool.query('DELETE FROM commandes WHERE id = ANY($1::int[])', [createdIds]);
  await pool.end();
});

test('BO-R14, BO-R16, BO-R17, BO-R20: mark an order shipped, correct its number, and read its history', async ({ page }) => {
  const id = await seed('paid');
  await page.goto(`${BACKOFFICE}/commande?id=${id}`);
  await page.getByLabel('Numéro de suivi', { exact: true }).fill('12345678');
  await page.getByRole('button', { name: 'Marquer expédiée' }).click();

  const history = page.getByTestId('history');
  await expect(history).toContainText('Marquée expédiée');
  await expect(history).toContainText(PARTNER);
  await expect(history).toContainText('12345678');
  await expect(page.getByTestId('shipping-email')).toContainText('Envoyé le');
  await expect(page.getByRole('button', { name: 'Marquer expédiée' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Annuler la commande' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: "Renvoyer l'e-mail d'expédition" })).toHaveCount(0);

  await page.getByLabel('Nouveau numéro de suivi').fill('87654321');
  await page.getByRole('button', { name: 'Corriger le numéro' }).click();
  await expect(history).toContainText('Numéro de suivi corrigé');
  await expect(history).toContainText('87654321');
  await expect(history.getByRole('listitem')).toHaveCount(2);
});

test('BO-R15: cancelling asks for a confirmation and says the refund is done in Stripe', async ({ page }) => {
  const id = await seed('paid', { paymentIntent: `pi_${marker}` });
  await page.goto(`${BACKOFFICE}/commande?id=${id}`);
  await page.getByRole('button', { name: 'Annuler la commande' }).click();
  await expect(page.getByText('Le remboursement se fait dans Stripe')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Rembourser dans Stripe' })).toHaveAttribute(
    'href',
    `https://dashboard.stripe.com/test/payments/pi_${marker}`
  );

  // Changing one's mind changes nothing.
  await page.getByRole('button', { name: 'Ne pas annuler' }).click();
  await expect(page.getByTestId('history')).toContainText('Aucune action');

  await page.getByRole('button', { name: 'Annuler la commande' }).click();
  await page.getByRole('button', { name: "Confirmer l'annulation" }).click();
  await expect(page.getByTestId('history')).toContainText('Annulée par');
  await expect(page.getByRole('link', { name: 'Rembourser dans Stripe' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Marquer expédiée' })).toHaveCount(0);
});

test('BO-R20: a shipped order whose email did not go out says so and sends it again', async ({ page }) => {
  const id = await seed('shipped', { tracking: '12345678' });
  await page.goto(`${BACKOFFICE}/commande?id=${id}`);
  await expect(page.getByText("L'e-mail d'expédition n'est pas parti")).toBeVisible();
  await page.getByRole('button', { name: "Renvoyer l'e-mail d'expédition" }).click();
  await expect(page.getByTestId('shipping-email')).toContainText('Envoyé le');
  await expect(page.getByTestId('history')).toContainText("E-mail d'expédition renvoyé");
});

test('BO-R18: when the order changed meanwhile, the screen says so and reloads it', async ({ page }) => {
  const id = await seed('paid');
  await page.goto(`${BACKOFFICE}/commande?id=${id}`);
  await page.getByLabel('Numéro de suivi', { exact: true }).fill('12345678');
  // Another partner cancels it in the meantime.
  await pool.query("UPDATE commandes SET statut = 'cancelled' WHERE id = $1", [id]);
  await page.getByRole('button', { name: 'Marquer expédiée' }).click();

  await expect(page.getByRole('main').getByRole('alert')).toContainText('La commande a changé');
  await expect(page.getByRole('button', { name: 'Marquer expédiée' })).toHaveCount(0);
  await expect(page.getByRole('main')).toContainText('Annulée');
});

test('BO-R22, BO-R24, BO-R25: create a label, ship with its number, download the label again', async ({ page }) => {
  const id = await seed('paid');
  await page.goto(`${BACKOFFICE}/commande?id=${id}`);
  await page.getByLabel('Poids du colis (en grammes)').fill('1250');
  await page.getByRole('button', { name: "Créer l'étiquette" }).click();

  const label = page.getByTestId('label');
  await expect(label).toContainText(/1\s?250 g/);
  await expect(label).toContainText(/FAKE\d{8}/);
  await expect(page.getByTestId('history')).toContainText('Étiquette créée');
  // The label does not ship the order; its number is ready in the shipping form.
  await expect(page.getByRole('button', { name: "Créer l'étiquette" })).toHaveCount(0);
  await expect(page.getByLabel('Numéro de suivi', { exact: true })).toHaveValue(/^FAKE\d{8}$/);
  await expect(page.getByRole('main')).toContainText('Payée');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: "Télécharger l'étiquette" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(`etiquette-PIC-${String(id).padStart(6, '0')}.pdf`);
  expect(readFileSync((await file.path())!).subarray(0, 5).toString()).toBe('%PDF-');

  await page.getByRole('button', { name: 'Marquer expédiée' }).click();
  await expect(page.getByTestId('history')).toContainText('Marquée expédiée');
  // Still there once shipped.
  await expect(page.getByRole('button', { name: "Télécharger l'étiquette" })).toBeVisible();
});

test('BO-R23, BO-R24: an order holding a shipment without its file offers to fetch the label again', async ({ page }) => {
  const id = await seed('paid');
  // What a download that failed leaves behind: the fake carrier's shipment, without its file.
  const { shipmentNumber, labelReference } = await createFakeLabelCarrier().createShipment(
    {
      reference: `PIC-${String(id).padStart(6, '0')}`,
      weightGrams: 900,
      language: 'fr',
      recipient: {
        name: `Client ${marker}`,
        email: 'actions.e2e@exemple.fr',
        phone: null,
        address: { line: '10 rue de la Paix', postalCode: '75002', city: 'Paris', country: 'FR' },
      },
      relay: { id: 'FR-012345', name: 'Tabac des Pirates', address: '3 quai des Brumes', postalCode: '69001', city: 'Lyon' },
    },
    new AbortController().signal
  );
  await pool.query(
    `UPDATE commandes SET transporteur = 'mondial_relay', numero_expedition = $2, numero_suivi = $2,
       poids_grammes = 900, etiquette_creee_le = now(), etiquette_url = $3 WHERE id = $1`,
    [id, shipmentNumber, labelReference]
  );
  await page.goto(`${BACKOFFICE}/commande?id=${id}`);
  await expect(page.getByRole('button', { name: "Créer l'étiquette" })).toHaveCount(0);
  await expect(page.getByRole('button', { name: "Télécharger l'étiquette" })).toHaveCount(0);
  await page.getByRole('button', { name: "Récupérer l'étiquette" }).click();
  await expect(page.getByRole('button', { name: "Télécharger l'étiquette" })).toBeVisible();
  await expect(page.getByTestId('label')).toContainText(shipmentNumber);
});

test('BO-R22: a weight that is not whole grams cannot be sent', async ({ page }) => {
  const id = await seed('paid');
  await page.goto(`${BACKOFFICE}/commande?id=${id}`);
  await page.getByLabel('Poids du colis (en grammes)').fill('1,5');
  await expect(page.getByRole('button', { name: "Créer l'étiquette" })).toBeDisabled();
  await page.getByLabel('Poids du colis (en grammes)').fill('1500');
  await expect(page.getByRole('button', { name: "Créer l'étiquette" })).toBeEnabled();
});
