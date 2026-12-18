// sessionStorage keys of the checkout flow (see lib/use-session-state.ts),
// cleared once an order is paid so the next purchase starts fresh.

import type { DeliveryZone } from './address';

/**
 * Each zone keeps its own addresses: the France form defaults to France, the
 * Europe form has its own country list. v2: the country became an ISO code
 * ("FR"), it was the word "France".
 */
export const ADDRESS_SESSION_KEYS: Record<DeliveryZone, { delivery: string; billing: string; billingDifferent: string }> = {
  france: {
    delivery: 'picaron_delivery_address_v2',
    billing: 'picaron_billing_address_v2',
    billingDifferent: 'picaron_billing_different_v1',
  },
  europe: {
    delivery: 'picaron_europe_delivery_address_v1',
    billing: 'picaron_europe_billing_address_v1',
    billingDifferent: 'picaron_europe_billing_different_v1',
  },
};

export const CHECKOUT_SESSION_KEYS = [
  'picaron_shipping_method_v1',
  ...Object.values(ADDRESS_SESSION_KEYS).flatMap((keys) => Object.values(keys)),
  // Before v2: cleared too, so they do not linger in the tab.
  'picaron_delivery_address_v1',
  'picaron_billing_address_v1',
];

export function clearCheckoutSession(): void {
  try {
    for (const key of CHECKOUT_SESSION_KEYS) window.sessionStorage.removeItem(key);
  } catch {
    // storage unavailable — nothing to clear
  }
}
