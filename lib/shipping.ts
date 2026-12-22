// Shipping fees — shared by the cart/checkout pages and the server
// (lib/server/orders/create-order.ts), which is the one that bills them.
//
// Rule:
// - each copy of the board game pays the game fee (one parcel per game: it is
//   large and fragile, so several games are not grouped into a cheaper parcel);
// - each novel pays the novel fee, except that every game brings one novel
//   with free delivery.
//
// Colissimo amounts (France and Europe) were set by Picaron on 2026-12-22.
// Mondial Relay amounts are the carrier's prices as of 2026-12, without
// handling or packaging (box, paper, tape).
// Weights: game 1.45 kg, novel about 150 g packed.

import type { ShippingMethod } from './checkout/order';
import { PRODUCTS, type ProductId } from './products';

export interface ShippingRate {
  /** Added for each copy of the board game. */
  perGameCents: number;
  /** Added for each novel that is not delivered free with a game. */
  perNovelCents: number;
}

export const SHIPPING_RATES: Record<ShippingMethod, ShippingRate> = {
  mondial_relay: { perGameCents: 799, perNovelCents: 415 },
  colissimo: { perGameCents: 1179, perNovelCents: 579 },
  colissimo_europe: { perGameCents: 2339, perNovelCents: 1579 },
};

type Items = { productId: ProductId; quantity: number }[];

function count(items: Items, kind: 'game' | 'novel'): number {
  return items.filter((item) => PRODUCTS[item.productId].kind === kind).reduce((sum, item) => sum + item.quantity, 0);
}

/** Novels delivered free: one per copy of the game. */
export function countFreeNovels(items: Items): number {
  return Math.min(count(items, 'novel'), count(items, 'game'));
}

export function computeShippingCents(items: Items, method: ShippingMethod): number {
  const rate = SHIPPING_RATES[method];
  const paidNovels = count(items, 'novel') - countFreeNovels(items);
  return count(items, 'game') * rate.perGameCents + paidNovels * rate.perNovelCents;
}
