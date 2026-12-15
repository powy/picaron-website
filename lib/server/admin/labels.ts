// The Mondial Relay label (BO-R22 to BO-R24), in two steps (BO-D39): the
// shipment is made and committed first, then its file is fetched and stored.
// A file that could not be fetched is asked for again, never a new shipment.
//
// BO-R23: the order's row is locked while the carrier makes the shipment, so that
// two simultaneous requests make one: the second waits, then finds it. The lock
// is held for at most the carrier's time limit; a request waiting for it gives
// up after 5 seconds. The file is fetched without the lock: asking twice for the
// same file does no harm.

import type { PoolClient } from 'pg';
import type { AdminLabelFile } from '../../admin/order';
import { labelFileName } from '../../admin/view';
import { formatOrderReference } from '../../checkout/order';
import { withTransaction, type Db, type Queryable } from '../db';
import type { CreatedShipment, LabelCarrier } from './label-carrier';
import { withTimeout } from './with-timeout';

export type LabelResult = 'done' | 'order_not_found' | 'label_not_available' | 'label_failed' | 'label_not_fetched';

export interface LabelDeps {
  pool: Db;
  carrier: LabelCarrier;
  partnerEmail: string;
}

// The backstop for a carrier that does not heed its signal (deadlineMs, shorter),
// applied to the creation and again to the download. A carrier that does heed it
// stays under the function's own timeout (infra/terraform/admin.tf).
const CARRIER_TIMEOUT_MS = 20_000;
const LOCK_TIMEOUT_SQL = "SET LOCAL lock_timeout = '5s'";
const LOCK_NOT_AVAILABLE = '55P03';

interface LabelOrderRow {
  statut: string;
  mode_livraison: string;
  langue: string;
  numero_expedition: string | null;
  etiquette_url: string | null;
  file_stored: boolean;
  adresse_nom: string;
  adresse_ligne1: string;
  adresse_code_postal: string;
  adresse_ville: string;
  adresse_pays: string;
  email_client: string;
  telephone_client: string | null;
  point_relais_id: string | null;
  point_relais_nom: string | null;
  point_relais_adresse: string | null;
  point_relais_code_postal: string | null;
  point_relais_ville: string | null;
}

/** A shipment the order holds, whose file is still to fetch. */
interface PendingShipment extends CreatedShipment {
  /** The time limit of this request's carrier calls. */
  signal: AbortSignal;
}

/**
 * Creates the order's label, or finds the one it has (BO-R23: whatever its
 * status by then, and whatever the weight asked this time). 'done' means the
 * order has a label file, new or not. 'label_not_fetched': the order holds the
 * shipment but not its file; asking again fetches it. 'label_failed': the carrier
 * made no shipment, or another request for this order was still running; nothing
 * was stored. Throws when storing fails: the shipment's number is logged if the
 * shipment itself could not be stored.
 */
export async function createLabel(deps: LabelDeps, orderId: number, weightGrams: number): Promise<LabelResult> {
  const held = await holdShipment(deps, orderId, weightGrams);
  return typeof held === 'string' ? held : completeLabel(deps, orderId, held);
}

/** The committed shipment of the order, made now if it has none; or why there is nothing left to do. */
async function holdShipment(deps: LabelDeps, orderId: number, weightGrams: number): Promise<LabelResult | PendingShipment> {
  // Set once the carrier has made a shipment, to say so if what follows fails (the commit included).
  let shipmentNumber: string | null = null;
  try {
    return await withTransaction(deps.pool, async (client) => {
      // Waiting for another request's carrier call must not outlast the function.
      await client.query(LOCK_TIMEOUT_SQL);
      return holdShipmentLocked(deps, client, orderId, weightGrams, (number) => (shipmentNumber = number));
    });
  } catch (caught) {
    if ((caught as { code?: string } | null)?.code === LOCK_NOT_AVAILABLE) {
      console.error(`[admin] order ${orderId}: another label request is still running`);
      return 'label_failed';
    }
    // The shipment exists at the carrier but not here: the number is what is needed to cancel it by hand.
    if (shipmentNumber) console.error(`[admin] order ${orderId}: shipment ${shipmentNumber} was created but not stored`);
    throw caught;
  }
}

