// What the back-office changes: the only writes of the admin function.
//
// BO-R18: each change is one UPDATE conditioned on what the partner saw, so of
// two simultaneous clicks only one finds the order as expected. BO-R17: for
// ship, cancel and tracking, the history row is written in the same transaction.
// A resend cannot be: its row is written once the email has gone.

import type { HistoryAction } from '../../admin/order';
import { withTransaction, type Db, type Queryable } from '../db';
import type { SendEmail } from '../email/mailer';
import { buildShippingEmail, type ShippedOrder } from '../email/shipping-notification';
import type { ActionRequest } from './action-request';
import { ADMIN_ORDER_COLUMN_LIST } from './columns';
import type { LabelCarrier } from './label-carrier';
import { createLabel, type LabelResult } from './labels';
import { withTimeout } from './with-timeout';

export type ActionResult = 'done' | 'order_not_found' | 'order_changed' | 'email_not_sent' | Exclude<LabelResult, 'done'>;

export interface ActionDeps {
  pool: Db;
  sendEmail: SendEmail | null;
  /** null: labels are off (BO-R26). */
  labelCarrier?: LabelCarrier | null;
  partnerEmail: string;
}

// Well under the function's own timeout (infra/terraform/admin.tf): a mail server
// that hangs must not leave the order saying the email went out. It stops the
// waiting, not the sending: a server that answers later still delivers, and a
// resend then makes a second email (BO-D25).
const SEND_TIMEOUT_MS = 15_000;

async function addHistory(db: Queryable, orderId: number, partnerEmail: string, action: HistoryAction, details: object) {
  await db.query(
    'INSERT INTO historique_commandes (commande_id, associe_email, action, details) VALUES ($1, $2, $3, $4)',
    [orderId, partnerEmail, action, JSON.stringify(details)]
  );
}

/** Why nothing was updated. */
async function refusal(db: Queryable, orderId: number): Promise<'order_not_found' | 'order_changed'> {
  const found = await db.query('SELECT 1 FROM commandes WHERE id = $1', [orderId]);
  return found.rowCount ? 'order_changed' : 'order_not_found';
}

/** Runs `update` ($1 is the order id) and writes its history row, or neither. */
function change(
  deps: ActionDeps,
  orderId: number,
  update: { sql: string; values?: unknown[] },
  history: { action: HistoryAction; details?: object }
): Promise<ActionResult> {
  return withTransaction(deps.pool, async (client) => {
    const updated = await client.query(update.sql, [orderId, ...(update.values ?? [])]);
    if (updated.rowCount === 0) return refusal(client, orderId);
    await addHistory(client, orderId, deps.partnerEmail, history.action, history.details ?? {});
    return 'done';
  });
}

/** Says what is now wrong in the database when this write fails, then fails. */
async function orLog<T>(consequence: string, write: Promise<T>): Promise<T> {
  try {
    return await write;
  } catch (caught) {
    console.error(`[admin] ${consequence}`);
    throw caught;
  }
}

/**
 * BO-R20: claims the email (email_expedition_envoye_le) before sending, so that
 * it goes out at most once, and gives the claim back if sending fails.
 */
async function sendShippingEmailOnce(deps: ActionDeps, orderId: number): Promise<'sent' | 'failed' | 'nothing_to_send'> {
  const claimed = await deps.pool.query<ShippedOrder>(
    `UPDATE commandes SET email_expedition_envoye_le = now()
     WHERE id = $1 AND statut = 'shipped' AND numero_suivi IS NOT NULL AND email_expedition_envoye_le IS NULL
     RETURNING ${ADMIN_ORDER_COLUMN_LIST}`,
    [orderId]
  );
  const order = claimed.rows[0];
  if (!order) return 'nothing_to_send';

  try {
    if (!deps.sendEmail) throw Object.assign(new Error('No customer email'), { name: 'NoCustomerEmailConfigured' });
    await withTimeout(deps.sendEmail(buildShippingEmail(order)), SEND_TIMEOUT_MS, 'Email');
    return 'sent';
  } catch (caught) {
    // Never the message: a mail server's answer quotes the customer's address.
    const { name, code } = (caught ?? {}) as { name?: string; code?: string };
    console.error(`[admin] order ${orderId}: shipping email not sent: ${name ?? 'unknown'} ${code ?? ''}`);
    await orLog(
      `order ${orderId}: shows the shipping email as sent although it was not (email_expedition_envoye_le to clear)`,
      deps.pool.query('UPDATE commandes SET email_expedition_envoye_le = NULL WHERE id = $1', [orderId])
    );
    return 'failed';
  }
}

/**
 * Applies one action by this partner. 'done' for ship means the order is shipped,
 * whether or not its email went out; 'email_not_sent' only answers a resend.
 */
export async function applyAction(deps: ActionDeps, orderId: number, request: ActionRequest): Promise<ActionResult> {
  switch (request.action) {
    case 'ship': {
      const result = await change(
        deps,
        orderId,
        {
          sql: `UPDATE commandes SET statut = 'shipped', numero_suivi = $2, date_expedition = now(), date_mise_a_jour = now()
                WHERE id = $1 AND statut = 'paid' AND (numero_expedition IS NULL OR numero_expedition = $2)`,
          values: [request.trackingNumber],
        },
        { action: 'shipped', details: { trackingNumber: request.trackingNumber } }
      );
      // A failed email does not undo the shipment: the detail shows it unsent.
      if (result === 'done') await sendShippingEmailOnce(deps, orderId);
      return result;
    }
    case 'cancel':
      return change(
        deps,
        orderId,
        { sql: `UPDATE commandes SET statut = 'cancelled', date_mise_a_jour = now() WHERE id = $1 AND statut = 'paid'` },
        { action: 'cancelled' }
      );
    case 'tracking': {
      const { trackingNumber, previousTrackingNumber } = request;
      return change(
        deps,
        orderId,
        {
          sql: `UPDATE commandes SET numero_suivi = $2, date_mise_a_jour = now()
                WHERE id = $1 AND statut = 'shipped' AND numero_suivi IS NOT DISTINCT FROM $3::varchar`,
          values: [trackingNumber, previousTrackingNumber],
        },
        { action: 'tracking_corrected', details: { trackingNumber, previousTrackingNumber } }
      );
    }
    case 'label': {
      // FLAG-CLEANUP(admin-labels): remove the flag once labels are validated in production (BO-S5)
      // The router has refused the route when labels are off; this is the second lock.
      if (!deps.labelCarrier) return 'label_not_available';
      return createLabel({ pool: deps.pool, carrier: deps.labelCarrier, partnerEmail: deps.partnerEmail }, orderId, request.weightGrams);
    }
    case 'shipping-email': {
      const sending = await sendShippingEmailOnce(deps, orderId);
      if (sending === 'nothing_to_send') return refusal(deps.pool, orderId);
      if (sending === 'failed') return 'email_not_sent';
      await orLog(
        `order ${orderId}: shipping email sent again, but its history row is missing`,
        addHistory(deps.pool, orderId, deps.partnerEmail, 'shipping_email_resent', {})
      );
      return 'done';
    }
  }
}
