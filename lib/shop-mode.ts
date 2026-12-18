import type { ShippingMethod } from '@/lib/checkout/order';

// Which shop the site shows, fixed at build time by NEXT_PUBLIC_SHOP_MODE.
//
// - 'legacy' (default): the v2 shop. Its buttons go to Stripe Payment Links,
//   which take the order, the address and the payment. No cart, no order API.
// - 'hidden-cart': the v2 shop stays on /boutique for customers, and the v3 shop
//   is at a hidden address (lib/cart-shop-path.ts) to be tested in real
//   conditions. No page outside the v3 shop, sitemap or robots.txt mentions that
//   address, and the menu shows no cart.
// - 'cart': the v3 shop, with its own cart, delivery choice and order API.
//
// Any other value means 'legacy', so a build that forgets the variable never
// shows a cart that cannot take orders.
// FLAG-CLEANUP(hidden-cart): remove 'hidden-cart' here, above and in parseShopMode.
export type ShopMode = 'legacy' | 'hidden-cart' | 'cart';

export function parseShopMode(value: string | undefined): ShopMode {
  return value === 'cart' || value === 'hidden-cart' ? value : 'legacy';
}

export const SHOP_MODE: ShopMode = parseShopMode(process.env.NEXT_PUBLIC_SHOP_MODE);

/** The v3 shop is the public one, on /boutique. */
export const isCartShop = SHOP_MODE === 'cart';

// FLAG-CLEANUP(hidden-cart): remove the mode once the v3 shop is on /boutique.
/** The v3 shop is at its hidden address, beside the v2 shop. */
export const isHiddenCartShop = SHOP_MODE === 'hidden-cart';

// FLAG-CLEANUP(hidden-cart): replace with isCartShop.
/** The cart and checkout pages work; otherwise they send visitors to the shop. */
export const hasCartPages = isCartShop || isHiddenCartShop;

// FLAG-CLEANUP(hidden-cart): replace with { index: false }.
/**
 * Search engine rule of the cart and checkout pages. They link to the v3 shop,
 * so while it is hidden their links are not followed. robots.txt must not list
 * them: it is public, and a blocked page's noindex is never read.
 */
export const CART_PAGES_INDEXING = { index: false, follow: !isHiddenCartShop };

/**
 * Shipping for one copy of the game ("jeu seul") as the old shop's Stripe
 * Payment Links charge it, read in the Stripe Dashboard on 2026-12-03. The
 * product data sent to Google (ProductJsonLd) must match what customers pay.
 * Stripe also offers "Livraison postale en Europe" (15,60 €), left out while
 * the old shop says mainland France only (FranceOnlyNotice).
 */
/** The methods for mainland France: the product data sent to Google lists France only. */
export type FranceShippingMethod = Exclude<ShippingMethod, 'colissimo_europe'>;

export const LEGACY_GAME_SHIPPING_CENTS: Record<FranceShippingMethod, number> = {
  mondial_relay: 700,
  colissimo: 1248,
};
