import { Metadata } from 'next'
import { pageMetadata } from '@/lib/seo'
import LegacyShopGate from '@/components/shop/LegacyShopGate'
import { CART_PAGES_INDEXING, isCartShop, isHiddenCartShop } from '@/lib/shop-mode'

export async function generateMetadata({
  params
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale } = await params
  return pageMetadata(locale, 'commandePaiement', '/commande/paiement', CART_PAGES_INDEXING)
}

export default function CommandePaiementLayout({
  children
}: {
  children: React.ReactNode
}) {
  // The old shop (lib/shop-mode.ts) has no cart: see LegacyShopGate.
  return isCartShop || isHiddenCartShop ? <>{children}</> : <LegacyShopGate kind="toShop" />
}
