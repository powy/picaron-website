// Shipping fees — shared by the cart/checkout pages and the server
// (lib/server/orders/create-order.ts), which is the one that bills them.
//
// Rule:
// - each copy of the board game pays the game fee (one parcel per game: it is
//   large and fragile, so several games are not grouped into a cheaper parcel);
// - each novel pays the novel fee, except that every game brings one novel
//   with free delivery.
//
// Amounts are the carriers' prices as of 2026-12, without handling or
// packaging (box, paper, tape), which are still to be decided:
// - game, 1.45 kg: Mondial Relay pickup point 7.99 €, La Poste Colissimo home 10.48 €;
// - novel, about 150 g packed: Mondial Relay 4.15 €, Colissimo 6.84 €.
// Colissimo Europe (international zone A, EU), 2026 counter prices to be
// confirmed: game (2 kg tier) 22.19 €, novel (500 g tier) 14.99 €.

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
  colissimo: { perGameCents: 1048, perNovelCents: 684 },
  colissimo_europe: { perGameCents: 2219, perNovelCents: 1499 },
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
