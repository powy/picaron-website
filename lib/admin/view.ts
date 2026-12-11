// What the back-office screens compute: the filters kept in the page's address,
// and how values are written in French. Pure, no React.

import type { OrderStatus, ShippingMethod } from '../checkout/order';
import type { ProductId } from '../products';
import type { ListStatusFilter } from './order';

export interface ListFilters {
  status: ListStatusFilter;
  delivery: ShippingMethod | null;
  /** YYYY-MM-DD, or '' for no limit. */
  from: string;
  to: string;
  search: string;
  page: number;
}

/** BO-R7: the list opens on "to ship". */
export const DEFAULT_FILTERS: ListFilters = {
  status: 'to_ship',
  delivery: null,
  from: '',
  to: '',
  search: '',
  page: 1,
};

/**
 * Filters from a query string with the admin API's parameter names (status,
 * delivery, from, to, q, page). A missing or unknown value is the default one.
 */
export function readFilters(params: URLSearchParams): ListFilters {
  void params;
  throw new Error('not implemented');
}

/** The query string of these filters, without "?", leaving out the default values. */
export function filtersToQuery(filters: ListFilters): string {
  void filters;
  throw new Error('not implemented');
}

/**
 * The filters after the partner changes some of them: back to the first page,
 * unless the change is the page itself. Typing a new search while on "to ship"
 * searches all orders, so that a shipped order can be found (BO-R9).
 */
export function changeFilters(current: ListFilters, change: Partial<ListFilters>): ListFilters {
  void current;
  void change;
  throw new Error('not implemented');
}

/** BO-R10: how many orders choosing this status would show. */
export function statusCount(status: ListStatusFilter, counts: Record<OrderStatus, number>): number {
  void status;
  void counts;
  throw new Error('not implemented');
}

export const STATUS_FILTER_LABELS: Record<ListStatusFilter, string> = {
  to_ship: 'À expédier',
  all: 'Toutes',
  pending: 'En attente',
  paid: 'Payées',
  failed: 'Échouées',
  shipped: 'Expédiées',
  cancelled: 'Annulées',
};

export const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'En attente de paiement',
  paid: 'Payée',
  failed: 'Paiement échoué',
  shipped: 'Expédiée',
  cancelled: 'Annulée',
};

export const DELIVERY_LABELS: Record<ShippingMethod, string> = {
  mondial_relay: 'Mondial Relay',
  colissimo: 'Colissimo',
};

export const PRODUCT_LABELS: Record<ProductId, string> = {
  boucaniers: 'Boucaniers',
  armand: 'Nouvelle illustrée',
};

/** "1 × Boucaniers, 2 × Nouvelle illustrée". A product no longer sold keeps its id. */
export function describeItems(items: { productId: ProductId; quantity: number }[]): string {
  void items;
  throw new Error('not implemented');
}

/** An ISO instant as a French date and time, in French time: "01/12/2026 00:30". */
export function formatDateTime(iso: string): string {
  void iso;
  throw new Error('not implemented');
}

/** Name of a history action; an action unknown to this version is shown as stored. */
export function historyActionLabel(action: string): string {
  void action;
  throw new Error('not implemented');
}
