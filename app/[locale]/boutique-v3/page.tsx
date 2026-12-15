import type { Metadata } from 'next';
import CartShop from '@/components/shop/CartShop';
import LegacyShopGate from '@/components/shop/LegacyShopGate';
import { HIDDEN_SHOP_PATH } from '@/lib/cart-shop-path';
import { pageMetadata } from '@/lib/seo';
import { isHiddenCartShop } from '@/lib/shop-mode';

// FLAG-CLEANUP(hidden-cart): remove this page once the v3 shop is on /boutique.
// The v3 shop, tested beside the live one (lib/shop-mode.ts). Never link to it
// from a page customers see. No ProductJsonLd: search engines get the product
// from /boutique only. In the other shop modes the visitor goes to /boutique.

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return pageMetadata(locale, 'boutique', HIDDEN_SHOP_PATH, { index: false, follow: false });
}

export default function HiddenShopPage() {
  return isHiddenCartShop ? <CartShop /> : <LegacyShopGate kind="toShop" />;
}
