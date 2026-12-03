import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { locales } from '@/i18n'

// Search engine and social sharing data for every page: title, description,
// canonical address (always https://picaron.fr, never www), the same page in
// the other language (hreflang) and the share preview (Open Graph).

export const SITE_URL = 'https://picaron.fr'

const SHARE_IMAGE = { url: '/og/boucaniers.jpg', width: 1200, height: 630 }
const OG_LOCALES: Record<string, string> = { fr: 'fr_FR', en: 'en_GB' }

/** Pages Google should index, also listed in app/sitemap.ts. `key` is the entry under `metadata` in messages/*.json. */
export const INDEXED_PAGES = [
  { path: '/boucaniers/presentation', key: 'presentation', priority: 1 },
  { path: '/boutique', key: 'boutique', priority: 0.9 },
  { path: '/boucaniers/comment-jouer', key: 'commentJouer', priority: 0.7 },
  { path: '/boucaniers/faq', key: 'faq', priority: 0.5 },
  { path: '/equipe', key: 'equipe', priority: 0.5 },
  { path: '/contact', key: 'contact', priority: 0.4 },
  { path: '/cgv', key: 'cgv', priority: 0.2 },
  { path: '/mentions-legales', key: 'mentionsLegales', priority: 0.1 },
  { path: '/politique-confidentialite', key: 'politiqueConfidentialite', priority: 0.1 },
  { path: '/cookies', key: 'cookies', priority: 0.1 },
] as const

export function pageUrl(locale: string, path: string): string {
  return `${SITE_URL}/${locale}${path}`
}

/** The page in each language, plus x-default (French) for other languages. */
export function languageAlternates(path: string): Record<string, string> {
  return {
    ...Object.fromEntries(locales.map((locale) => [locale, pageUrl(locale, path)])),
    'x-default': pageUrl('fr', path),
  }
}

/**
 * Metadata for one page. `index: false` for pages that must stay out of
 * search results (cart, checkout, order result, 404, placeholders); they
 * still get a title and their links are still followed.
 */
export async function pageMetadata(
  locale: string,
  key: string,
  path: string,
  { index = true }: { index?: boolean } = {}
): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: 'metadata' })
  const title = t(`${key}.title`)
  const description = t(`${key}.description`)
  const url = pageUrl(locale, path)

  return {
    title,
    description,
    alternates: { canonical: url, languages: languageAlternates(path) },
    openGraph: {
      type: 'website',
      siteName: 'Picaron',
      locale: OG_LOCALES[locale],
      url,
      title,
      description,
      images: [{ ...SHARE_IMAGE, alt: t('shareImageAlt') }],
    },
    twitter: { card: 'summary_large_image', title, description },
    ...(index ? {} : { robots: { index: false, follow: true } }),
  }
}
