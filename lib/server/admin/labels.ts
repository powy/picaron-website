// The Mondial Relay label (BO-R22 to BO-R24).
//
// BO-R23: the order's row is locked while the carrier is called, so that two
// simultaneous requests make one shipment: the second waits, then finds the
// label and returns it. The lock is held for at most the carrier's timeout.

import type { AdminLabelFile } from '../../admin/order';
import { labelFileName } from '../../admin/view';
import { formatOrderReference } from '../../checkout/order';
import { withTransaction, type Db, type Queryable } from '../db';
import type { LabelCarrier } from './label-carrier';
import { withTimeout } from './with-timeout';

export type LabelResult = 'done' | 'order_not_found' | 'label_not_available' | 'label_failed';

export interface LabelDeps {
  pool: Db;
  carrier: LabelCarrier;
  partnerEmail: string;
}

// Under the function's own timeout (infra/terraform/admin.tf), and short enough
// that a hanging carrier does not keep an order locked for long.
const CARRIER_TIMEOUT_MS = 20_000;

interface LabelOrderRow {
  statut: string;
  mode_livraison: string;
  langue: string;
  numero_expedition: string | null;
  adresse_nom: string;
  email_client: string;
  telephone_client: string | null;
  point_relais_id: string | null;
  point_relais_nom: string | null;
  point_relais_adresse: string | null;
  point_relais_code_postal: string | null;
  point_relais_ville: string | null;
}

/**
 * Creates the order's label, or finds the one it has (BO-R23: whatever its
 * status by then, and whatever the weight asked this time). 'done' means the
 * order has a label, new or not.
 */
export async function createLabel(deps: LabelDeps, orderId: number, weightGrams: number): Promise<LabelResult> {
  return withTransaction(deps.pool, async (client) => {
    const found = await client.query<LabelOrderRow>(
      `SELECT statut, mode_livraison, langue, numero_expedition, adresse_nom, email_client, telephone_client,
              point_relais_id, point_relais_nom, point_relais_adresse, point_relais_code_postal, point_relais_ville
       FROM commandes WHERE id = $1 FOR UPDATE`,
      [orderId]
    );
    const order = found.rows[0];
    if (!order) return 'order_not_found';
    if (order.numero_expedition) return 'done';
    if (order.statut !== 'paid' || order.mode_livraison !== 'mondial_relay' || !order.point_relais_id) {
      return 'label_not_available';
    }

    let created;
    try {
      created = await withTimeout(
        deps.carrier.createLabel({
          reference: formatOrderReference(orderId),
          weightGrams,
          language: order.langue,
          recipient: { name: order.adresse_nom, email: order.email_client, phone: order.telephone_client },
          relay: {
            id: order.point_relais_id,
            name: order.point_relais_nom ?? '',
            address: order.point_relais_adresse ?? '',
            postalCode: order.point_relais_code_postal ?? '',
            city: order.point_relais_ville ?? '',
          },
        }),
        CARRIER_TIMEOUT_MS,
        'The carrier'
      );
    } catch (caught) {
      // Never the message: a carrier's answer may quote the customer's address.
      const { name, code } = (caught ?? {}) as { name?: string; code?: string };
      console.error(`[admin] order ${orderId}: the carrier made no label: ${name ?? 'unknown'} ${code ?? ''}`);
      return 'label_failed';
    }

    try {
      await store(client, orderId, weightGrams, created, deps.carrier.carrier, deps.partnerEmail);
    } catch (caught) {
      // The shipment exists at the carrier but not here: the number is what is needed to cancel it by hand.
      console.error(`[admin] order ${orderId}: shipment ${created.shipmentNumber} was created but not stored`);
      throw caught;
    }
    return 'done';
  });
}

async function store(
  db: Queryable,
  orderId: number,
  weightGrams: number,
  created: { shipmentNumber: string; pdf: Buffer },
  carrier: string,
  partnerEmail: string
) {
  // The number is also the tracking number (BO-R22); the order stays paid (BO-R25).
  await db.query(
    `UPDATE commandes SET transporteur = $2, numero_expedition = $3, numero_suivi = $3, poids_grammes = $4,
       etiquette = $5, etiquette_creee_le = now(), date_mise_a_jour = now()
     WHERE id = $1`,
    [orderId, carrier, created.shipmentNumber, weightGrams, created.pdf]
  );
  await db.query(
    `INSERT INTO historique_commandes (commande_id, associe_email, action, details) VALUES ($1, $2, 'label_created', $3)`,
    [orderId, partnerEmail, JSON.stringify({ shipmentNumber: created.shipmentNumber, weightGrams })]
  );
}

/** BO-R24: the stored label, without any call to the carrier. null when the order has none. */
export async function getLabelFile(db: Queryable, orderId: number): Promise<AdminLabelFile | null> {
  const result = await db.query<{ etiquette: Buffer }>(
    'SELECT etiquette FROM commandes WHERE id = $1 AND etiquette IS NOT NULL',
    [orderId]
  );
  const file = result.rows[0]?.etiquette;
  if (!file) return null;
  return {
    fileName: labelFileName(formatOrderReference(orderId)),
    contentType: 'application/pdf',
    base64: file.toString('base64'),
  };
}
