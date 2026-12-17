import type { Metadata } from 'next'
import { use } from 'react'
import { setRequestLocale } from 'next-intl/server'
import { pageMetadata } from '@/lib/seo'
import LegalDocument from '@/components/legal/LegalDocument'

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params
  return pageMetadata(locale, 'politiqueConfidentialite', '/politique-confidentialite')
}

// The text is in messages/*.json, under 'privacy' (see components/legal/LegalDocument.tsx).
export default function PolitiqueConfidentialite({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params)
  setRequestLocale(locale)
  return <LegalDocument namespace="privacy" locale={locale} />
}
