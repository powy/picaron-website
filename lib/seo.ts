import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { locales } from '@/i18n'

// Search engine and social sharing data for every page: title, description,
// canonical address (always https://picaron.fr, never www), the same page in
// the other language (hreflang) and the share preview (Open Graph).

export const SITE_URL = 'https://picaron.fr'

const SHARE_IMAGE = { url: '/og/boucaniers.jpg', width: 1200, height: 630 }
const OG_LOCALES: Record<string, string> = { fr: 'fr_FR', en: 'en_GB' }

/**
 * Pages Google should index, also listed in app/sitemap.ts. `key` is the
 * entry under `metadata` in messages/*.json.
 *
 * `en: true` once the page's text is really in English. Until then its /en
 * address shows the French text, so it names the French page as canonical,
 * the French page lists no English version, and the sitemap leaves it out:
 * Google sees one French page instead of a French page and a copy. When a
 * page gets translated, set `en: true` here.
 */
export const INDEXED_PAGES = [
  { path: '/boucaniers/presentation', key: 'presentation', priority: 1, en: true },
  { path: '/boutique', key: 'boutique', priority: 0.9, en: false },
  { path: '/boucaniers/comment-jouer', key: 'commentJouer', priority: 0.7, en: false },
  { path: '/boucaniers/faq', key: 'faq', priority: 0.5, en: true },
  { path: '/equipe', key: 'equipe', priority: 0.5, en: false },
  { path: '/contact', key: 'contact', priority: 0.4, en: false },
  { path: '/cgv', key: 'cgv', priority: 0.2, en: false },
  { path: '/mentions-legales', key: 'mentionsLegales', priority: 0.1, en: false },
  { path: '/politique-confidentialite', key: 'politiqueConfidentialite', priority: 0.1, en: false },
  { path: '/cookies', key: 'cookies', priority: 0.1, en: false },
] as const

/** The languages a page really exists in. Pages not listed above (cart, checkout, 404) are translated. */
export function pageLocales(path: string): string[] {
  const page = INDEXED_PAGES.find((entry) => entry.path === path)
  return !page || page.en ? [...locales] : ['fr']
}

export function pageUrl(locale: string, path: string): string {
  return `${SITE_URL}/${locale}${path}`
}

/** The page in each language it exists in, plus x-default (French) for other languages. */
export function languageAlternates(path: string): Record<string, string> {
  return {
    ...Object.fromEntries(pageLocales(path).map((locale) => [locale, pageUrl(locale, path)])),
    'x-default': pageUrl('fr', path),
  }
}

// FLAG-CLEANUP(hidden-cart): remove the `follow` option, links are always followed.
/**
 * Metadata for one page. `index: false` for pages that must stay out of
 * search results (cart, checkout, order result, 404, placeholders); they
 * still get a title and their links are still followed, unless `follow: false`.
 */
export async function pageMetadata(
  locale: string,
  key: string,
  path: string,
  { index = true, follow = true }: { index?: boolean; follow?: boolean } = {}
): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: 'metadata' })
  const title = t(`${key}.title`)
  const description = t(`${key}.description`)
  // An untranslated /en page shows the French text: the French page is the real one.
  const canonical = pageUrl(pageLocales(path).includes(locale) ? locale : 'fr', path)

  return {
    title,
    description,
    alternates: { canonical, languages: languageAlternates(path) },
    openGraph: {
      type: 'website',
      siteName: 'Picaron',
      locale: OG_LOCALES[locale],
      url: canonical,
      title,
      description,
      images: [{ ...SHARE_IMAGE, alt: t('shareImageAlt') }],
    },
    twitter: { card: 'summary_large_image', title, description },
    ...(index ? {} : { robots: { index: false, follow } }),
  }
}
