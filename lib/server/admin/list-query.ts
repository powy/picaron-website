// Query string of GET /admin/orders, parsed once at the edge.

import type { ListStatusFilter } from '../../admin/order';
import type { ShippingMethod } from '../../checkout/order';

export interface OrderListQuery {
  status: ListStatusFilter;
  shippingMethod: ShippingMethod | null;
  /** First and last day of the period, YYYY-MM-DD, French time, both included. */
  from: string | null;
  to: string | null;
  search: string | null;
  page: number;
}

export type ParsedListQuery = { ok: true; query: OrderListQuery } | { ok: false; errors: Record<string, 'invalid'> };

/**
 * Parameters: status (default to_ship), delivery, from, to, q, page (default 1).
 * An empty value counts as absent.
 */
export function parseListQuery(params: URLSearchParams): ParsedListQuery {
  void params;
  throw new Error('not implemented');
}
