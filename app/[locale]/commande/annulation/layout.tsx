import { Metadata } from 'next'
import { pageMetadata } from '@/lib/seo'
import LegacyShopGate from '@/components/shop/LegacyShopGate'
import { isCartShop } from '@/lib/shop-mode'

export async function generateMetadata({
  params
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale } = await params
  return pageMetadata(locale, 'commandeAnnulation', '/commande/annulation', { index: false })
}

export default function CommandeAnnulationLayout({
  children
}: {
  children: React.ReactNode
}) {
  // The old shop (lib/shop-mode.ts) has no cart: see LegacyShopGate.
  return isCartShop ? <>{children}</> : <LegacyShopGate kind="cancel" />
}