async function holdShipmentLocked(
  deps: LabelDeps,
  client: PoolClient,
  orderId: number,
  weightGrams: number,
  onShipment: (shipmentNumber: string) => void
): Promise<LabelResult | PendingShipment> {
  const found = await client.query<LabelOrderRow>(
    `SELECT statut, mode_livraison, langue, numero_expedition, etiquette_url, etiquette IS NOT NULL AS file_stored,
            adresse_nom, adresse_ligne1, adresse_code_postal, adresse_ville, adresse_pays, email_client,
            telephone_client, point_relais_id, point_relais_nom, point_relais_adresse, point_relais_code_postal,
            point_relais_ville
     FROM commandes WHERE id = $1 FOR UPDATE`,
    [orderId]
  );
  const order = found.rows[0];
  if (!order) return 'order_not_found';
  if (order.numero_expedition) {
    if (order.file_stored) return 'done';
    return {
      shipmentNumber: order.numero_expedition,
      labelReference: order.etiquette_url ?? '',
      signal: AbortSignal.timeout(deps.carrier.deadlineMs),
    };
  }
  if (order.statut !== 'paid' || order.mode_livraison !== 'mondial_relay' || !order.point_relais_id) {
    return 'label_not_available';
  }

  const signal = AbortSignal.timeout(deps.carrier.deadlineMs);
  const pending = deps.carrier.createShipment(
    {
      reference: formatOrderReference(orderId),
      weightGrams,
      language: order.langue,
      recipient: {
        name: order.adresse_nom,
        email: order.email_client,
        phone: order.telephone_client,
        address: {
          line: order.adresse_ligne1,
          postalCode: order.adresse_code_postal,
          city: order.adresse_ville,
          country: order.adresse_pays,
        },
      },
      relay: {
        id: order.point_relais_id,
        name: order.point_relais_nom ?? '',
        address: order.point_relais_adresse ?? '',
        postalCode: order.point_relais_code_postal ?? '',
        city: order.point_relais_ville ?? '',
      },
    },
    signal
  );
  let created: CreatedShipment;
  try {
    created = await withTimeout(pending, CARRIER_TIMEOUT_MS, 'The carrier');
  } catch (caught) {
    // Giving up does not stop the carrier: a shipment may still be made, and a retry would make a second.
    pending.then(
      (late) => console.error(`[admin] order ${orderId}: shipment ${late.shipmentNumber} was created after the wait ended`),
      () => {}
    );
    console.error(`[admin] order ${orderId}: the carrier made no label: ${describeFailure(caught)}`);
    return 'label_failed';
  }

  onShipment(created.shipmentNumber);
  await storeShipment(client, orderId, weightGrams, created, deps.carrier.carrier, deps.partnerEmail);
  return { ...created, signal };
}

/** Never the message: a carrier's answer may quote the customer's address. */
function describeFailure(caught: unknown): string {
  const { name, code, kind } = (caught ?? {}) as { name?: string; code?: string; kind?: string };
  return `${name ?? 'unknown'} ${kind ?? ''} ${code ?? ''}`;
}

async function storeShipment(
  db: Queryable,
  orderId: number,
  weightGrams: number,
  shipment: CreatedShipment,
  carrier: string,
  partnerEmail: string
) {
  // The number is also the tracking number (BO-R22); the order stays paid (BO-R25).
  await db.query(
    `UPDATE commandes SET transporteur = $2, numero_expedition = $3, numero_suivi = $3, poids_grammes = $4,
       etiquette_url = $5, etiquette_creee_le = now(), date_mise_a_jour = now()
     WHERE id = $1`,
    [orderId, carrier, shipment.shipmentNumber, weightGrams, shipment.labelReference]
  );
  await db.query(
    `INSERT INTO historique_commandes (commande_id, associe_email, action, details) VALUES ($1, $2, 'label_created', $3)`,
    [orderId, partnerEmail, JSON.stringify({ shipmentNumber: shipment.shipmentNumber, weightGrams })]
  );
}

/** BO-D39: a failed download is tried once more, unless the time limit has run out. */
async function fetchWithOneRetry(carrier: LabelCarrier, orderId: number, shipment: PendingShipment): Promise<Buffer> {
  try {
    return await carrier.fetchLabel(shipment.labelReference, shipment.signal);
  } catch (caught) {
    if (shipment.signal.aborted) throw caught;
    console.error(`[admin] order ${orderId}: label download failed, trying once more: ${describeFailure(caught)}`);
    return carrier.fetchLabel(shipment.labelReference, shipment.signal);
  }
}

/** Fetches the file of the order's shipment and stores it: 'done', or 'label_not_fetched' and nothing changes. */
async function completeLabel(deps: LabelDeps, orderId: number, shipment: PendingShipment): Promise<LabelResult> {
  let pdf: Buffer;
  try {
    pdf = await withTimeout(fetchWithOneRetry(deps.carrier, orderId, shipment), CARRIER_TIMEOUT_MS, 'The carrier');
  } catch (caught) {
    console.error(
      `[admin] order ${orderId}: shipment ${shipment.shipmentNumber} is stored but its label could not be fetched (${describeFailure(caught)}): ask for the label again`
    );
    return 'label_not_fetched';
  }
  // Another request may have stored it meanwhile. The address has served: it is not kept.
  await deps.pool.query(
    `UPDATE commandes SET etiquette = $2, etiquette_url = NULL, date_mise_a_jour = now()
     WHERE id = $1 AND etiquette IS NULL`,
    [orderId, pdf]
  );
  return 'done';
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
