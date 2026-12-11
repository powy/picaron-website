// Query string of GET /admin/orders, parsed once at the edge.

import { LIST_STATUS_FILTERS, type ListStatusFilter } from '../../admin/order';
import { SHIPPING_METHODS, type ShippingMethod } from '../../checkout/order';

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

const MAX_SEARCH_LENGTH = 255;
const PAGE_NUMBER = /^[1-9]\d{0,5}$/;

function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(`${value}T00:00:00Z`);
  // Date() rolls 30 February over into March: compare to catch it.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/**
 * Parameters: status (default to_ship), delivery, from, to, q, page (default 1).
 * An empty value counts as absent.
 */
export function parseListQuery(params: URLSearchParams): ParsedListQuery {
  const errors: Record<string, 'invalid'> = {};

  function read<T>(name: string, parse: (value: string) => T | undefined): T | null {
    const value = params.get(name)?.trim();
    if (!value) return null;
    const parsed = parse(value);
    if (parsed === undefined) errors[name] = 'invalid';
    return parsed ?? null;
  }
  const day = (value: string) => (isDay(value) ? value : undefined);

  const status = read('status', (value) => LIST_STATUS_FILTERS.find((known) => known === value));
  const shippingMethod = read('delivery', (value) => SHIPPING_METHODS.find((known) => known === value));
  const from = read('from', day);
  const to = read('to', day);
  const search = read('q', (value) =>
    value.length <= MAX_SEARCH_LENGTH && !value.includes('\0') ? value : undefined
  );
  const page = read('page', (value) => (PAGE_NUMBER.test(value) ? Number(value) : undefined));

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, query: { status: status ?? 'to_ship', shippingMethod, from, to, search, page: page ?? 1 } };
}
