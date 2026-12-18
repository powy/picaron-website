// What the back-office reads from the database.

import type {
  AdminHistoryEntry,
  AdminOrderDetail,
  AdminOrderLabel,
  AdminOrderList,
  AdminOrderListItem,
} from '../../admin/order';
import { formatOrderReference, isHomeDelivery, type OrderStatus } from '../../checkout/order';
import type { AppEnv } from '../config';
import type { Queryable } from '../db';
import { shippingCents, totalCents, type OrderRow } from '../orders/get-order';
import { ADMIN_ORDER_COLUMN_LIST } from './columns';
import type { ExportedOrder } from './export-csv';
import type { OrderListQuery } from './list-query';
import { parseOrderId } from './order-id';

export const PAGE_SIZE = 50;

/** The columns the back-office reads on top of the shop's. */
interface AdminOrderRow extends OrderRow {
  adresse_ligne1: string;
  adresse_ligne2: string | null;
  adresse_code_postal: string;
  adresse_ville: string;
  adresse_pays: string;
  livraison_pays: string | null;
  livraison_email: string | null;
  livraison_telephone: string | null;
  numero_suivi: string | null;
  date_expedition: Date | null;
  email_expedition_envoye_le: Date | null;
  transporteur: string | null;
  numero_expedition: string | null;
  poids_grammes: number | null;
  etiquette_creee_le: Date | null;
  date_creation: Date;
  date_mise_a_jour: Date;
}

/** The detail also reads whether the label file is there. */
interface AdminOrderDetailRow extends AdminOrderRow {
  file_stored: boolean;
}

const ORDER_NUMBER = /^(?:PIC-?)?0*([1-9]\d*)$/i;

/** % and _ typed by a partner are text, not wildcards. */
const containing = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

/** WHERE clause of every filter but the status, which the counts must ignore. */
function filtersExceptStatus(query: OrderListQuery): { where: string; values: unknown[] } {
  const conditions = ['TRUE'];
  const values: unknown[] = [];
  const parameter = (value: unknown) => `$${values.push(value)}`;

  if (query.shippingMethod) conditions.push(`mode_livraison = ${parameter(query.shippingMethod)}`);
  // The partners think in French days, the database stores instants.
  if (query.from) {
    conditions.push(`date_creation >= (${parameter(query.from)}::date)::timestamp AT TIME ZONE 'Europe/Paris'`);
  }
  if (query.to) {
    conditions.push(`date_creation < (${parameter(query.to)}::date + 1)::timestamp AT TIME ZONE 'Europe/Paris'`);
  }
  if (query.search) {
    const pattern = parameter(containing(query.search));
    const matches = [`adresse_nom ILIKE ${pattern}`, `email_client ILIKE ${pattern}`, `numero_suivi ILIKE ${pattern}`];
    const id = parseOrderId(ORDER_NUMBER.exec(query.search)?.[1] ?? '');
    if (id) matches.push(`id = ${parameter(id)}`);
    conditions.push(`(${matches.join(' OR ')})`);
  }
  return { where: conditions.join(' AND '), values };
}

/** The status a filter keeps, null for all of them. */
function statusOf(filter: OrderListQuery['status']): OrderStatus | null {
  if (filter === 'all') return null;
  return filter === 'to_ship' ? 'paid' : filter;
}

/** Every order the filters keep, in the list's order. */
function selectOrders(query: OrderListQuery): { sql: string; values: unknown[] } {
  const { where, values } = filtersExceptStatus(query);
  const status = statusOf(query.status);
  const allValues = [...values, ...(status ? [status] : [])];
  const statusCondition = status ? ` AND statut = $${allValues.length}` : '';
  // BO-R7, BO-R10: "to ship" is a queue (oldest first), the rest a journal.
  const direction = query.status === 'to_ship' ? 'ASC' : 'DESC';
  return {
    sql: `SELECT ${ADMIN_ORDER_COLUMN_LIST} FROM commandes WHERE ${where}${statusCondition}
     ORDER BY date_creation ${direction}, id ${direction}`,
    values: allValues,
  };
}

function toListItem(row: AdminOrderRow): AdminOrderListItem {
  return {
    id: row.id,
    reference: formatOrderReference(row.id),
    createdAt: row.date_creation.toISOString(),
    customerName: row.adresse_nom,
    items: row.lignes_produits.map((line) => ({ productId: line.produit, quantity: line.quantite })),
    totalCents: totalCents(row),
    shippingMethod: row.mode_livraison,
    status: row.statut,
    trackingNumber: row.numero_suivi,
  };
}

export async function listOrders(db: Queryable, query: OrderListQuery): Promise<AdminOrderList> {
  const { where, values } = filtersExceptStatus(query);
  const grouped = await db.query<{ statut: OrderStatus; count: number }>(
    `SELECT statut, count(*)::int AS count FROM commandes WHERE ${where} GROUP BY statut`,
    values
  );
  const counts: Record<OrderStatus, number> = { pending: 0, paid: 0, failed: 0, shipped: 0, cancelled: 0 };
  for (const row of grouped.rows) counts[row.statut] = row.count;

  const status = statusOf(query.status);
  const total = status ? counts[status] : Object.values(counts).reduce((sum, count) => sum + count, 0);

  const selected = selectOrders(query);
  const page = await db.query<AdminOrderRow>(
    `${selected.sql}
     LIMIT ${PAGE_SIZE} OFFSET $${selected.values.length + 1}`,
    [...selected.values, (query.page - 1) * PAGE_SIZE]
  );

  return { orders: page.rows.map(toListItem), page: query.page, pageSize: PAGE_SIZE, total, counts };
}

