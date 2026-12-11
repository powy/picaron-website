// The CSV file of the orders (BO-R21).

import { DELIVERY_LABELS, describeItems, formatDateTime, STATUS_LABELS } from '../../admin/view';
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

/** A decimal comma and no currency sign, so that the spreadsheet reads a number. */
const amount = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');

const COLUMNS: [header: string, value: (order: ExportedOrder) => string][] = [
  ['N° de commande', (order) => order.reference],
  ['Date', (order) => formatDateTime(order.createdAt)],
  ['Statut', (order) => STATUS_LABELS[order.status]],
  ['Client', (order) => order.customerName],
  ['E-mail', (order) => order.customerEmail],
  ['Produits', (order) => describeItems(order.items)],
  ['Total', (order) => amount(order.totalCents)],
  ['Frais de port', (order) => amount(order.shippingCents)],
  ['Livraison', (order) => DELIVERY_LABELS[order.shippingMethod]],
  ['N° de suivi', (order) => order.trackingNumber ?? ''],
  ["Date d'expédition", (order) => (order.shippedAt ? formatDateTime(order.shippedAt) : '')],
];

// BO-R21's =, +, - and @, and the tab and line breaks that can precede them (BO-D27).
const FORMULA_START = /^[=+\-@\t\r\n]/;
/** Tells Excel the file is UTF-8, so that accents survive. */
const BYTE_ORDER_MARK = '﻿';
const NEEDS_QUOTES = /[;"\r\n]/;

/** Customers type their name and email: neither may run in a partner's spreadsheet. */
function toCell(value: string): string {
  const harmless = FORMULA_START.test(value) ? `'${value}` : value;
  return NEEDS_QUOTES.test(harmless) ? `"${harmless.replaceAll('"', '""')}"` : harmless;
}

const toLine = (values: string[]) => `${values.map(toCell).join(';')}\r\n`;

/**
 * The file as Excel with French settings opens it: a byte order mark, a header
 * line, then one line per order in the order given; `;` between cells, CRLF after
 * every line. Words and dates are the screens' French ones, amounts have a
 * decimal comma and no currency sign. A cell holding `;`, `"` or a line break is
 * quoted. A cell a spreadsheet would run as a formula gets a leading apostrophe.
 */
export function ordersToCsv(orders: ExportedOrder[]): string {
  const header = toLine(COLUMNS.map(([name]) => name));
  const lines = orders.map((order) => toLine(COLUMNS.map(([, value]) => value(order))));
  return `${BYTE_ORDER_MARK}${header}${lines.join('')}`;
}
