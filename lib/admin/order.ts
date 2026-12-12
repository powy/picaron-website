// JSON shapes of the admin API (lib/server/admin/router.ts), shared with the
// back-office screens. No server import on purpose: safe to use from client code.
// Dates are ISO 8601 strings in UTC; amounts are in cents.

import type { OrderStatus, ShippingMethod } from '../checkout/order';
import type { ProductId } from '../products';

/** 'to_ship' = paid and not yet shipped, oldest first. The others are newest first. */
export const LIST_STATUS_FILTERS = ['to_ship', 'all', 'pending', 'paid', 'failed', 'shipped', 'cancelled'] as const;
export type ListStatusFilter = (typeof LIST_STATUS_FILTERS)[number];

export interface AdminOrderListItem {
  id: number;
  /** Order number shown to people: PIC-000123. */
  reference: string;
  createdAt: string;
  customerName: string;
  items: { productId: ProductId; quantity: number }[];
  /** Products + shipping. */
  totalCents: number;
  shippingMethod: ShippingMethod;
  status: OrderStatus;
  trackingNumber: string | null;
}

/** Response of GET /admin/orders. */
export interface AdminOrderList {
  orders: AdminOrderListItem[];
  /** 1-based. */
  page: number;
  pageSize: number;
  /** Orders matching every filter, over all pages. */
  total: number;
  /** Orders per status matching the other filters (delivery, period, search). "To ship" is `paid`. */
  counts: Record<OrderStatus, number>;
}

/** Response of GET /admin/orders/export (BO-R21). */
export interface AdminOrderExport {
  /** The whole file, starting with the byte order mark: save it as UTF-8. */
  csv: string;
}

/** What a partner can do to an order: POST /admin/orders/:id/<action>. */
export const ORDER_ACTIONS = ['ship', 'cancel', 'tracking', 'shipping-email', 'label'] as const;
export type OrderAction = (typeof ORDER_ACTIONS)[number];

/**
 * The actions of BO-R17, as stored in the history (BO-D19). Details: shipped
 * { trackingNumber }; tracking_corrected { trackingNumber, previousTrackingNumber };
 * label_created { shipmentNumber, weightGrams }; the others {}.
 */
export type HistoryAction = 'shipped' | 'cancelled' | 'tracking_corrected' | 'label_created' | 'shipping_email_resent';

/** Body of POST /admin/orders/:id/ship. */
export interface ShipOrderRequest {
  trackingNumber: string;
}

/** Body of POST /admin/orders/:id/tracking. */
export interface CorrectTrackingRequest {
  trackingNumber: string;
  /** The number the partner saw: if the order has another one by now, 409. */
  previousTrackingNumber: string | null;
}

/** Body of POST /admin/orders/:id/label (BO-R22). */
export interface CreateLabelRequest {
  /** Whole grams, typed by the partner (BO-Q4). See lib/admin/label-weight.ts. */
  weightGrams: number;
}

/** The label of an order, without the file (BO-R22). */
export interface AdminOrderLabel {
  carrier: 'mondial_relay';
  shipmentNumber: string;
  weightGrams: number;
  createdAt: string;
  /** false: the shipment exists but its file is not stored yet; asking for the label again fetches it (BO-R24). */
  fileStored: boolean;
}

/** Response of GET /admin/orders/:id/label (BO-R24): the stored file, read without calling the carrier. */
export interface AdminLabelFile {
  fileName: string;
  contentType: 'application/pdf';
  /** The PDF, base64-encoded. */
  base64: string;
}

export interface AdminHistoryEntry {
  action: string;
  partnerEmail: string;
  at: string;
  details: Record<string, unknown>;
}

/** Response of GET /admin/orders/:id. */
export interface AdminOrderDetail {
  id: number;
  reference: string;
  status: OrderStatus;
  language: string;
  createdAt: string;
  updatedAt: string;
  items: { productId: ProductId; quantity: number; unitPriceCents: number }[];
  totalCents: number;
  shippingCents: number;
  customer: { name: string; email: string; phone: string | null };
  billingAddress: {
    name: string;
    line1: string;
    line2: string | null;
    postalCode: string;
    city: string;
    country: string;
  };
  shippingMethod: ShippingMethod;
  /** Mondial Relay only. */
  relay: { id: string; name: string; address: string; postalCode: string; city: string } | null;
  /** Colissimo only. */
  delivery: {
    name: string;
    line1: string;
    line2: string | null;
    postalCode: string;
    city: string;
    country: string;
    email: string | null;
    phone: string | null;
  } | null;
  trackingNumber: string | null;
  shippedAt: string | null;
  /** null: the confirmation email did not go out. */
  confirmationEmailSentAt: string | null;
  shippingEmailSentAt: string | null;
  /** BO-R26: false when ADMIN_LABELS is off; then the screens show nothing about labels and `label` is null. */
  labelsEnabled: boolean;
  label: AdminOrderLabel | null;
  /** null when no payment was started. dashboardUrl is null for a mock payment. */
  payment: { paymentIntentId: string; dashboardUrl: string | null } | null;
  /** Oldest first. */
  history: AdminHistoryEntry[];
}
