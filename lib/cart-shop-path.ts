import { isHiddenCartShop } from '@/lib/shop-mode';

// Apart from lib/shop-mode.ts on purpose: the menu imports that file, so an
// address written there would be in a script that every page loads. Import this
// one only from the v3 shop, cart and checkout pages, and through CartShopLink
// from the confirmation and cancel pages, which the live shop uses too.

// FLAG-CLEANUP(hidden-cart): remove this path and its page once the v3 shop is on /boutique.
/** Where the v3 shop is in 'hidden-cart' mode, after the language (/fr/boutique-v3). */
export const HIDDEN_SHOP_PATH = '/boutique-v3';

// FLAG-CLEANUP(hidden-cart): replace with '/boutique' where it is used.
/** The shop that the cart and checkout pages go back to, after the language. */
export const CART_SHOP_PATH = isHiddenCartShop ? HIDDEN_SHOP_PATH : '/boutique';