function toExportedOrder(row: AdminOrderRow): ExportedOrder {
  return {
    ...toListItem(row),
    customerEmail: row.email_client,
    shippingCents: shippingCents(row),
    shippedAt: row.date_expedition?.toISOString() ?? null,
  };
}

/** BO-R21: every order the filters keep, in the list's order; query.page is ignored. */
export async function listOrdersToExport(db: Queryable, query: OrderListQuery): Promise<ExportedOrder[]> {
  const { sql, values } = selectOrders(query);
  const result = await db.query<AdminOrderRow>(sql, values);
  return result.rows.map(toExportedOrder);
}

/** BO-R12. A mock payment (mock_pi_...) does not exist in Stripe. */
function dashboardUrl(paymentIntentId: string, appEnv: AppEnv): string | null {
  if (!paymentIntentId.startsWith('pi_')) return null;
  const mode = appEnv === 'production' ? '' : 'test/';
  return `https://dashboard.stripe.com/${mode}payments/${encodeURIComponent(paymentIntentId)}`;
}

function toLabel(row: AdminOrderDetailRow): AdminOrderLabel | null {
  if (row.transporteur !== 'mondial_relay' || !row.numero_expedition || !row.poids_grammes || !row.etiquette_creee_le) {
    return null;
  }
  return {
    carrier: row.transporteur,
    shipmentNumber: row.numero_expedition,
    weightGrams: row.poids_grammes,
    createdAt: row.etiquette_creee_le.toISOString(),
    fileStored: row.file_stored,
  };
}

function toDetail(
  row: AdminOrderDetailRow,
  history: AdminHistoryEntry[],
  appEnv: AppEnv,
  labelsEnabled: boolean
): AdminOrderDetail {
  return {
    id: row.id,
    reference: formatOrderReference(row.id),
    status: row.statut,
    language: row.langue,
    createdAt: row.date_creation.toISOString(),
    updatedAt: row.date_mise_a_jour.toISOString(),
    items: row.lignes_produits.map((line) => ({
      productId: line.produit,
      quantity: line.quantite,
      unitPriceCents: line.prix_unitaire_centimes,
    })),
    totalCents: totalCents(row),
    shippingCents: shippingCents(row),
    customer: { name: row.adresse_nom, email: row.email_client, phone: row.telephone_client },
    billingAddress: {
      name: row.adresse_nom,
      line1: row.adresse_ligne1,
      line2: row.adresse_ligne2,
      postalCode: row.adresse_code_postal,
      city: row.adresse_ville,
      country: row.adresse_pays,
    },
    shippingMethod: row.mode_livraison,
    relay:
      row.mode_livraison === 'mondial_relay' && row.point_relais_id
        ? {
            id: row.point_relais_id,
            name: row.point_relais_nom ?? '',
            address: row.point_relais_adresse ?? '',
            postalCode: row.point_relais_code_postal ?? '',
            city: row.point_relais_ville ?? '',
          }
        : null,
    delivery:
      isHomeDelivery(row.mode_livraison) && row.livraison_ligne1
        ? {
            name: row.livraison_nom ?? '',
            line1: row.livraison_ligne1,
            line2: row.livraison_ligne2,
            postalCode: row.livraison_code_postal ?? '',
            city: row.livraison_ville ?? '',
            country: row.livraison_pays ?? '',
            email: row.livraison_email,
            phone: row.livraison_telephone,
          }
        : null,
    trackingNumber: row.numero_suivi,
    shippedAt: row.date_expedition?.toISOString() ?? null,
    confirmationEmailSentAt: row.email_confirmation_envoye_le?.toISOString() ?? null,
    shippingEmailSentAt: row.email_expedition_envoye_le?.toISOString() ?? null,
    // FLAG-CLEANUP(admin-labels): remove the flag once labels are validated in production (BO-S5)
    labelsEnabled,
    label: labelsEnabled ? toLabel(row) : null,
    payment: row.stripe_payment_intent_id
      ? {
          paymentIntentId: row.stripe_payment_intent_id,
          dashboardUrl: dashboardUrl(row.stripe_payment_intent_id, appEnv),
        }
      : null,
    history,
  };
}

/**
 * null when there is no order with this id. appEnv picks the Stripe dashboard (test or live);
 * labelsEnabled is ADMIN_LABELS: off, the detail says so and shows no label (BO-R26).
 */
export async function getOrderDetail(
  db: Queryable,
  id: number,
  appEnv: AppEnv,
  labelsEnabled = false
): Promise<AdminOrderDetail | null> {
  // Whether the file is there, without reading it.
  const order = await db.query<AdminOrderDetailRow>(
    `SELECT ${ADMIN_ORDER_COLUMN_LIST}, etiquette IS NOT NULL AS file_stored FROM commandes WHERE id = $1`,
    [id]
  );
  if (!order.rows[0]) return null;
  const history = await db.query<{
    action: string;
    associe_email: string;
    date_creation: Date;
    details: Record<string, unknown>;
  }>(
    `SELECT action, associe_email, date_creation, details FROM historique_commandes
     WHERE commande_id = $1 ORDER BY date_creation, id`,
    [id]
  );
  return toDetail(
    order.rows[0],
    history.rows.map((row) => ({
      action: row.action,
      partnerEmail: row.associe_email,
      at: row.date_creation.toISOString(),
      details: row.details,
    })),
    appEnv,
    labelsEnabled
  );
}
