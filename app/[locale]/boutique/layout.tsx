import { Metadata } from 'next'
import { pageMetadata } from '@/lib/seo'
import { getTranslations } from 'next-intl/server'
import ProductJsonLd from './ProductJsonLd'

export async function generateMetadata({
  params
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale } = await params
  return pageMetadata(locale, 'boutique', '/boutique')
}

export default async function BoutiqueLayout({
  children,
  params
}: {
  children: React.ReactNode
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'shop' })

  return (
    <>
      <ProductJsonLd locale={locale} description={t('gameDescription')} />
      {children}
    </>
  )
}
