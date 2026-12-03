import { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import LegacyShopGate from '@/components/shop/LegacyShopGate'
import { isCartShop } from '@/lib/shop-mode'

export async function generateMetadata({
  params
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'metadata' })

  return {
    title: t('commandePaiement.title'),
    description: t('commandePaiement.description')
  }
}

export default function CommandePaiementLayout({
  children
}: {
  children: React.ReactNode
}) {
  // The old shop (lib/shop-mode.ts) has no cart: see LegacyShopGate.
  return isCartShop ? <>{children}</> : <LegacyShopGate kind="toShop" />
}
