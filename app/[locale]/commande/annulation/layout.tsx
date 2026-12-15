import { Metadata } from 'next'
import { pageMetadata } from '@/lib/seo'
import LegacyShopGate from '@/components/shop/LegacyShopGate'
import SharedOrderResult from '@/components/shop/SharedOrderResult'
import { CART_PAGES_INDEXING, isCartShop, isHiddenCartShop } from '@/lib/shop-mode'

export async function generateMetadata({
  params
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale } = await params
  return pageMetadata(locale, 'commandeAnnulation', '/commande/annulation', CART_PAGES_INDEXING)
}

export default function CommandeAnnulationLayout({
  children
}: {
  children: React.ReactNode
}) {
  if (isHiddenCartShop) return <SharedOrderResult kind="cancel">{children}</SharedOrderResult>
  // The old shop (lib/shop-mode.ts) has no cart: see LegacyShopGate.
  return isCartShop ? <>{children}</> : <LegacyShopGate kind="cancel" />
}
