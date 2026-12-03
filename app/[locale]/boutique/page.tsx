import CartShop from '@/components/shop/CartShop';
import LegacyShop from '@/components/shop/LegacyShop';
import { isCartShop } from '@/lib/shop-mode';

// NEXT_PUBLIC_SHOP_MODE picks the shop at build time (lib/shop-mode.ts).
export default async function BoutiquePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return isCartShop ? <CartShop /> : <LegacyShop locale={locale} />;
}
