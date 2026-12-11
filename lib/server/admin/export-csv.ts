// The CSV file of the orders (BO-R21).

import type { OrderStatus, ShippingMethod } from '../../checkout/order';
import type { ProductId } from '../../products';

/** What the file says about one order. Dates are ISO 8601 instants, amounts are in cents. */
export interface ExportedOrder {
  reference: string;
  createdAt: string;
  status: OrderStatus;
  customerName: string;
  customerEmail: string;
  items: { productId: ProductId; quantity: number }[];
  totalCents: number;
  shippingCents: number;
  shippingMethod: ShippingMethod;
  trackingNumber: string | null;
  shippedAt: string | null;
}

/**
 * The file as Excel with French settings opens it: a byte order mark, a header
 * line, then one line per order in the order given; `;` between cells, CRLF after
 * every line. Words and dates are the screens' French ones, amounts have a
 * decimal comma and no currency sign. A cell holding `;`, `"` or a line break is
 * quoted. A cell a spreadsheet would run as a formula gets a leading apostrophe.
 */
export function ordersToCsv(orders: ExportedOrder[]): string {
  throw new Error(`not implemented (${orders.length} orders)`);
}
