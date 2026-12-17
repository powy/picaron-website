import type { Metadata } from 'next'
import { use } from 'react'
import { setRequestLocale } from 'next-intl/server'
import { pageMetadata } from '@/lib/seo'
import LegalDocument from '@/components/legal/LegalDocument'

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params
  return pageMetadata(locale, 'mentionsLegales', '/mentions-legales')
}

// The text is in messages/*.json, under 'legalNotice' (see components/legal/LegalDocument.tsx).
// TODO(legal): the phone number in legalNotice.sections.publisher.details
// (01 30 64 09 72 / +33 1 30 64 09 72) is a placeholder: replace it with
// Picaron's real number, in both messages/fr.json and messages/en.json.
export default function MentionsLegales({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params)
  setRequestLocale(locale)
  return <LegalDocument namespace="legalNotice" locale={locale} />
}
