// Which shop the site shows, fixed at build time by NEXT_PUBLIC_SHOP_MODE.
//
// - 'legacy' (default): the v2 shop. Its buttons go to Stripe Payment Links,
//   which take the order, the address and the payment. No cart, no order API.
// - 'cart': the v3 shop, with its own cart, delivery choice and order API.
//
// Anything other than 'cart' means 'legacy', so a build that forgets the
// variable never shows a cart that cannot take orders.
export type ShopMode = 'legacy' | 'cart';

export const SHOP_MODE: ShopMode = process.env.NEXT_PUBLIC_SHOP_MODE === 'cart' ? 'cart' : 'legacy';

export const isCartShop = SHOP_MODE === 'cart';
