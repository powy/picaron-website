// What the back-office screens compute: the filters kept in the page's address,
// and how values are written in French. Pure, no React.

import { SHIPPING_METHODS, type OrderStatus, type ShippingMethod } from '../checkout/order';
import type { ProductId } from '../products';
import { LIST_STATUS_FILTERS, type AdminOrderDetail, type HistoryAction, type ListStatusFilter } from './order';
import { isDay, MAX_SEARCH_LENGTH, PAGE_NUMBER } from './query-values';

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
  const read = (name: string) => params.get(name)?.trim() ?? '';
  const day = (name: string) => (isDay(read(name)) ? read(name) : '');
  const page = read('page');
  return {
    status: LIST_STATUS_FILTERS.find((known) => known === read('status')) ?? DEFAULT_FILTERS.status,
    delivery: SHIPPING_METHODS.find((known) => known === read('delivery')) ?? null,
    from: day('from'),
    to: day('to'),
    search: read('q').slice(0, MAX_SEARCH_LENGTH),
    page: PAGE_NUMBER.test(page) ? Number(page) : 1,
  };
}

/** The query string of these filters, without "?", leaving out the default values. */
export function filtersToQuery(filters: ListFilters): string {
  const values: [string, string][] = [
    ['status', filters.status === DEFAULT_FILTERS.status ? '' : filters.status],
    ['delivery', filters.delivery ?? ''],
    ['from', filters.from],
    ['to', filters.to],
    ['q', filters.search],
    ['page', filters.page === 1 ? '' : String(filters.page)],
  ];
  return new URLSearchParams(values.filter(([, value]) => value !== '')).toString();
}

/**
 * The filters after the partner changes some of them: back to the first page,
 * unless the change is the page itself. Typing a new search while on "to ship"
 * searches all orders, so that a shipped order can be found (BO-R9).
 */
export function changeFilters(current: ListFilters, change: Partial<ListFilters>): ListFilters {
  const next = { ...current, page: 1, ...change };
  const newSearch = Boolean(change.search) && change.search !== current.search;
  return newSearch && current.status === 'to_ship' ? { ...next, status: 'all' } : next;
}

/** BO-R10: how many orders choosing this status would show. */
export function statusCount(status: ListStatusFilter, counts: Record<OrderStatus, number>): number {
  if (status === 'all') return Object.values(counts).reduce((sum, count) => sum + count, 0);
  return counts[status === 'to_ship' ? 'paid' : status];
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
  colissimo_europe: 'Colissimo Europe',
};

export const PRODUCT_LABELS: Record<ProductId, string> = {
  boucaniers: 'Boucaniers',
  armand: 'Armand ou Les Rêveurs du Nouveau Monde',
};

/** "1 × Boucaniers, 2 × Armand ou Les Rêveurs du Nouveau Monde". A product no longer sold keeps its id. */
export function describeItems(items: { productId: ProductId; quantity: number }[]): string {
  return items.map((item) => `${item.quantity} × ${PRODUCT_LABELS[item.productId] ?? item.productId}`).join(', ');
}

const FRENCH_DATE_TIME = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function frenchDateParts(date: Date) {
  return Object.fromEntries(FRENCH_DATE_TIME.formatToParts(date).map(({ type, value }) => [type, value]));
}

/** An ISO instant as a French date and time, in French time: "01/12/2026 00:30". */
export function formatDateTime(iso: string): string {
  const parts = frenchDateParts(new Date(iso));
  // Assembled by hand: the separator between date and time varies between browsers.
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

/** Name of the exported file, with the day in French time: "commandes-2026-12-01.csv". */
export function exportFileName(now: Date): string {
  const parts = frenchDateParts(now);
  return `commandes-${parts.year}-${parts.month}-${parts.day}.csv`;
}

/**
 * What the detail shows about labels (BO-R22, BO-R24, BO-R26): nothing when the
 * flag is off or the order cannot have one, the weight form for a paid Mondial
 * Relay order; whatever its status, the download for an order that has its label
 * file, and the button that fetches it for a shipment still without (BO-D39).
 */
// FLAG-CLEANUP(admin-labels): remove the flag once labels are validated in production (BO-S5)
export function labelPanel(
  order: Pick<AdminOrderDetail, 'labelsEnabled' | 'label' | 'status' | 'shippingMethod'>
): 'none' | 'create' | 'fetch' | 'download' {
  if (!order.labelsEnabled) return 'none';
  // Only an explicit false: an `admin` function not yet updated sends none, and all its labels have their file.
  if (order.label) return order.label.fileStored === false ? 'fetch' : 'download';
  return order.status === 'paid' && order.shippingMethod === 'mondial_relay' ? 'create' : 'none';
}

/** Name of a label's file: "etiquette-PIC-000042.pdf". */
export const labelFileName = (reference: string) => `etiquette-${reference}.pdf`;

/** What to tell the partner when the export did not come. status 0: no answer. */
export function exportProblem(status: number): string {
  if (status === 401 || status === 403) return 'Accès refusé. Rechargez la page pour vous reconnecter.';
  return "L'export a échoué. Réessayez, ou rechargez la page pour vous reconnecter.";
}

/** What to tell the partner when an action was not confirmed. status 0: no answer. */
export function actionProblem(status: number, code?: string): string {
  if (code === 'order_changed') {
    return 'La commande a changé entre-temps : la voici à jour. Vérifiez avant de recommencer.';
  }
  if (code === 'email_not_sent') return "L'e-mail n'est pas parti. Réessayez plus tard, ou écrivez au client.";
  if (code === 'label_not_available') {
    return "Cette commande ne peut pas avoir d'étiquette : elle n'est plus à expédier, ou n'est pas livrée en point relais.";
  }
  if (code === 'label_not_fetched') {
    return "Mondial Relay a créé l'envoi, mais l'étiquette n'a pas pu être récupérée. L'envoi est enregistré : cliquez sur « Récupérer l'étiquette » pour réessayer, cela ne crée pas de second envoi. Si cela échoue encore, imprimez-la depuis le site de Mondial Relay.";
  }
  if (code === 'label_failed') return "Mondial Relay n'a pas créé l'étiquette. Aucune étiquette n'a été enregistrée : réessayez dans un moment.";
  if (status === 401 || status === 403) return 'Accès refusé. Rechargez la page pour vous reconnecter.';
  return "L'action n'a peut-être pas été faite. Vérifiez la commande avant de recommencer.";
}

// The actions of BO-R17.
const HISTORY_ACTION_LABELS: Record<HistoryAction, string> = {
  shipped: 'Marquée expédiée',
  cancelled: 'Annulée',
  tracking_corrected: 'Numéro de suivi corrigé',
  label_created: 'Étiquette créée',
  shipping_email_resent: "E-mail d'expédition renvoyé",
};

/** Name of a history action; an action unknown to this version is shown as stored. */
export function historyActionLabel(action: string): string {
  return HISTORY_ACTION_LABELS[action as HistoryAction] ?? action;
}
