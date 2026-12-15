import type { ShippingMethod } from '@/lib/checkout/order';

// Which shop the site shows, fixed at build time by NEXT_PUBLIC_SHOP_MODE.
//
// - 'legacy' (default): the v2 shop. Its buttons go to Stripe Payment Links,
//   which take the order, the address and the payment. No cart, no order API.
// - 'hidden-cart': the v2 shop stays on /boutique for customers, and the v3 shop
//   is at HIDDEN_SHOP_PATH to be tested in real conditions. No page, menu,
//   sitemap or robots.txt mentions that address, and the menu shows no cart.
// - 'cart': the v3 shop, with its own cart, delivery choice and order API.
//
// Any other value means 'legacy', so a build that forgets the variable never
// shows a cart that cannot take orders.
export type ShopMode = 'legacy' | 'hidden-cart' | 'cart';

/** Where the v3 shop is in 'hidden-cart' mode, after the language (/fr/boutique-v3). */
export const HIDDEN_SHOP_PATH = '/boutique-v3';

export function parseShopMode(value: string | undefined): ShopMode {
  return value === 'cart' ? 'cart' : 'legacy';
}

export const SHOP_MODE: ShopMode = parseShopMode(process.env.NEXT_PUBLIC_SHOP_MODE);

export const isCartShop = SHOP_MODE === 'cart';

/**
 * Shipping for one copy of the game ("jeu seul") as the old shop's Stripe
 * Payment Links charge it, read in the Stripe Dashboard on 2026-12-03. The
 * product data sent to Google (ProductJsonLd) must match what customers pay.
 * Stripe also offers "Livraison postale en Europe" (15,60 €), left out while
 * the shop and the CGV say mainland France only.
 */
export const LEGACY_GAME_SHIPPING_CENTS: Record<ShippingMethod, number> = {
  mondial_relay: 700,
  colissimo: 1248,
};
