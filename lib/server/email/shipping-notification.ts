// The "your parcel has left" email (BO-R19), in the order's language. Pure
// function: sending is done by mailer.ts, triggered by lib/server/admin/actions.ts.

import type { OrderRow } from '../orders/get-order';
import type { EmailMessage } from './order-confirmation';

/** A row of `commandes` that has been shipped. */
export type ShippedOrder = OrderRow & {
  numero_suivi: string;
  /** Mondial Relay's tracking page asks for the recipient's postal code. */
  adresse_code_postal: string;
};

export function buildShippingEmail(order: ShippedOrder): EmailMessage {
  void order;
  throw new Error('not implemented');
}
